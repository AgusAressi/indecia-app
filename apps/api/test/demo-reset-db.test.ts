import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../src/database.js';
import { buildApp } from '../src/app.js';
import { prismaAuthStore } from '../src/auth/store.js';
import { resetDemoDatabase, type ResetCounts } from '../src/demo/reset.js';
import { readDemoUsers } from '../src/demo/guards.js';
// Módulo JS de los scripts de verificación (F2.3, D-104). Los tests no pasan por `tsc` (solo `src`).
import { assertLotConsistency } from '../../../scripts/lot-consistency.mjs';

// D-152: el reinicio de la demo contra el MySQL de prueba fijo. No pasa por los frenos de Railway (eso es del CLI y de
// `demo-guards.test.ts`); tiene su propio freno: solo 127.0.0.1 y la base `indecia_demo_test_dev`, recién creada.
// Correr con DEMO_RESET_DB_TEST=1 y DATABASE_URL en la línea de comandos. Datos y contraseñas ficticios.
const users = readDemoUsers({
  DEMO_LOGIN_SUPERADMIN: 'demo.super', DEMO_PASSWORD_SUPERADMIN: 'Ficticia-super-0001',
  DEMO_LOGIN_ADMIN: 'demo.admin', DEMO_PASSWORD_ADMIN: 'Ficticia-admin-0002',
  DEMO_LOGIN_SELLER: 'demo.vendedora', DEMO_PASSWORD_SELLER: 'Ficticia-vende-0003',
});

test('MySQL: demo:reset borra, migra y siembra; repetido da lo mismo y restaura las contraseñas', { skip: process.env.DEMO_RESET_DB_TEST !== '1', timeout: 600_000 }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(url.hostname === '127.0.0.1' && decodeURIComponent(url.pathname.slice(1)) === 'indecia_demo_test_dev', 'Solo 127.0.0.1 y la base indecia_demo_test_dev');
  assert.ok(users.ok);
  const databaseUrl = process.env.DATABASE_URL!;
  const lines: string[] = [];
  const reset = () => resetDemoDatabase({ databaseUrl, users: users.users, log: line => lines.push(line) });

  // No se comparan importes de las ventas: las reglas de descuento por medio de pago (D-5, D-41) las siembra la
  // migración adentro del mismo reinicio, así que no se pueden apagar antes con `disablePaymentMethodDiscountRules`, y
  // cambian el total según el día en que corre. Que las ventas de la semilla valgan los 7 días lo prueba, sin base,
  // `demo-sales.test.ts`. Acá solo conteos, que no dependen del día.
  const first = await reset();
  const db = createDatabase();
  try {
    await checkSeed(db, first);
    const snapshot = await tableCounts(db);

    // Segunda corrida sobre la base ya cargada (como la del cron de cada noche): los mismos conteos.
    // Antes, se rompe la contraseña de la vendedora en la base: el reinicio la restaura.
    await db.user.update({ where: { login: 'demo.vendedora' }, data: { passwordHash: 'hash-roto-ficticio', mustChangePassword: true, active: false } });
    await db.$disconnect();
    const second = await reset();
    assert.deepEqual({ ...second, droppedTables: 0 }, { ...first, droppedTables: 0 });
    assert.equal(first.droppedTables, 0, 'la primera corrida arranca de una base vacía');
    assert.ok(second.droppedTables > 30, 'la segunda borra todas las tablas, incluida _prisma_migrations');
    const again = createDatabase();
    try {
      await checkSeed(again, second);
      assert.deepEqual(await tableCounts(again), snapshot, 'mismos conteos en todas las tablas');
    } finally { await again.$disconnect(); }

    // En consola, solo pasos y conteos: nada de la URL, el host, la base, usuarios ni contraseñas.
    const text = lines.join('\n');
    for (const value of [databaseUrl, url.password, url.username, 'indecia_demo_test_dev', '127.0.0.1', 'demo.super', 'demo.vendedora', 'Ficticia-']) assert.ok(!value || !text.includes(value), `la consola no muestra ${value}`);
  } finally { await db.$disconnect().catch(() => {}); }
});

async function checkSeed(db: ReturnType<typeof createDatabase>, counts: ResetCounts) {
  assert.ok(counts.migrations > 0);
  assert.deepEqual([counts.users, counts.accounts, counts.suppliers, counts.customers, counts.products, counts.sales, counts.closedShifts], [3, 5, 3, 4, 16, 3, 1]);
  assert.ok(counts.nearLots >= 3, 'hay lotes que vencen en 7 días o menos (promoción sugerida, RF-VTO-07)');
  assert.equal(counts.expiringToday, 1, 'un lote vence hoy');
  assert.equal(counts.expiredLots, 0, 'sin lotes ya vencidos: nada confirmado se corrige a mano');
  assert.ok(counts.tasks >= 1, 'la revisión diaria dejó la tarea de vencimientos');
  // Los tres usuarios entran con su contraseña y sin cambio obligatorio.
  const origin = 'http://127.0.0.1:5173';
  const app = buildApp({ checkDatabase: async () => {}, auth: { store: prismaAuthStore(db), publicOrigin: origin, secureCookies: false } });
  try {
    for (const user of users.ok ? users.users : []) {
      const response = await app.inject({ method: 'POST', url: '/auth/login', remoteAddress: '127.70.71.72', headers: { origin }, payload: { login: user.login, password: user.password } });
      assert.equal(response.statusCode, 200, user.role);
      const body = response.json() as { user: { role: string; mustChangePassword: boolean; active: boolean } };
      assert.deepEqual([body.user.role, body.user.mustChangePassword, body.user.active], [user.role, false, true]);
    }
  } finally { await app.close(); }
  // Datos ficticios: correos solo @example.com; ninguna persona con documento.
  const people = await db.person.findMany({ select: { email: true, document: true } });
  assert.ok(people.every(p => (p.email === null || p.email.endsWith('@example.com')) && p.document === null));
  // Cuenta corriente con saldo: la venta a cuenta quedó pendiente.
  assert.equal(await db.customer.count({ where: { creditEnabled: true } }), 1);
  assert.ok(await db.collectible.count() >= 1);
  // Lotes consistentes con sus movimientos (F2.3, D-104).
  assert.ok(await assertLotConsistency(db, 'demo:reset') >= 16);
}

/** Filas de cada tabla del esquema (menos `_prisma_migrations`, que se compara aparte con `migrations`). */
async function tableCounts(db: ReturnType<typeof createDatabase>) {
  const tables = await db.$queryRaw<{ name: string }[]>`SELECT TABLE_NAME AS name FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME`;
  const counts: Record<string, number> = {};
  for (const { name } of tables) {
    if (name === '_prisma_migrations') continue;
    const rows = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT COUNT(*) AS n FROM \`${name.replaceAll('`', '``')}\``);
    counts[name] = Number(rows[0]!.n);
  }
  return counts;
}
