import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { createDatabase } from '../src/database.js';

// Migraciones contra MySQL: base vacía, todas las migraciones aplicadas (en CI, `npm run db:migrate` del job
// `migration-integration`; en local, una *_dev recién reseteada y migrada) y la semilla de las reglas de descuento por
// medio de pago (D-5, D-41) exacta. Reemplaza el control de la semilla que `verify-cash-commerce` dejó de hacer exacto
// cuando pasó a tolerar reglas extra (#79). Solo lee.
const migrationsDir = new URL('../prisma/migrations/', import.meta.url);

test('MySQL: base recién migrada con exactamente las dos reglas de descuento sembradas (D-5, D-41)', { skip: process.env.MIGRATIONS_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  const name = decodeURIComponent(url.pathname.slice(1)).toLowerCase();
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && /^[a-z0-9_]+_dev$/.test(name) && name !== 'indecia_dev', 'Solo base local *_dev de prueba, nunca indecia_dev');
  const db = createDatabase();
  try {
    // Todas las migraciones del repo aplicadas y terminadas, ninguna de más ni revertida.
    const expected = readdirSync(migrationsDir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
    const applied = await db.$queryRaw<Array<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }>>`SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY migration_name`;
    // Se ordena en JS de los dos lados: la intercalación de MySQL pone el guion bajo antes que los dígitos.
    assert.deepEqual(applied.map(m => m.migration_name).sort(), expected, 'todas las migraciones del repo, y solo ellas');
    assert.ok(applied.every(m => m.finished_at !== null && m.rolled_back_at === null), 'todas terminadas y ninguna revertida');
    // Base vacía: nadie cargó datos todavía (la semilla no depende de un usuario).
    assert.equal(await db.user.count(), 0, 'base vacía: sin usuarios');

    // Exactamente las dos reglas de la migración 202611080004, activas y sin autor.
    // Bits del día: domingo 1, lunes 2, martes 4, miércoles 8, jueves 16, viernes 32, sábado 64.
    const rules = await db.paymentMethodDiscountRule.findMany({ orderBy: { id: 'asc' } });
    assert.deepEqual(rules.map(r => ({ weekdayMask: r.weekdayMask, percent: r.percent.toFixed(6), minGross: r.minGross.toFixed(2), active: r.active, createdById: r.createdById, updatedById: r.updatedById })), [
      { weekdayMask: 16 | 32, percent: '5.000000', minGross: '0.00', active: true, createdById: null, updatedById: null }, // jueves y viernes, 5 %
      { weekdayMask: 8, percent: '10.000000', minGross: '30000.00', active: true, createdById: null, updatedById: null }, // miércoles, 10 % si supera $30.000
    ]);
  } finally { await db.$disconnect(); }
});
