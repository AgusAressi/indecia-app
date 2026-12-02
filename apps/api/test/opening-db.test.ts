import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Prisma, type PrismaClient } from '@prisma/client';
import { createDatabase } from '../src/database.js';
import { hashPassword } from '../src/auth/routes.js';
import { verifyActorPassword } from '../src/imports/opening-command.js';
import { applyOpening, assertOpeningDatabase, OPENING_APPLIED_ACTION, prepareOpening, previewOpening, type OpeningRun } from '../src/imports/opening.js';
import { stockOf } from '../src/inventory/stock.js';
import { customerDebt } from '../src/commerce/customer-balance.js';
import { businessDate } from '../src/commerce/calculation.js';

// F3.7 PR A contra MySQL (datos ficticios, los de `docs/changes/2026-12-f3-7-migracion/muestras/`). CA-MIG-01 a 06;
// el 07 (guard) está en opening.test.ts.
//
// La apertura exige una base sin movimientos ni cobrables, así que este test corre en su propia base limpia (en CI,
// `indecia_opening_ci_dev`; en local, una *_dev recién migrada). Los rechazos se prueban contra la base de verdad (que no
// escriba nada es justamente lo que se verifica) o dentro de una transacción que se revierte cuando hace falta cambiar
// la base; el `--apply` correcto se confirma de verdad, al final.
const muestra = (file: string) => readFileSync(new URL(`../../../docs/changes/2026-12-f3-7-migracion/muestras/${file}`, import.meta.url));

test('MySQL: apertura de la convivencia (CA-MIG-01 a CA-MIG-06)', { skip: process.env.OPENING_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  const name = decodeURIComponent(url.pathname.slice(1)).toLowerCase();
  // Mismo criterio que el guard (`seguridad` B1): en minúsculas, nombre simple terminado en _dev, nunca indecia_dev.
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && /^[a-z0-9_]+_dev$/.test(name) && name !== 'indecia_dev', 'Solo base local *_dev de prueba, nunca indecia_dev');
  const database = assertOpeningDatabase(process.env.DATABASE_URL, false);
  const db = createDatabase();
  try {
    const counts = async (client: Prisma.TransactionClient | PrismaClient = db) => ({
      stockOpenings: await client.stockOpening.count(), customerOpenings: await client.customerOpening.count(), movements: await client.stockMovement.count(),
      lots: await client.lot.count(), collectibles: await client.collectible.count(), audits: await client.auditEvent.count(),
    });
    assert.deepEqual(await counts(), { stockOpenings: 0, customerOpenings: 0, movements: 0, lots: 0, collectibles: 0, audits: 0 }, 'La base tiene que estar recién migrada (resetéala antes de correr este test)');

    // ── Datos ficticios (catálogo y personas; no son operaciones confirmadas) ──
    const role = (code: string) => db.role.upsert({ where: { code }, create: { code }, update: {} });
    const user = async (login: string, code: string, active = true) => db.user.create({ data: { login, passwordHash: 'not-an-authentication-credential', roleId: (await role(code)).id, mustChangePassword: false, active } });
    await user('opening-sa', 'SUPERADMIN'); await user('opening-admin', 'ADMIN'); await user('opening-sa-off', 'SUPERADMIN', false);
    const sku = (code: string, name: string, unit: 'UNIT' | 'KG' | 'PENDING', sourceStock: string | null, tracksStock = true) =>
      db.sku.create({ data: { code, unit, sourceStock, tracksStock, product: { create: { name } } } });
    const s1 = await sku('900001', 'Galletitas de arroz ficticias x 100 g', 'UNIT', '10');
    const s2 = await sku('900002', 'Avena arrollada ficticia', 'KG', '2.5');
    const s3 = await sku('900003', 'Miel ficticia x 500 g', 'UNIT', '4');
    const s4 = await sku('900004', 'Yerba ficticia x 1 kg', 'UNIT', '0');
    const s5 = await sku('900005', 'Producto ficticio sin clasificar', 'PENDING', '3');
    const s6 = await sku('900006', 'Servicio ficticio sin stock', 'UNIT', null, false);
    const s7 = await db.sku.create({ data: { code: '900007', unit: 'UNIT', sourceStock: '2.500000000001', active: false, product: { create: { name: 'Producto ficticio inactivo' } } } });
    const batchId = 'opening-test-batch';
    await db.personImportBatch.create({ data: { id: batchId, checksum: 'f'.repeat(64), sourceSystem: 'Loguisoft', status: 'APPLIED', appliedAt: new Date() } });
    const person = async (name: string, refs: string[], customer = true, anonymizedAt: Date | null = null, extra: { active?: boolean; creditEnabled?: boolean } = {}) => {
      const created = await db.person.create({ data: { name, anonymizedAt, active: extra.active ?? true, ...(customer ? { customer_person: { create: { creditEnabled: extra.creditEnabled ?? false } } } : {}) }, include: { customer_person: true } });
      for (const [index, sourceId] of refs.entries()) await db.externalPersonReference.create({ data: { sourceSystem: 'Loguisoft', sourceId, personId: created.id, batchId, alias: index > 0 } });
      return created.customer_person?.id ?? null;
    };
    const cA = (await person('Cliente Ficticio Uno', ['990001', '990011'], true, null, { creditEnabled: true }))!;
    const cB = (await person('Cliente Ficticio Dos', ['990002']))!;
    await person('Proveedor Ficticio Tres', ['990003'], false);
    await person('Cliente anonimizado #4', ['990004'], true, new Date());
    const cE = (await person('Cliente Ficticio Cinco', ['990005']))!;
    await person('Cliente Ficticio Seis', ['990006'], true, null, { active: false });
    await person('CONSUMIDOR FINAL', ['990007']);

    const base: OpeningRun = { stockCsv: muestra('conteo-ejemplo.csv'), customersCsv: muestra('saldos-ejemplo.csv'), cutoff: '2026-11-30T20:00', actorLogin: 'opening-sa', database };
    const csv = (header: string, ...rows: string[]) => `${header}\n${rows.join('\n')}\n`;
    const stockCsv = (...rows: string[]) => csv('codigo;nombre;cantidad', ...rows);
    const balances = (...rows: string[]) => csv('loguisoft_id;saldo', ...rows);
    const rollback = new Error('ROLLBACK_OPENING');
    const scopedTo = (tx: Prisma.TransactionClient) => new Proxy(tx, { get: (target, key) => key === '$transaction' ? (fn: (client: typeof tx) => unknown) => fn(tx) : (target as never)[key] }) as unknown as PrismaClient;
    const inRollback = (fn: (tx: Prisma.TransactionClient, scoped: PrismaClient) => Promise<void>) =>
      assert.rejects(db.$transaction(async tx => { await fn(tx, scopedTo(tx)); throw rollback; }, { timeout: 120000 }), rollback);
    const codesOf = async (input: OpeningRun, client: PrismaClient = db) => (await previewOpening(client, input)).plan.rejections.map(r => r.code).sort();
    const untouched = await counts();
    /** CA-MIG-02: con rechazos, el `--apply` (con el SHA de su propia acta) no escribe nada. */
    const rejectedWithoutWrites = async (input: OpeningRun) => {
      const preview = await previewOpening(db, input);
      assert.equal(preview.summary.blocked, true);
      await assert.rejects(applyOpening(db, input, preview.actaSha), { code: 'OPENING_REJECTED' });
      assert.deepEqual(await counts(), untouched);
      return preview;
    };

    // ── Vista previa de las muestras: lo que se espera ──
    const preview = await previewOpening(db, base);
    assert.deepEqual(preview.plan.rejections, []);
    assert.deepEqual(preview.plan.stock.lines.map(l => [l.code, l.quantity.toString()]), [['900001', '12'], ['900002', '2.75'], ['900004', '0']]);
    assert.deepEqual(preview.plan.stock.notCounted.map(n => n.code), ['900003', '900005']); // D-103, el filtro de la plantilla
    assert.deepEqual(preview.plan.stock.inactiveNotCounted.map(n => [n.code, n.sourceStock.toFixed()]), [['900007', '2.500000000001']]);
    assert.equal(preview.plan.stock.blankRows, 1);
    assert.ok(preview.acta.includes('| 900007 | Producto ficticio inactivo | unidad | 2.500000000001 |'), 'sourceStock sin redondear');
    assert.ok(preview.acta.includes(`| 900001 | ${s1.id} | Galletitas de arroz ficticias x 100 g | unidad | 12 |`), 'id interno del SKU en el anexo');
    assert.deepEqual(preview.plan.customers.lines.map(l => [l.loguisoftId, l.creditEnabled]), [['990001', true], ['990002', false]]);
    assert.deepEqual(preview.plan.customers.lines.map(l => [l.loguisoftId, l.amount.toFixed(2)]), [['990001', '1500.50'], ['990002', '320.00']]);
    assert.equal(preview.plan.customers.zeroOmitted, 1);
    assert.equal(preview.summary.customers.total, '1820.50');
    assert.equal((await previewOpening(db, base)).actaSha, preview.actaSha, 'el acta es determinista');
    assert.ok(preview.acta.includes(`| 990001 | Cliente Ficticio Uno | ${cA} | $ 1500.50 |`));
    // D-145: sección aparte, con la columna para que la dueña marque si se habilita la cuenta corriente.
    assert.ok(preview.acta.split('## Clientes con saldo y sin cuenta corriente habilitada')[1]!.split('## Rechazos')[0]!.includes(`| 990002 | Cliente Ficticio Dos | ${cB} | $ 320.00 |  |`));
    assert.deepEqual(await counts(), untouched, 'la vista previa no escribe');

    // ── CA-MIG-02: cualquier rechazo deja la base sin cambios ──
    let rejected = await rejectedWithoutWrites({ ...base, stockCsv: stockCsv('999999;x;1', '900001;x;1', '900001;x;2', '900005;x;1', '900006;x;1', '900002;x;1,2345', '900004;x;1.5', ';x;3', '900003;x;-1') });
    assert.deepEqual(rejected.plan.rejections.map(r => [r.rowNumber, r.code]), [[2, 'STOCK_CODE_UNKNOWN'], [4, 'STOCK_CODE_REPEATED'], [5, 'STOCK_UNIT_PENDING'], [6, 'STOCK_NOT_TRACKED'], [7, 'STOCK_QUANTITY_INVALID'], [8, 'UNIT_QUANTITY_FORMAT'], [9, 'STOCK_CODE_MISSING'], [10, 'STOCK_QUANTITY_INVALID']]);
    assert.deepEqual(await codesOf({ ...base, stockCsv: stockCsv('900002;x;1.500') }), ['BULK_QUANTITY_AMBIGUOUS']);
    // D-145: un producto inactivo contado se rechaza y aparece en el acta.
    rejected = await rejectedWithoutWrites({ ...base, stockCsv: stockCsv('900007;x;1') });
    assert.deepEqual(rejected.plan.rejections.map(r => [r.rowNumber, r.code]), [[2, 'STOCK_PRODUCT_INACTIVE']]);
    assert.ok(rejected.acta.includes('STOCK_PRODUCT_INACTIVE'));
    // D-145: la planilla con el aviso arriba se lee igual.
    assert.deepEqual(await codesOf({ ...base, stockCsv: '# Usá coma para los decimales: 1,5\n' + stockCsv('900001;x;12') }), []);
    rejected = await rejectedWithoutWrites({ ...base, customersCsv: balances('990003;10', '990004;10', '990001;10', '990011;5', '990099;10', '990002;1,234', 'abc;1') });
    assert.deepEqual(rejected.plan.rejections.map(r => [r.rowNumber, r.code]), [[2, 'NOT_A_CUSTOMER'], [3, 'CUSTOMER_ANONYMIZED'], [5, 'DUPLICATE_CUSTOMER'], [6, 'CUSTOMER_UNKNOWN'], [7, 'BALANCE_DECIMALS'], [8, 'BALANCE_ID_INVALID']]);
    // Revisor Q1 y Q3: inactivo, "Consumidor final", un 0 de un ID que no existe y un 0 repetido (alias) también frenan.
    rejected = await rejectedWithoutWrites({ ...base, customersCsv: balances('990006;10', '990007;10', '990098;0', '990001;0', '990011;5') });
    assert.deepEqual(rejected.plan.rejections.map(r => [r.rowNumber, r.code]), [[2, 'CUSTOMER_INACTIVE'], [3, 'GENERIC_CUSTOMER'], [4, 'CUSTOMER_UNKNOWN'], [6, 'DUPLICATE_CUSTOMER']]);
    assert.deepEqual(await codesOf({ ...base, stockCsv: 'codigo,cantidad\n900001,1\n' }), ['STOCK_HEADER']);
    assert.deepEqual(await codesOf({ ...base, stockCsv: stockCsv('900001;x;') }), ['STOCK_EMPTY']);
    for (const actorLogin of ['opening-admin', 'opening-sa-off', 'no-existe']) await rejectedWithoutWrites({ ...base, actorLogin });
    assert.deepEqual(await codesOf({ ...base, actorLogin: 'opening-admin' }), ['ACTOR_NOT_SUPERADMIN']);
    assert.deepEqual(await codesOf({ ...base, cutoff: '2099-01-01T00:00' }), ['CUTOFF_IN_FUTURE']);
    await rejectedWithoutWrites({ ...base, cutoff: '2099-01-01T00:00' });

    // ── CA-MIG-06: un saldo negativo frena la apertura y aparece en el acta (aparte) ──
    const negative = await rejectedWithoutWrites({ ...base, customersCsv: balances('990001;1500,50', '990005;-80,00') });
    assert.deepEqual(negative.plan.rejections, []);
    assert.deepEqual(negative.plan.negatives.map(n => [n.loguisoftId, n.name, n.amount.toFixed(2)]), [['990005', 'Cliente Ficticio Cinco', '-80.00']]);
    assert.ok(negative.acta.includes('| 3 | 990005 | Cliente Ficticio Cinco | $ -80.00 |'));
    assert.equal(JSON.stringify(negative.summary).includes('Cliente Ficticio'), false);
    const anonymizedNegative = await previewOpening(db, { ...base, customersCsv: balances('990004;-5') });
    assert.deepEqual(anonymizedNegative.plan.negatives.map(n => n.name), ['(cliente anonimizado)']);

    // Revisor, segunda pasada: el mismo ID dos veces aunque no sea cliente y venga en 0.
    rejected = await rejectedWithoutWrites({ ...base, customersCsv: balances('990003;0', '990003;0') });
    assert.deepEqual(rejected.plan.rejections.map(r => [r.rowNumber, r.code]), [[3, 'DUPLICATE_CUSTOMER']]);
    // ── `seguridad` M1: la contraseña del actor, con la verificación del ingreso ──
    await db.user.update({ where: { login: 'opening-sa' }, data: { passwordHash: await hashPassword('clave-ficticia-de-prueba') } });
    assert.equal(await verifyActorPassword(db, 'opening-sa', 'clave-ficticia-de-prueba'), true);
    assert.equal(await verifyActorPassword(db, 'opening-sa', 'otra-clave'), false);
    assert.equal(await verifyActorPassword(db, 'no-existe', 'clave-ficticia-de-prueba'), false);
    assert.equal(await verifyActorPassword(db, 'opening-sa-off', 'not-an-authentication-credential'), false);
    // Con la contraseña temporal no aplica (revisor, segunda pasada).
    await db.user.update({ where: { login: 'opening-sa' }, data: { mustChangePassword: true } });
    assert.equal(await verifyActorPassword(db, 'opening-sa', 'clave-ficticia-de-prueba'), false);
    await db.user.update({ where: { login: 'opening-sa' }, data: { mustChangePassword: false } });

    // ── CA-MIG-03: sin el SHA, o con uno que no coincide (cambió un archivo, el corte o la base), no se aplica ──
    await assert.rejects(applyOpening(db, base, ''), { code: 'ACTA_SHA_REQUIRED' });
    await assert.rejects(applyOpening(db, base, 'f'.repeat(64)), { code: 'ACTA_SHA_MISMATCH' });
    await assert.rejects(applyOpening(db, { ...base, stockCsv: Buffer.concat([base.stockCsv as Buffer, Buffer.from('\n')]) }, preview.actaSha), { code: 'ACTA_SHA_MISMATCH' });
    await assert.rejects(applyOpening(db, { ...base, customersCsv: balances('990001;1500,50', '990002;320.01') }, preview.actaSha), { code: 'ACTA_SHA_MISMATCH' });
    await assert.rejects(applyOpening(db, { ...base, cutoff: '2026-11-30T20:01' }, preview.actaSha), { code: 'ACTA_SHA_MISMATCH' });
    await assert.rejects(applyOpening(db, { ...base, database: 'indecia' }, preview.actaSha), { code: 'ACTA_SHA_MISMATCH' });
    await inRollback(async (tx, scoped) => {
      await tx.sku.update({ where: { id: s4.id }, data: { sourceStock: '7' } }); // la base cambió después del acta
      await assert.rejects(applyOpening(scoped, base, preview.actaSha), { code: 'ACTA_SHA_MISMATCH' });
    });
    assert.deepEqual(await counts(), untouched);

    // ── CA-MIG-05 (D-108): con movimientos de stock (o cobrables) ya cargados, no se aplica ──
    await inRollback(async (tx, scoped) => {
      const warehouse = await tx.warehouse.upsert({ where: { name: 'Depósito principal' }, create: { name: 'Depósito principal' }, update: {} });
      const author = await tx.user.findUniqueOrThrow({ where: { login: 'opening-sa' } });
      const adjustment = await tx.stockAdjustment.create({ data: { skuId: s3.id, authorId: author.id, quantity: '-1', reason: 'Ajuste ficticio anterior a la apertura' } });
      await tx.stockMovement.create({ data: { skuId: s3.id, warehouseId: warehouse.id, adjustmentId: adjustment.id, quantity: '-1', postedAt: new Date('2026-11-29T15:00:00.000Z'), originKey: 'opening-test:previous' } });
      const withMovement = await previewOpening(scoped, base);
      assert.deepEqual(withMovement.plan.rejections.map(r => r.code), ['STOCK_MOVEMENTS_EXIST']);
      await assert.rejects(applyOpening(scoped, base, withMovement.actaSha), { code: 'OPENING_REJECTED' });
      assert.equal(await tx.stockOpening.count(), 0);
    });
    await inRollback(async tx => {
      // Un cobrable necesita su origen (venta o saldo inicial): uno de saldo inicial cargado por fuera.
      const opening = await tx.customerOpening.create({ data: { customerId: cB, amount: '10', cutoff: new Date('2026-11-29T15:00:00.000Z'), sourceKey: 'opening-test:previous' } });
      await tx.collectible.create({ data: { customerId: cB, amount: '10', currency: 'ARS', openingId: opening.id } });
      assert.deepEqual((await prepareOpening(tx, base)).rejections.map(r => r.code), ['CUSTOMER_OPENING_EXISTS', 'COLLECTIBLES_EXIST']);
    });
    assert.deepEqual(await counts(), untouched);

    // ── CA-MIG-02 (revisor, mejora 7): una falla a mitad de camino (en la auditoría del segundo producto, con los saldos y
    // el primer producto ya escritos) no deja nada: ni aperturas, ni lotes, ni movimientos, ni cobrables, ni auditoría ──
    let auditCalls = 0;
    const failing = new Proxy(db, { get: (target, key) => key !== '$transaction' ? (target as never)[key]
      : (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options: never) => db.$transaction(tx => fn(new Proxy(tx, { get: (t, k) => k !== 'auditEvent' ? (t as never)[k]
        : new Proxy(t.auditEvent, { get: (a, m) => m !== 'create' ? (a as never)[m] : async (args: { data: { action: string } }) => {
          if (args.data.action === 'stock.opening' && ++auditCalls === 2) throw new Error('FALLA_A_MITAD_DE_CAMINO');
          return a.create(args as never);
        } }) })), options) }) as PrismaClient;
    await assert.rejects(applyOpening(failing, base, preview.actaSha), /FALLA_A_MITAD_DE_CAMINO/);
    assert.equal(auditCalls, 2);
    assert.deepEqual(await counts(), untouched);

    // ── CA-MIG-01: conteo y saldos válidos. Dos `--apply` a la vez: uno aplica y el otro responde "ya aplicada" ──
    const results = await Promise.all([applyOpening(db, base, preview.actaSha), applyOpening(db, base, preview.actaSha)]);
    assert.deepEqual(results.map(r => r.status).sort(), ['already-applied', 'applied']);
    const applied = results.find(r => r.status === 'applied')!;
    assert.deepEqual(applied.status === 'applied' && applied.reconciliation, { totalUnits: '12', totalKg: '2.750', customersTotal: '1820.50' });
    const all = [s1, s2, s3, s4, s5, s6, s7];
    const stock = await stockOf(db as unknown as Prisma.TransactionClient, all.map(s => ({ id: s.id, sourceStock: s.sourceStock })));
    assert.deepEqual(all.map(s => [s.code, stock.get(String(s.id))!.toString()]), [['900001', '12'], ['900002', '2.75'], ['900003', '0'], ['900004', '0'], ['900005', '0'], ['900006', '0'], ['900007', '0']]);
    const lots = await db.lot.findMany({ orderBy: { skuId: 'asc' } });
    assert.deepEqual(lots.map(l => [l.skuId, l.origin, l.expiresOn, l.actionState, l.receivedOn?.toISOString().slice(0, 10)]), [[s1.id, 'OPENING', null, 'ACTIVE', businessDate(new Date('2026-11-30T23:00:00.000Z'))], [s2.id, 'OPENING', null, 'ACTIVE', '2026-11-30']]);
    const openings = await db.stockOpening.findMany({ orderBy: { skuId: 'asc' } });
    assert.deepEqual(openings.map(o => [o.skuId, o.quantity.toString(), o.cutoff.toISOString()]), [[s1.id, '12', '2026-11-30T23:00:00.000Z'], [s2.id, '2.75', '2026-11-30T23:00:00.000Z'], [s4.id, '0', '2026-11-30T23:00:00.000Z']]);
    assert.equal((await customerDebt(db as unknown as Prisma.TransactionClient, cA)).toFixed(2), '1500.50');
    assert.equal((await customerDebt(db as unknown as Prisma.TransactionClient, cB)).toFixed(2), '320.00');
    assert.equal((await customerDebt(db as unknown as Prisma.TransactionClient, cE)).toFixed(2), '0.00');
    const collectibles = await db.collectible.findMany({ include: { opening: true }, orderBy: { customerId: 'asc' } });
    assert.deepEqual(collectibles.map(c => [c.customerId, c.amount.toFixed(2), c.saleId, c.opening?.amount.toFixed(2)]), [[cA, '1500.50', null, '1500.50'], [cB, '320.00', null, '320.00']]);
    // Auditoría: una general y una por producto y por cliente, sin nombres ni IDs de Loguisoft.
    const audits = await db.auditEvent.findMany({ orderBy: { id: 'asc' } });
    assert.deepEqual(audits.map(a => a.action).sort(), ['customer.opening', 'customer.opening', OPENING_APPLIED_ACTION, 'stock.opening', 'stock.opening', 'stock.opening']);
    const general = audits.find(a => a.action === OPENING_APPLIED_ACTION)!;
    assert.equal(general.entityId, preview.actaSha);
    assert.equal((general.changes as Record<string, unknown>).cutoffUtc, '2026-11-30T23:00:00.000Z');
    assert.deepEqual(audits.filter(a => a.action === 'customer.opening').map(a => [a.entityId, (a.changes as Record<string, unknown>).amount]), [[String(cA), '1500.50'], [String(cB), '320.00']]);
    const auditText = JSON.stringify(audits.map(a => a.changes));
    for (const secret of ['Cliente Ficticio', '990001', '990002', 'Galletitas']) assert.equal(auditText.includes(secret), false, secret);
    const afterApply = await counts();

    // ── CA-MIG-04: repetirlo no duplica nada ──
    assert.equal((await applyOpening(db, base, preview.actaSha)).status, 'already-applied');
    assert.deepEqual(await counts(), afterApply);
    // Con la misma acta pero otros archivos, no es una repetición: no se aplica.
    await assert.rejects(applyOpening(db, { ...base, customersCsv: balances('990001;1') }, preview.actaSha), { code: 'ACTA_SHA_MISMATCH' });
    // Una segunda apertura (otra acta) se rechaza: D-107, se carga una sola vez.
    const second = await previewOpening(db, { ...base, customersCsv: balances('990005;50') });
    assert.deepEqual(second.plan.rejections.map(r => r.code), ['STOCK_OPENING_EXISTS', 'CUSTOMER_OPENING_EXISTS', 'STOCK_MOVEMENTS_EXIST', 'COLLECTIBLES_EXIST']);
    await assert.rejects(applyOpening(db, { ...base, customersCsv: balances('990005;50') }, second.actaSha), { code: 'OPENING_REJECTED' });
    assert.deepEqual(await counts(), afterApply);
  } finally { await db.$disconnect(); }
});
