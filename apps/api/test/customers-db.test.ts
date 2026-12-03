import test from 'node:test';
import assert from 'node:assert/strict';
import { randomInt, randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { createDatabase } from '../src/database.js';
import { prismaCommerceStore } from '../src/commerce/store.js';
import { DocumentTakenError, prismaPeopleStore } from '../src/people.js';
import type { ComponentInput } from '../src/commerce/types.js';
import { disablePaymentMethodDiscountRules } from './support/discount-rules.js';

// F3.1 PR A contra MySQL (datos ficticios; todo en una transacción que se revierte). CUSTOMERS_DB_TEST=1 y una base local
// *_dev migrada. CA-CLI-09, cuenta suspendida (RF-CLI-11, D-47), consentimiento y ticket (RF-CLI-10, D-57), DNI único
// (RN-CLI-04) y búsqueda por DNI (RF-CLI-05).
test('MySQL: CA-CLI-09, cuenta suspendida, consentimiento y ticket, DNI único y búsqueda por DNI', { skip: process.env.CUSTOMERS_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_dev') && url.pathname !== '/indecia_dev', 'Solo base local *_dev de prueba, nunca indecia_dev');
  const db = createDatabase(), marker = `f31-${randomUUID().slice(0, 10)}`, rollback = new Error('ROLLBACK_F31');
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
      const store = prismaCommerceStore(scoped, false), storeOn = prismaCommerceStore(scoped, true), people = prismaPeopleStore(scoped);
      const cash = (amount: string): ComponentInput[] => [{ method: 'CASH', accountId: String(account.id), amount }];
      const body = (customerId: bigint, payments: ComponentInput[] = []) => ({ customerId: String(customerId), lines: [{ skuId: String(sku.id), quantity: '1' }], payments });
      let keys = 0;
      const confirm = async (s: typeof store, input: ReturnType<typeof body>, quoteHash: string, actor: typeof A | typeof V = A) =>
        s.confirm({ ...input, shiftId: String(shift.id), idempotencyKey: `${marker}-${++keys}`, quoteHash }, actor) as Promise<any>;
      const sell = async (s: typeof store, input: ReturnType<typeof body>, actor: typeof A | typeof V = A) => confirm(s, input, (await s.quote(input, actor)).quoteHash, actor);

      // ── CA-CLI-09: límite $30.000, deuda $25.000, venta $10.000 a cuenta: aviso y se confirma ──
      const c1 = await tx.customer.create({ data: { creditEnabled: true, debtLimit: '30000', person: { create: { name: `${marker} cuenta` } } } });
      const debt = await tx.customerOpening.create({ data: { customerId: c1.id, amount: '25000', cutoff: new Date(), sourceKey: `${marker}:debt` } });
      await tx.collectible.create({ data: { customerId: c1.id, amount: '25000', currency: 'ARS', openingId: debt.id } });
      const onAccount = body(c1.id);
      const adminQuote = await store.quote(onAccount, A);
      assert.equal(adminQuote.pending, '10000.00');
      assert.equal(adminQuote.creditLimitExceeded, true);
      assert.deepEqual(adminQuote.creditLimit, { limit: '30000.00', currentDebt: '25000.00', after: '35000.00' });
      // RF-CLI-07, RN-COM-04: la vendedora recibe solo el aviso, sin ningún importe de la cuenta corriente.
      const sellerQuote = await store.quote(onAccount, V);
      assert.equal(sellerQuote.creditLimitExceeded, true);
      assert.equal('creditLimit' in sellerQuote, false);
      for (const value of ['25000', '30000', '35000']) assert.equal(JSON.stringify(sellerQuote).includes(value), false, value);
      // El aviso no entra en el quoteHash: es el mismo para los dos roles y la venta se confirma.
      assert.equal(sellerQuote.quoteHash, adminQuote.quoteHash);
      const confirmed = await confirm(store, onAccount, adminQuote.quoteHash);
      assert.equal(confirmed.sale.pending, '10000.00');
      // Deuda 35.000 + 10.000 = 45.000: con el límite en 45.000 justo no se supera (supera = mayor estricto).
      await people.updateCustomerAccount!(c1.personId, { debtLimit: '45000' }, 'Límite ficticio', A);
      const equal = await store.quote(onAccount, A);
      assert.equal(equal.creditLimitExceeded, false); assert.deepEqual(equal.creditLimit, { limit: '45000.00', currentDebt: '35000.00', after: '45000.00' });
      // Al contado no hay aviso: no suma deuda.
      assert.equal((await store.quote(body(c1.id, cash('10000')), A)).creditLimitExceeded, false);
      // Una venta anulada no cuenta como deuda (mismos filtros que GET /collections).
      await tx.sale.update({ where: { id: BigInt(confirmed.sale.id) }, data: { cancelledAt: new Date() } });
      assert.equal((await store.quote(onAccount, A)).creditLimit?.currentDebt, '25000.00');
      await tx.sale.update({ where: { id: BigInt(confirmed.sale.id) }, data: { cancelledAt: null } });

      // ── Cuenta suspendida (RF-CLI-11) ──
      const beforeSuspension = await store.quote(onAccount, A);
      assert.equal((await people.updateCustomerAccount!(c1.personId, { creditSuspended: true }, 'Intento de la vendedora', V)).kind, 'forbidden');
      const suspended = await people.updateCustomerAccount!(c1.personId, { creditSuspended: true }, 'Atraso ficticio', A);
      assert.equal(suspended.kind, 'updated');
      const accountAudit = await tx.auditEvent.findFirstOrThrow({ where: { action: 'customer.account.updated', entityId: String(c1.id) }, orderBy: { id: 'desc' } });
      assert.equal(accountAudit.reason, 'Atraso ficticio');
      assert.deepEqual((accountAudit.changes as any).before, { creditEnabled: true, creditSuspended: false, debtLimit: '45000.00' });
      assert.deepEqual((accountAudit.changes as any).after, { creditEnabled: true, creditSuspended: true, debtLimit: '45000.00' });
      // B1 del `revisor`: la vista previa NO falla (el carrito manda `payments: []` y tiene que ver el total), sin aviso
      // de límite porque la cuenta no se puede usar. El 409 queda al confirmar, sin dejar la venta.
      const salesBefore = await tx.sale.count({ where: { customerId: c1.id } });
      for (const actor of [A, V]) {
        const preview: any = await store.quote(onAccount, actor);
        assert.ok(new Prisma.Decimal(preview.total).gt(0)); assert.equal(preview.creditLimitExceeded, false);
        assert.equal(preview.creditLimit ?? null, null);
        await assert.rejects(() => confirm(store, onAccount, preview.quoteHash), { code: 'CREDIT_SUSPENDED', statusCode: 409 });
      }
      await assert.rejects(() => confirm(store, onAccount, beforeSuspension.quoteHash), { code: 'CREDIT_SUSPENDED', statusCode: 409 });
      assert.equal(await tx.sale.count({ where: { customerId: c1.id } }), salesBefore);
      // Al contado, sí.
      const cashSale = await sell(store, body(c1.id, cash('10000')), V);
      assert.equal(cashSale.sale.pending, '0.00');
      // El cobro de lo que debe, sí.
      const opening = await tx.collectible.findFirstOrThrow({ where: { customerId: c1.id, saleId: null } });
      const payment: any = await store.collect({ customerId: String(c1.id), shiftId: String(shift.id), idempotencyKey: `${marker}-pay`, components: cash('5000'), allocations: [{ collectibleId: String(opening.id), amount: '5000' }] }, V);
      // "Revertir solo un cobro", sí (decisión 6, D-47): la cuenta suspendida sigue siendo cuenta corriente.
      const reversed: any = await store.reversePayment!(payment.payment.id, { reason: 'Cobro ficticio cargado dos veces', idempotencyKey: `${marker}-rev` }, A);
      assert.ok(reversed.payment.reversedAt);
      // Sin cuenta corriente habilitada, sigue siendo CREDIT_NOT_ENABLED (no CREDIT_SUSPENDED) al confirmar.
      await people.updateCustomerAccount!(c1.personId, { creditEnabled: false }, 'Cuenta cerrada ficticia', A);
      const disabled = await store.quote(onAccount, A);
      await assert.rejects(() => confirm(store, onAccount, disabled.quoteHash), { code: 'CREDIT_NOT_ENABLED' });

      // ── Consentimiento y ticket (RF-CLI-10, D-18, D-29, D-57) ──
      const email = `${marker}@example.com`;
      const withConsent: any = await people.create!({ name: `${marker} con consentimiento`, email, isCustomer: true, isSupplier: false, messagingConsent: true }, V);
      assert.equal(withConsent.kind, 'updated'); assert.equal(withConsent.person.customer_person.messagingConsent, true);
      assert.ok(withConsent.person.customer_person.messagingConsentAt instanceof Date);
      // Vender recibe el consentimiento para avisar que el ticket sale igual (sin el correo).
      const forSale: any = await store.customers(`${marker} con consentimiento`, V);
      assert.equal(forSale.customers[0].messagingConsent, true);
      const c2 = withConsent.person.customer_person.id as bigint;
      const createdConsent = await tx.auditEvent.findFirstOrThrow({ where: { action: 'customer.consent.granted', entityId: String(c2) } });
      assert.equal(JSON.stringify(createdConsent.changes).includes('@'), false, 'La auditoría del consentimiento no guarda el correo');
      const ticketStatus = async (sale: any) => (await tx.ticketEmail.findUniqueOrThrow({ where: { saleId: BigInt(sale.sale.id) } })).status;
      // Envío apagado: el consentimiento no encola nada, y sin el 409 TICKET_EMAIL_DISABLED.
      const off = await sell(store, body(c2, cash('10000')));
      assert.equal(await ticketStatus(off), 'NOT_REQUESTED');
      assert.equal(((await tx.auditEvent.findFirstOrThrow({ where: { action: 'sale.confirmed', entityId: off.sale.id } })).changes as any).ticketEmailByConsent, undefined);
      // Envío encendido: PENDING sin la casilla, auditado como ticketEmailByConsent, sin el correo.
      const on = await sell(storeOn, body(c2, cash('10000')));
      assert.equal(await ticketStatus(on), 'PENDING');
      const onAudit = (await tx.auditEvent.findFirstOrThrow({ where: { action: 'sale.confirmed', entityId: on.sale.id } })).changes as any;
      assert.equal(onAudit.ticketEmailByConsent, true); assert.equal(onAudit.ticketEmailRequested, undefined);
      assert.equal(JSON.stringify(onAudit).includes('@'), false);
      // Con la casilla, queda como pedido (no como consentimiento).
      const askedInput = body(c2, cash('10000'));
      const asked: any = await storeOn.confirm({ ...askedInput, shiftId: String(shift.id), idempotencyKey: `${marker}-asked`, quoteHash: (await storeOn.quote(askedInput, A)).quoteHash, sendTicketEmail: true }, A);
      assert.equal(await ticketStatus(asked), 'PENDING');
      const askedAudit = (await tx.auditEvent.findFirstOrThrow({ where: { action: 'sale.confirmed', entityId: asked.sale.id } })).changes as any;
      assert.equal(askedAudit.ticketEmailRequested, true); assert.equal(askedAudit.ticketEmailByConsent, undefined);
      // Sin consentimiento y con el envío encendido: NOT_REQUESTED.
      const c3person: any = await people.create!({ name: `${marker} sin consentimiento`, email: `otro-${email}`, isCustomer: true, isSupplier: false }, A);
      const c3 = c3person.person.customer_person.id as bigint;
      assert.equal(await ticketStatus(await sell(storeOn, body(c3, cash('10000')))), 'NOT_REQUESTED');
      // PATCH consent: alta y baja con la fecha del servidor, auditadas sin el correo.
      const granted: any = await people.setConsent!(c3person.person.id, true, V);
      assert.equal(granted.person.customer_person.messagingConsent, true);
      assert.equal(await ticketStatus(await sell(storeOn, body(c3, cash('10000')))), 'PENDING');
      await people.setConsent!(c3person.person.id, false, A);
      const consentAudits = await tx.auditEvent.findMany({ where: { entity: 'Customer', entityId: String(c3), action: { startsWith: 'customer.consent.' } }, orderBy: { id: 'asc' } });
      assert.deepEqual(consentAudits.map(a => a.action), ['customer.consent.granted', 'customer.consent.revoked']);
      assert.equal(JSON.stringify(consentAudits.map(a => a.changes)).includes('@'), false);
      // Sin correo válido no hay a quién mandarlo, aunque haya consentimiento.
      const noEmail: any = await people.create!({ name: `${marker} sin correo`, isCustomer: true, isSupplier: false, messagingConsent: true }, A);
      assert.equal(await ticketStatus(await sell(storeOn, body(noEmail.person.customer_person.id, cash('10000')))), 'NO_RECIPIENT');

      // ── DNI único normalizado (RN-CLI-04) y búsqueda por DNI (RF-CLI-05) ──
      const digits = String(randomInt(10_000_000, 99_999_999)), dotted = `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
      const owner: any = await people.create!({ name: `${marker} con DNI`, document: dotted, isCustomer: true, isSupplier: false }, A);
      assert.equal(owner.person.documentKey, digits);
      await assert.rejects(() => people.create!({ name: `${marker} repetido`, document: digits, isCustomer: false, isSupplier: true }, A), DocumentTakenError);
      await assert.rejects(() => people.create!({ name: `${marker} repetido V`, document: ` ${digits.slice(0, 2)}-${digits.slice(2)} `, isCustomer: true, isSupplier: false }, V), DocumentTakenError);
      await assert.rejects(() => people.patch(c3person.person.id, { document: digits }, A), DocumentTakenError);
      await assert.rejects(() => people.patch(c3person.person.id, { document: dotted }, A), DocumentTakenError);
      // Un documento que normalizado queda vacío no choca: queda sin clave.
      const blankA: any = await people.create!({ name: `${marker} guiones`, document: '---', isCustomer: true, isSupplier: false }, A);
      const blankB: any = await people.create!({ name: `${marker} puntos`, document: '..', isCustomer: true, isSupplier: false }, A);
      assert.equal(blankA.person.documentKey, null); assert.equal(blankB.person.documentKey, null);
      assert.ok(await people.patch(c3person.person.id, { document: ' - ' }, A));
      // Búsqueda desde la venta, con puntos y sin puntos: devuelve la pista, nunca el documento.
      for (const q of [dotted, digits]) {
        for (const actor of [A, V]) {
          const found: any = await store.customers(q, actor);
          assert.deepEqual(found.customers.map((c: any) => c.id), [String(owner.person.customer_person.id)], q);
          assert.equal(found.customers[0].documentHint, `•••${digits.slice(-3)}`);
          assert.equal(found.customers[0].creditSuspended, false);
          assert.equal(JSON.stringify(found).includes(digits.slice(0, 5)), false, 'Sin el documento');
        }
      }
      // Un documento parcial no encuentra por DNI (es exacto).
      assert.equal(((await store.customers(digits.slice(0, 6), A)) as any).customers.length, 0);
      // La suspensión viaja en la búsqueda de la venta.
      assert.equal(((await store.customers(`${marker} cuenta`, V)) as any).customers[0].creditSuspended, true);
      // /people: la vendedora encuentra por DNI con el documento enmascarado (el enmascarado lo prueba people.test.ts).
      const listed = await people.list({ page: 1, pageSize: 25, q: dotted }, V);
      assert.deepEqual(listed.people.map(p => String(p.id)), [String(owner.person.id)]);
      // La vendedora no busca por correo ni teléfono (los ve enmascarados); administración sí.
      const byEmail = `otro-${marker}@exam`;
      assert.equal((await people.list({ page: 1, pageSize: 25, q: byEmail }, A)).people.length, 1);
      assert.equal((await people.list({ page: 1, pageSize: 25, q: byEmail }, V)).people.length, 0);
      throw rollback;
    }, { timeout: 60000, maxWait: 15000 }), error => error === rollback);
    assert.equal(await db.user.count({ where: { login: { startsWith: marker } } }), 0);
  } finally { await db.$disconnect(); }
});
