import test from 'node:test';
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createDatabase } from '../src/database.js';
import { prismaCommerceStore } from '../src/commerce/store.js';
import { businessDate } from '../src/commerce/calculation.js';
import { PersonAnonymizedError, prismaPeopleStore } from '../src/people.js';
import type { ComponentInput } from '../src/commerce/types.js';
import { anonymizeCustomer } from '../src/customers/anonymize.js';
import { setTimeout as delay } from 'node:timers/promises';
import { disablePaymentMethodDiscountRules } from './support/discount-rules.js';

// F3.1 PR B contra MySQL (datos ficticios; todo en una transacción que se revierte). Mismo guard que customers-db:
// CUSTOMERS_DB_TEST=1 y una base local *_dev migrada. CP-SEG-12 y 13 (`08` 10.2), saldo a favor, proveedor y usuario,
// repetición, correos sin enviar y en envío, bloqueos posteriores y auditoría sin datos personales (`06` 4.8).
test('MySQL: anonimización de clientes (CP-SEG-12, CP-SEG-13, `06` 4.8)', { skip: process.env.CUSTOMERS_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_dev') && url.pathname !== '/indecia_dev', 'Solo base local *_dev de prueba, nunca indecia_dev');
  const db = createDatabase(), marker = `f31b-${randomUUID().slice(0, 10)}`, rollback = new Error('ROLLBACK_F31B');
  try {
    await assert.rejects(db.$transaction(async tx => {
      await disablePaymentMethodDiscountRules(tx); // las reglas por medio de pago dependen del día (ver el ayudante)
      const role = (code: string) => tx.role.upsert({ where: { code }, create: { code }, update: {} });
      const admin = await tx.user.create({ data: { login: `${marker}-a`, passwordHash: 'not-an-authentication-credential', roleId: (await role('ADMIN')).id, mustChangePassword: false } });
      const seller = await tx.user.create({ data: { login: `${marker}-v`, passwordHash: 'not-an-authentication-credential', roleId: (await role('SELLER')).id, mustChangePassword: false } });
      const A = { id: admin.id, role: { code: 'ADMIN' as const } }, V = { id: seller.id, role: { code: 'SELLER' as const } };
      const account = await tx.account.create({ data: { code: marker, name: marker, kind: 'PETTY_CASH' } });
      await tx.accountOpening.create({ data: { accountId: account.id, amount: '0', cutoff: new Date(Date.now() - 60000), sourceKey: `${marker}:opening` } });
      const shift = await tx.shift.create({ data: { accountId: account.id, userId: admin.id, openedAt: new Date(), openingCash: '0' } });
      const sku = await tx.sku.create({ data: { code: marker, unit: 'UNIT', tracksStock: false, sourceStock: '0', product: { create: { name: 'Producto ficticio' } }, basePrice_sku: { create: { amount: '10000', validFrom: new Date(Date.now() - 60000) } } } });
      const scoped = new Proxy(tx, { get: (target, key) => key === '$transaction' ? (fn: ((client: typeof tx) => unknown) | Promise<unknown>[]) => Array.isArray(fn) ? Promise.all(fn) : fn(tx) : (target as never)[key] }) as unknown as PrismaClient;
      const storeOff = prismaCommerceStore(scoped, false), storeOn = prismaCommerceStore(scoped, true), people = prismaPeopleStore(scoped);
      const cash = (amount: string): ComponentInput[] => [{ method: 'CASH', accountId: String(account.id), amount }];
      const body = (customerId: bigint, payments: ComponentInput[] = cash('10000')) => ({ customerId: String(customerId), lines: [{ skuId: String(sku.id), quantity: '1' }], payments });
      let keys = 0;
      const inputs = new Map<string, any>();
      const sell = async (s: typeof storeOn, input: ReturnType<typeof body>) => {
        const full = { ...input, shiftId: String(shift.id), idempotencyKey: `${marker}-${++keys}`, quoteHash: (await s.quote(input, A)).quoteHash };
        const result: any = await s.confirm(full, A); inputs.set(result.sale.id, full); return result;
      };
      const reason = 'Pedido de baja ficticio';
      const audits = (personId: bigint) => tx.auditEvent.count({ where: { action: 'person.anonymized', entityId: String(personId) } });

      // ── Cliente a anonimizar, con todos los datos personales y copias en cada tabla ──
      const digits = String(randomInt(10_000_000, 99_999_999)), phone = `3564${randomInt(100_000, 999_999)}`;
      const original = { name: `${marker} Ana Ficticia`, document: `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`, email: `${marker}@example.com`, phone };
      const created: any = await people.create!({ ...original, isCustomer: true, isSupplier: false, messagingConsent: true }, A);
      const person = created.person.id as bigint, customer = created.person.customer_person.id as bigint;
      // Con cuenta corriente: así la reversión de un cobro llega al control de anonimizado (sin ella da otro 409).
      await tx.customer.update({ where: { id: customer }, data: { creditEnabled: true } });
      await tx.person.update({ where: { id: person }, data: { tradeName: `${marker} Fantasía`, address: 'Calle Ficticia 123', locality: 'Localidad ficticia', zone: 'Zona ficticia', notes: 'Nota ficticia', grossIncomeRegistration: 'IIBB-ficticio', documentTypeSource: '96', taxStatusSource: 'Consumidor final' } });
      const pending = await sell(storeOn, body(customer));       // consentimiento + envío activo: PENDING
      const sending = await sell(storeOn, body(customer));       // el worker ya lo tomó: SENDING
      const notRequested = await sell(storeOff, body(customer)); // envío apagado: NOT_REQUESTED
      const failed = await sell(storeOn, body(customer));        // FAILED
      const sent = await sell(storeOn, body(customer));          // SENT
      const lease = new Date(Date.now() + 120000);
      await tx.ticketEmail.update({ where: { saleId: BigInt(sending.sale.id) }, data: { status: 'SENDING', attemptToken: `${marker}-token`.slice(0, 36), leaseUntil: lease, attempts: 1 } });
      await tx.ticketEmail.update({ where: { saleId: BigInt(failed.sale.id) }, data: { status: 'FAILED', errorCode: 'SMTP_REJECTED' } });
      await tx.ticketEmail.update({ where: { saleId: BigInt(sent.sale.id) }, data: { status: 'SENT', sentAt: new Date() } });
      for (const sale of [pending, notRequested]) assert.equal((await tx.ticketEmail.findUniqueOrThrow({ where: { saleId: BigInt(sale.sale.id) } })).recipient, original.email);
      // Migración: una referencia principal y un alias, con su fila cruda y su venta histórica; y otra persona que no se toca.
      const batchId = `${marker}-batch`, main = randomInt(1_000_000, 9_000_000), alias = main + 1, other = main + 2;
      await tx.personImportBatch.create({ data: { id: batchId, checksum: 'f'.repeat(64), sourceSystem: 'Loguisoft', status: 'APPLIED', appliedAt: new Date() } });
      const stranger = await tx.person.create({ data: { name: `${marker} Otra Persona`, customer_person: { create: {} } } });
      const raw = (id: number, name: string) => ({ PersonaID: id, NombreCompleto: name, NroTipoDocumento: digits, CorreoElectronico: original.email, Telefono: phone });
      for (const [rowNumber, sourceId, selected, target, name] of [[1, main, main, person, original.name], [2, alias, main, person, original.name], [3, other, other, stranger.id, `${marker} Otra Persona`]] as const) {
        await tx.personImportRow.create({ data: { batchId, rowNumber, blockNumber: 1, sourceId: String(sourceId), selectedSourceId: String(selected), excluded: sourceId !== selected, raw: raw(sourceId, name) } });
        await tx.externalPersonReference.create({ data: { sourceSystem: 'Loguisoft', sourceId: String(sourceId), personId: target, batchId, alias: sourceId !== selected } });
        await tx.historicalSale.create({ data: { source: 'loguisoft', sourceId: BigInt(sourceId), sourceHash: 'e'.repeat(64), businessDate: new Date('2025-03-10T00:00:00.000Z'), number: `${marker}-${rowNumber}`, customerSourceId: BigInt(sourceId), customerName: name, sellerSourceId: 1n, sellerName: 'Vendedora ficticia', paymentCondition: 'Contado', cancelled: false, total: '1500.50', pendingReported: '0' } });
      }
      const today = businessDate();
      const summary = async () => (await storeOn.sales({ page: 1, pageSize: 25, source: 'system', from: today, to: today }, A) as any).summary;
      const archive = async () => (await storeOn.sales({ page: 1, pageSize: 25, source: 'archive', from: '2025-03-10', to: '2025-03-10' }, A) as any).summary;
      const [summaryBefore, archiveBefore] = [await summary(), await archive()];
      const saleAuditsBefore = await tx.auditEvent.count({ where: { action: 'sale.confirmed', entityId: { in: [pending, sending, notRequested, failed, sent].map(s => s.sale.id) } } });

      // ── Permisos: la vendedora no anonimiza (además del 403 de la ruta) ──
      assert.equal((await people.anonymize!(person, reason, V)).kind, 'forbidden');
      assert.equal(await audits(person), 0);

      // ── CP-SEG-12 ──
      const done: any = await people.anonymize!(person, reason, A);
      assert.equal(done.kind, 'anonymized'); assert.equal(done.alreadyAnonymized, false);
      const name = `Cliente anonimizado #${person}`;
      const after = await tx.person.findUniqueOrThrow({ where: { id: person }, include: { customer_person: true } });
      assert.equal(after.name, name); assert.ok(after.anonymizedAt instanceof Date);
      for (const field of ['document', 'documentKey', 'email', 'phone', 'tradeName', 'address', 'locality', 'zone', 'notes', 'grossIncomeRegistration', 'documentTypeSource', 'taxStatusSource'] as const) assert.equal(after[field], null, field);
      assert.equal(after.customer_person?.messagingConsent, false); assert.equal(after.customer_person?.messagingConsentAt, null);
      const tickets = await tx.saleTicket.findMany({ where: { sale: { customerId: customer } }, include: { email: true } });
      assert.equal(tickets.length, 5);
      for (const ticket of tickets) assert.equal((ticket.payload as any).customerName, name);
      const email = (sale: any) => tickets.find(t => String(t.saleId) === sale.sale.id)!.email!;
      for (const sale of [pending, notRequested, failed]) { assert.equal(email(sale).status, 'NO_RECIPIENT'); assert.equal(email(sale).attemptToken, null); assert.equal(email(sale).leaseUntil, null); }
      // SENDING: el worker termina (estado, token y turno intactos); sin el destino guardado, que tenía en memoria.
      assert.equal(email(sending).status, 'SENDING'); assert.equal(email(sending).attemptToken, `${marker}-token`.slice(0, 36)); assert.equal(email(sending).leaseUntil?.getTime(), lease.getTime());
      assert.equal(email(sent).status, 'SENT');
      for (const ticket of tickets) { assert.equal(ticket.email!.recipient, null); assert.equal(ticket.email!.saleRecipient, null); }
      const historical = await tx.historicalSale.findMany({ where: { number: { startsWith: marker } }, orderBy: { number: 'asc' } });
      assert.deepEqual(historical.map(h => h.customerName), [name, name, `${marker} Otra Persona`]);
      const rows = await tx.personImportRow.findMany({ where: { batchId }, orderBy: { rowNumber: 'asc' } });
      assert.deepEqual(rows.map(r => r.raw === null), [true, true, false]);
      // La respuesta guardada para la idempotencia (D-143): sus ventas, con el nombre anonimizado.
      const saleOperations = await tx.operationRequest.findMany({ where: { action: 'sale.confirm', requestKey: { in: [...inputs.values()].filter(i => i.customerId === String(customer)).map(i => i.idempotencyKey) } } });
      assert.equal(saleOperations.length, 5);
      for (const operation of saleOperations) { assert.equal((operation.result as any).ticket.customerName, name); assert.equal((operation.result as any).sale.customerName, name); }
      // Nada de lo original queda en ninguna copia (ni la parte del DNI ni del correo).
      const copies = JSON.stringify({ after, tickets, historical: historical.slice(0, 2), rows: rows.slice(0, 2), saleOperations }, (_k, v) => typeof v === 'bigint' ? String(v) : v);
      for (const value of [original.name, 'Ana Ficticia', original.document, digits, original.email, phone, 'Calle Ficticia', 'Fantasía', 'IIBB-ficticio']) assert.equal(copies.includes(value), false, value);
      // Las ventas siguen, con su cliente, y los resúmenes suman lo mismo.
      assert.equal(await tx.sale.count({ where: { customerId: customer } }), 5);
      assert.deepEqual(await summary(), summaryBefore); assert.deepEqual(await archive(), archiveBefore);
      // La auditoría existente no se toca (RNF-05) y la nueva no guarda datos personales.
      assert.equal(await tx.auditEvent.count({ where: { action: 'sale.confirmed', entityId: { in: [pending, sending, notRequested, failed, sent].map(s => s.sale.id) } } }), saleAuditsBefore);
      const audit = await tx.auditEvent.findFirstOrThrow({ where: { action: 'person.anonymized', entityId: String(person) } });
      assert.equal(audit.entity, 'Person'); assert.equal(audit.reason, reason); assert.equal(audit.actorId, admin.id);
      assert.deepEqual(audit.changes, { customerId: String(customer), saleTickets: 5, ticketEmails: 5, unsentEmails: 3, operationResults: 5, historicalSales: 2, importRows: 2 });
      const auditText = JSON.stringify(audit.changes);
      for (const value of [original.name, digits, original.email, phone, 'anonimizado']) assert.equal(auditText.includes(value), false, value);

      // Una repetición idempotente de la venta responde lo guardado (el hash es del pedido): con el nombre anonimizado y sin
      // una venta nueva.
      const replay: any = await storeOn.confirm(inputs.get(pending.sale.id), A);
      assert.equal(replay.sale.id, pending.sale.id); assert.equal(replay.ticket.customerName, name); assert.equal(replay.sale.customerName, name);
      assert.equal(await tx.sale.count({ where: { customerId: customer } }), 5);
      // Decisión 5: no cambia su cuenta corriente, tampoco revirtiendo un cobro (y el cobro queda vigente).
      await assert.rejects(() => storeOn.reversePayment!(sent.payment.id, { reason: 'Cobro ficticio cargado dos veces', idempotencyKey: `${marker}-rev` }, A), { code: 'PERSON_ANONYMIZED', statusCode: 409 });
      assert.equal((await tx.paymentReceipt.findUniqueOrThrow({ where: { id: BigInt(sent.payment.id) } })).reversedAt, null);

      // ── Repetición: 200 alreadyAnonymized, sin cambios ni otra auditoría ──
      const again: any = await people.anonymize!(person, 'Otro pedido ficticio', A);
      assert.equal(again.kind, 'anonymized'); assert.equal(again.alreadyAnonymized, true);
      assert.equal(await audits(person), 1);
      // D-143: la repetición vuelve a limpiar (repara una copia que haya quedado), sin auditar otra vez.
      const firstAnonymizedAt = (await tx.person.findUniqueOrThrow({ where: { id: person } })).anonymizedAt!;
      await tx.person.update({ where: { id: person }, data: { email: 'filtrado@example.test', notes: 'nota ficticia filtrada' } });
      await tx.$executeRaw`UPDATE TicketEmail t JOIN Sale s ON s.id = t.saleId SET t.saleRecipient = 'filtrado@example.test' WHERE s.customerId = ${customer}`;
      const repaired: any = await people.anonymize!(person, 'Reparación ficticia', A);
      assert.equal(repaired.alreadyAnonymized, true); assert.equal(await audits(person), 1);
      const fixed = await tx.person.findUniqueOrThrow({ where: { id: person } });
      assert.equal(fixed.email, null); assert.equal(fixed.notes, null); assert.equal(fixed.name, name);
      assert.equal(fixed.anonymizedAt?.getTime(), firstAnonymizedAt.getTime());
      assert.equal(await tx.ticketEmail.count({ where: { saleRecipient: { not: null }, ticket: { sale: { customerId: customer } } } }), 0);

      // ── Después: no se edita, no se reactiva, ni consentimiento ni cuenta corriente; no aparece en Vender ──
      await assert.rejects(() => people.patch(person, { name: 'Nombre nuevo ficticio' }, A), PersonAnonymizedError);
      await assert.rejects(() => people.patch(person, { email: 'nuevo@example.com' }, V), PersonAnonymizedError);
      await assert.rejects(() => people.setActive!(person, false, 'Baja ficticia', A), PersonAnonymizedError);
      await assert.rejects(() => people.remove!(person, 'Borrado ficticio', A), PersonAnonymizedError);
      await assert.rejects(() => people.updateCustomerAccount!(person, { creditEnabled: true }, 'Cuenta ficticia', A), PersonAnonymizedError);
      await assert.rejects(() => people.setConsent!(person, true, V), PersonAnonymizedError);
      assert.equal(((await storeOn.customers(name, A)) as any).customers.length, 0);
      assert.equal(((await storeOn.customers('', V)) as any).customers.some((c: any) => c.id === String(customer)), false);
      const listed = await people.list({ page: 1, pageSize: 25, q: name }, A);
      assert.deepEqual(listed.people.map(p => [String(p.id), !!p.anonymizedAt]), [[String(person), true]]);
      // No se le vende: ni en la vista previa ni al confirmar.
      await assert.rejects(() => storeOn.quote(body(customer), A), { code: 'PERSON_ANONYMIZED', statusCode: 409 });
      await assert.rejects(() => sell(storeOn, body(customer)), { code: 'PERSON_ANONYMIZED', statusCode: 409 });
      // Reenviar el ticket a otro correo sigue andando (D-56): sale sin datos del cliente.
      assert.deepEqual(await storeOn.requestTicketEmail!(notRequested.sale.id, { recipient: 'otro.ficticio@example.com' }, A), { status: 'PENDING' });
      assert.equal((await tx.ticketEmail.findUniqueOrThrow({ where: { saleId: BigInt(notRequested.sale.id) } })).redacted, true);

      // ── CP-SEG-13: con deuda, 409 y nada cambia ──
      const debtor: any = await people.create!({ name: `${marker} Deudor Ficticio`, email: `deudor-${marker}@example.com`, isCustomer: true, isSupplier: false, messagingConsent: true }, A);
      const debtorCustomer = debtor.person.customer_person.id as bigint;
      const opening = await tx.customerOpening.create({ data: { customerId: debtorCustomer, amount: '5000', cutoff: new Date(), sourceKey: `${marker}:debt` } });
      await tx.collectible.create({ data: { customerId: debtorCustomer, amount: '5000', currency: 'ARS', openingId: opening.id } });
      const snapshot = async (id: bigint) => JSON.stringify(await tx.person.findUniqueOrThrow({ where: { id }, include: { customer_person: true } }), (_k, v) => typeof v === 'bigint' ? String(v) : v);
      const debtorBefore = await snapshot(debtor.person.id);
      assert.deepEqual(await people.anonymize!(debtor.person.id, reason, A), { kind: 'rejected', code: 'CUSTOMER_HAS_DEBT' });
      assert.equal(await snapshot(debtor.person.id), debtorBefore); assert.equal(await audits(debtor.person.id), 0);

      // ── Saldo a favor (defensivo): un cobro mayor que el comprobante, forzado en la base de prueba ──
      const creditor: any = await people.create!({ name: `${marker} Saldo a favor`, isCustomer: true, isSupplier: false }, A);
      const paid = await sell(storeOff, body(creditor.person.customer_person.id));
      await tx.$executeRaw`UPDATE PaymentAllocation a JOIN Collectible c ON c.id = a.collectibleId SET a.amount = c.amount + 1 WHERE c.saleId = ${BigInt(paid.sale.id)}`;
      const creditorBefore = await snapshot(creditor.person.id);
      assert.deepEqual(await people.anonymize!(creditor.person.id, reason, A), { kind: 'rejected', code: 'CUSTOMER_HAS_CREDIT' });
      assert.equal(await snapshot(creditor.person.id), creditorBefore);

      // ── Proveedor, usuario y no cliente ──
      const both: any = await people.create!({ name: `${marker} Cliente y proveedor`, isCustomer: true, isSupplier: true }, A);
      assert.deepEqual(await people.anonymize!(both.person.id, reason, A), { kind: 'rejected', code: 'PERSON_IS_SUPPLIER' });
      const withUser: any = await people.create!({ name: `${marker} Con usuario`, isCustomer: true, isSupplier: false }, A);
      await tx.user.create({ data: { login: `${marker}-u`, passwordHash: 'not-an-authentication-credential', roleId: (await role('SELLER')).id, personId: withUser.person.id } });
      assert.deepEqual(await people.anonymize!(withUser.person.id, reason, A), { kind: 'rejected', code: 'PERSON_HAS_USER' });
      // D-143: el "Consumidor final" de Loguisoft no se anonimiza.
      const generic: any = await people.create!({ name: 'CONSUMIDOR  FINAL.', isCustomer: true, isSupplier: false }, A);
      assert.deepEqual(await people.anonymize!(generic.person.id, reason, A), { kind: 'rejected', code: 'GENERIC_CUSTOMER' });
      assert.equal((await tx.person.findUniqueOrThrow({ where: { id: generic.person.id } })).name, 'CONSUMIDOR  FINAL.');
      const supplierOnly: any = await people.create!({ name: `${marker} Solo proveedor`, isCustomer: false, isSupplier: true }, A);
      assert.deepEqual(await people.anonymize!(supplierOnly.person.id, reason, A), { kind: 'not-found' });
      assert.deepEqual(await people.anonymize!(18446744073709551615n, reason, A), { kind: 'not-found' });
      for (const id of [both.person.id, withUser.person.id]) { assert.equal(await audits(id), 0); assert.equal((await tx.person.findUniqueOrThrow({ where: { id } })).anonymizedAt, null); }
      throw rollback;
    }, { timeout: 60000, maxWait: 15000 }), error => error === rollback);
    assert.equal(await db.user.count({ where: { login: { startsWith: marker } } }), 0);
  } finally { await db.$disconnect(); }
});

// B1/B2 de `revisor` y `seguridad`: con dos conexiones reales. Una anonimiza y retiene los bloqueos; mientras, otra edita
// el correo y otra pide el reenvío del ticket. Las dos esperan el bloqueo y, al leer lo confirmado (ReadCommitted), ven la
// persona anonimizada: no vuelven a guardar el correo real. Estos datos ficticios quedan confirmados en la base de prueba
// (se resetea antes de cada corrida): con una sola transacción que se revierte no habría concurrencia de verdad.
test('MySQL: una edición y un reenvío que esperan a la anonimización no vuelven a guardar el correo (B1, B2)', { skip: process.env.CUSTOMERS_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_dev') && url.pathname !== '/indecia_dev', 'Solo base local *_dev de prueba, nunca indecia_dev');
  const db1 = createDatabase(), db2 = createDatabase(), marker = `f31c-${randomUUID().slice(0, 10)}`;
  // Esta prueba confirma datos: apaga las reglas por medio de pago y las vuelve a encender al final.
  const restoreRules = await disablePaymentMethodDiscountRules(db2);
  try {
    const role = (code: string) => db2.role.upsert({ where: { code }, create: { code }, update: {} });
    const admin = await db2.user.create({ data: { login: `${marker}-a`, passwordHash: 'not-an-authentication-credential', roleId: (await role('ADMIN')).id, mustChangePassword: false } });
    const other = await db2.user.create({ data: { login: `${marker}-b`, passwordHash: 'not-an-authentication-credential', roleId: (await role('ADMIN')).id, mustChangePassword: false } });
    const A = { id: admin.id, role: { code: 'ADMIN' as const } };
    const account = await db2.account.create({ data: { code: marker, name: marker, kind: 'PETTY_CASH' } });
    await db2.accountOpening.create({ data: { accountId: account.id, amount: '0', cutoff: new Date(Date.now() - 60000), sourceKey: `${marker}:opening` } });
    const shift = await db2.shift.create({ data: { accountId: account.id, userId: admin.id, openedAt: new Date(), openingCash: '0' } });
    const sku = await db2.sku.create({ data: { code: marker, unit: 'UNIT', tracksStock: false, sourceStock: '0', product: { create: { name: 'Producto ficticio' } }, basePrice_sku: { create: { amount: '10000', validFrom: new Date(Date.now() - 60000) } } } });
    const people = prismaPeopleStore(db2), storeOff = prismaCommerceStore(db2, false), storeOn = prismaCommerceStore(db2, true);
    const email = `${marker}@example.com`;
    const created: any = await people.create!({ name: `${marker} Cliente concurrente`, email, isCustomer: true, isSupplier: false, messagingConsent: true }, A);
    const person = created.person.id as bigint, customer = created.person.customer_person.id as bigint;
    const input = { customerId: String(customer), lines: [{ skuId: String(sku.id), quantity: '1' }], payments: [{ method: 'CASH' as const, accountId: String(account.id), amount: '10000' }] };
    const sale: any = await storeOff.confirm({ ...input, shiftId: String(shift.id), idempotencyKey: `${marker}-sale`, quoteHash: (await storeOff.quote(input, A)).quoteHash }, A);
    assert.equal((await db2.ticketEmail.findUniqueOrThrow({ where: { saleId: BigInt(sale.sale.id) } })).recipient, email);

    let locked!: () => void, release!: () => void;
    const holding = new Promise<void>(resolve => { locked = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
    // Otro administrador anonimiza (el que edita no espera por el bloqueo de su propio User, sino por el de Person).
    const anonymizing = db1.$transaction(async tx => { const outcome = await anonymizeCustomer(tx, person, { id: other.id }, 'Pedido de baja ficticio'); locked(); await gate; return outcome; }, { isolationLevel: 'ReadCommitted', timeout: 30000, maxWait: 15000 });
    await holding;
    const editing = people.patch(person, { email: `nuevo-${email}` }, A).then(() => 'ok', (error: unknown) => error);
    const resending = storeOn.requestTicketEmail!(sale.sale.id, {}, A).then(() => 'ok', (error: unknown) => error);
    await delay(1500); // las dos ya leyeron su User y esperan el bloqueo de Person / TicketEmail
    release();
    assert.deepEqual(await anonymizing, { kind: 'anonymized', alreadyAnonymized: false });
    const [edit, resend] = await Promise.all([editing, resending]);
    assert.ok(edit instanceof PersonAnonymizedError, String(edit));
    assert.equal((resend as any).code, 'EMAIL_RECIPIENT_REQUIRED'); assert.equal((resend as any).statusCode, 400);
    const after = await db2.person.findUniqueOrThrow({ where: { id: person } });
    assert.ok(after.anonymizedAt); assert.equal(after.email, null); assert.equal(after.name, `Cliente anonimizado #${person}`);
    const mail = await db2.ticketEmail.findUniqueOrThrow({ where: { saleId: BigInt(sale.sale.id) } });
    assert.equal(mail.recipient, null); assert.equal(mail.saleRecipient, null); assert.equal(mail.status, 'NO_RECIPIENT');
  } finally { try { await restoreRules(); } finally { await db1.$disconnect(); await db2.$disconnect(); } }
});
