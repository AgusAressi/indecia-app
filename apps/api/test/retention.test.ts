import assert from 'node:assert/strict';
import test from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { purgeAccessData } from '../src/auth/store.js';
import { retentionCutoff, runRetentionPurge, RETENTION_PURGE_JOB } from '../src/retention.js';
import { DAILY_REVIEW_JOB } from '../src/inventory/daily-review.js';

// F3.8 · Purga de retención (`05` §6.4). La prueba contra MySQL (filas reales de más y de menos de un año, AuditEvent
// intacto) está en scripts/verify-auth.mjs. Acá: tandas, cortes y que una falla no toca la revisión de vencimientos.

function fakeDb(deletes: Record<string, number[]>) {
  const statements: { sql: string; values: unknown[] }[] = [];
  const runs = new Map<string, { result: string; detail?: unknown }>();
  const db = {
    async $executeRaw(strings: TemplateStringsArray, ...values: unknown[]) {
      const sql = strings.join('?'); statements.push({ sql, values });
      const table = /DELETE FROM (\w+)/.exec(sql)?.[1] ?? '';
      return deletes[table]?.shift() ?? 0;
    },
    scheduledRun: {
      async create({ data }: { data: { job: string; result: string } }) { if (runs.has(data.job)) throw Object.assign(new Error('dup'), { code: 'P2002' }); runs.set(data.job, { result: data.result }); return data; },
      async update({ where, data }: { where: { job_runDate: { job: string } }; data: { result: string; detail?: unknown } }) { runs.set(where.job_runDate.job, { result: data.result, detail: data.detail }); return data; },
    },
  };
  return { db: db as unknown as PrismaClient, statements, runs };
}

test('retención: un año antes, en UTC', () => {
  assert.equal(retentionCutoff(new Date('2026-11-26T15:00:00.000Z')).toISOString(), '2025-11-26T15:00:00.000Z');
  assert.equal(retentionCutoff(new Date('2028-02-29T10:00:00.000Z')).toISOString(), '2027-03-01T10:00:00.000Z');
});

test('purga: borra en tandas (DELETE ... LIMIT en bucle) solo AccessEvent y Session, nunca AuditEvent', async () => {
  const f = fakeDb({ AccessEvent: [2, 2, 1], Session: [2, 0] });
  const cutoff = new Date('2025-11-26T12:00:00.000Z');
  const detail = await purgeAccessData(f.db, cutoff, 2);
  assert.deepEqual(detail, { accessEvents: 5, sessions: 2, batches: 5, truncated: false });
  assert.equal(f.statements.length, 5);
  for (const statement of f.statements) {
    assert.match(statement.sql, /^DELETE FROM (AccessEvent WHERE createdAt|Session WHERE expiresAt) < \? ORDER BY id LIMIT \?$/);
    assert.deepEqual(statement.values, [cutoff, 2]);
  }
  assert.equal(f.statements.some(statement => /AuditEvent/.test(statement.sql)), false);
  // Con un tope de tandas, corta y lo informa (la próxima corrida sigue).
  const capped = await purgeAccessData(fakeDb({ AccessEvent: [2, 2, 2, 2], Session: [] }).db, cutoff, 2, 2);
  assert.equal(capped.truncated, true); assert.equal(capped.accessEvents, 4);
});

test('purga: queda en su propio ScheduledRun con cantidades; si falla, la revisión de vencimientos no se entera', async () => {
  const now = new Date('2026-11-26T13:00:00.000Z'); // 10:00 de Córdoba
  const ok = fakeDb({ AccessEvent: [3], Session: [1] });
  const rawDone = { personBatches: 1, personRows: 4, productBatches: 0, productRows: 0, truncated: false };
  const result = await runRetentionPurge(ok.db, now, false, undefined, async () => rawDone);
  assert.equal(result.result, 'OK');
  assert.deepEqual(ok.runs.get(RETENTION_PURGE_JOB), { result: 'OK', detail: { accessEvents: 3, sessions: 1, batches: 2, truncated: false, importRaw: rawDone } });
  assert.equal(ok.runs.has(DAILY_REVIEW_JOB), false);
  // Falla la purga: FAILED solo con el código, en su fila. La fila de la revisión diaria no se toca.
  const failing = fakeDb({});
  failing.runs.set(DAILY_REVIEW_JOB, { result: 'OK' });
  const failed = await runRetentionPurge(failing.db, now, false, async () => { throw Object.assign(new Error('Persona ficticia'), { code: 'P1001' }); });
  assert.deepEqual(failed, { ran: true, result: 'FAILED', detail: { error: 'P1001' } });
  assert.deepEqual(failing.runs.get(RETENTION_PURGE_JOB), { result: 'FAILED', detail: { error: 'P1001' } });
  assert.deepEqual(failing.runs.get(DAILY_REVIEW_JOB), { result: 'OK' });
});

// ── F3.8 PR B (decisión 5): `raw` de las importaciones a los 90 días de aplicadas ──
import { readFileSync } from 'node:fs';
import { rawCutoff, RAW_RETENTION_DAYS } from '../src/imports/raw-purge.js';

test('raw: el corte es 90 días antes de ahora', () => {
  assert.equal(RAW_RETENTION_DAYS, 90);
  assert.equal(rawCutoff(new Date('2026-11-27T12:00:00.000Z')).toISOString(), '2026-08-29T12:00:00.000Z');
});

test('raw: la reimportación no lee `raw` (corta por status APPLIED y solo escribe filas)', () => {
  for (const file of ['personas.ts', 'products.ts']) {
    const source = readFileSync(new URL(`../src/imports/${file}`, import.meta.url), 'utf8');
    assert.match(source, /if \(batch\.status === 'APPLIED'\) return \{ applied: false/, `${file}: corta por APPLIED`);
    // Las filas de importación solo se crean; nunca se leen (ni findMany, ni findFirst, ni select de raw).
    assert.equal(/ImportRow\.(find|aggregate|groupBy|count)/.test(source), false, `${file}: no lee las filas`);
    assert.equal(/\.raw/.test(source), false, `${file}: no lee raw`);
  }
});
