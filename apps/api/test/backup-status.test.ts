import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { BACKUP_READ_LIMIT, BACKUP_STALE_MS, BACKUP_STUCK_MS, backupProblem, readBackupStatus, backupStatus, parseBackupRun, type BackupRun, type RawScheduledRun } from '../src/backup-status.js';
import { buildApp } from '../src/app.js';
import type { AuthStore } from '../src/auth/store.js';

// D-146 (`06` 4.9): reglas de `problem` del respaldo cifrado, en orden, con reloj fijo.
const NOW = new Date('2026-12-02T12:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const H = 60 * 60_000;
// D-147: un respaldo bueno (OK en Drive) de hace 20 h, para probar las reglas leves sin disparar STALE.
const good20 = (): BackupRun => run({ runDate: '2026-12-01', startedAt: ago(20 * H + 60_000), finishedAt: ago(20 * H) });
const run = (extra: Partial<BackupRun> = {}): BackupRun => ({ runDate: '2026-12-02', startedAt: ago(3 * H), finishedAt: ago(3 * H - 60_000), result: 'OK', sizeBytes: 1000, uploaded: true, localCopy: true, errorCode: null, ...extra });

test('D-146: NEVER sin filas; null con un OK reciente, subido y de tamaño normal', () => {
  assert.equal(backupProblem([], NOW), 'NEVER');
  assert.equal(backupProblem([run()], NOW), null);
  assert.equal(backupProblem([run(), run({ sizeBytes: 1000 })], NOW), null);
});

test('D-146: STUCK solo si el último RUNNING empezó hace más de 2 h (borde exacto: no)', () => {
  const ok = run({ finishedAt: ago(5 * H) });
  assert.equal(backupProblem([run({ result: 'RUNNING', startedAt: ago(BACKUP_STUCK_MS + 1), finishedAt: null }), ok], NOW), 'STUCK');
  assert.equal(backupProblem([run({ result: 'RUNNING', startedAt: ago(BACKUP_STUCK_MS), finishedAt: null }), ok], NOW), null);
  // STUCK gana a FAILED del anterior y a NEVER no llega (hay fila).
  assert.equal(backupProblem([run({ result: 'RUNNING', startedAt: ago(3 * H), finishedAt: null }), run({ result: 'FAILED' })], NOW), 'STUCK');
});

test('D-146: un RUNNING de menos de 2 h se ignora y se miran las reglas con el último terminado', () => {
  const running = run({ result: 'RUNNING', startedAt: ago(10 * 60_000), finishedAt: null, sizeBytes: null, uploaded: null });
  assert.equal(backupProblem([running, run({ result: 'FAILED', errorCode: 'DUMP_FAILED' })], NOW), 'FAILED');
  assert.equal(backupProblem([running, run({ finishedAt: ago(20 * H) })], NOW), null);
  assert.equal(backupProblem([running, run({ uploaded: false }), good20()], NOW), 'NOT_UPLOADED');
  // El primero en curso y nunca hubo uno terminado: no hay OK en 26 h.
  assert.equal(backupProblem([running], NOW), 'STALE');
});

test('D-146: FAILED si el último terminó mal, aunque haya un OK reciente; gana a STALE, SMALL y NOT_UPLOADED', () => {
  assert.equal(backupProblem([run({ result: 'FAILED', finishedAt: ago(H) }), run({ finishedAt: ago(2 * H) })], NOW), 'FAILED');
  assert.equal(backupProblem([run({ result: 'FAILED' }), run({ finishedAt: ago(40 * H), sizeBytes: 1, uploaded: false }), run({ sizeBytes: 1000 })], NOW), 'FAILED');
});

test('D-146: STALE si ningún OK terminó en las últimas 26 h (borde exacto: todavía no); gana a SMALL y NOT_UPLOADED', () => {
  assert.equal(backupProblem([run({ finishedAt: ago(BACKUP_STALE_MS) })], NOW), null);
  assert.equal(backupProblem([run({ finishedAt: ago(BACKUP_STALE_MS + 1) })], NOW), 'STALE');
  assert.equal(backupProblem([run({ finishedAt: ago(BACKUP_STALE_MS + 1), sizeBytes: 1, uploaded: false }), run({ finishedAt: ago(50 * H), sizeBytes: 1000 })], NOW), 'STALE');
  // Un OK sin finishedAt no cuenta como reciente.
  assert.equal(backupProblem([run({ finishedAt: null })], NOW), 'STALE');
});

test('D-147: para STALE solo cuenta como bueno un OK que llegó a Drive (uploaded === true)', () => {
  // Hace 2 días hubo uno bueno; desde entonces, solo OK con la copia local (uploaded false o desconocido).
  const old = run({ runDate: '2026-11-30', finishedAt: ago(50 * H) });
  assert.equal(backupProblem([run({ uploaded: false }), old], NOW), 'STALE');
  assert.equal(backupProblem([run({ uploaded: null }), old], NOW), 'STALE');
  // Con uno bueno dentro de las 26 h, el OK de hoy sin Drive da el aviso leve, no el rojo.
  assert.equal(backupProblem([run({ uploaded: false }), run({ finishedAt: ago(20 * H) })], NOW), 'NOT_UPLOADED');
  const status = backupStatus([run({ uploaded: false }), old], NOW);
  assert.deepEqual(status.lastGood, { finishedAt: ago(50 * H).toISOString() });
  assert.equal(status.lastOk?.finishedAt, ago(3 * H - 60_000).toISOString());
});

test('D-146: SMALL si el último OK pesa menos de la mitad que el OK anterior (la mitad justa: no); gana a NOT_UPLOADED', () => {
  assert.equal(backupProblem([run({ sizeBytes: 499 }), run({ sizeBytes: 1000 })], NOW), 'SMALL');
  assert.equal(backupProblem([run({ sizeBytes: 500 }), run({ sizeBytes: 1000 })], NOW), null);
  assert.equal(backupProblem([run({ sizeBytes: 499, uploaded: false }), run({ sizeBytes: 1000 })], NOW), 'SMALL');
  // Se compara con el OK anterior, salteando los fallidos del medio; sin OK anterior no hay comparación.
  assert.equal(backupProblem([run({ sizeBytes: 100 }), run({ result: 'FAILED', sizeBytes: 1 }), run({ sizeBytes: 1000 })], NOW), 'SMALL');
  assert.equal(backupProblem([run({ sizeBytes: 1 })], NOW), null);
  // Sin tamaño (detail malformado) no se puede comparar: no se acusa SMALL.
  assert.equal(backupProblem([run({ sizeBytes: null }), run({ sizeBytes: 1000 })], NOW), null);
});

test('D-146: NOT_UPLOADED solo con uploaded === false en el último OK', () => {
  assert.equal(backupProblem([run({ uploaded: false }), good20()], NOW), 'NOT_UPLOADED');
  assert.equal(backupProblem([run({ uploaded: null }), good20()], NOW), null);
  assert.equal(backupProblem([run(), run({ uploaded: false })], NOW), null);
});

test('D-147: PARTIAL_OK si el último OK llegó entero a Drive pero falló la copia local o el borrado de las viejas', () => {
  assert.equal(backupProblem([run({ errorCode: 'LOCAL_COPY_FAILED' })], NOW), 'PARTIAL_OK');
  assert.equal(backupProblem([run({ errorCode: 'RETENTION_FAILED', localCopy: null })], NOW), 'PARTIAL_OK');
  // Si no llegó entero a Drive, manda NOT_UPLOADED; sin el dato de la subida, no se inventa un aviso.
  assert.equal(backupProblem([run({ uploaded: false, errorCode: 'LOCAL_COPY_FAILED' }), good20()], NOW), 'NOT_UPLOADED');
  assert.equal(backupProblem([run({ uploaded: null, errorCode: 'RETENTION_FAILED' }), good20()], NOW), null);
  // Solo mira el último OK, y los graves le ganan.
  assert.equal(backupProblem([run(), run({ errorCode: 'LOCAL_COPY_FAILED' })], NOW), null);
  assert.equal(backupProblem([run({ errorCode: 'LOCAL_COPY_FAILED', sizeBytes: 100 }), run({ sizeBytes: 1000 })], NOW), 'SMALL');
  assert.equal(backupProblem([run({ result: 'FAILED', errorCode: 'DUMP_FAILED' }), run({ errorCode: 'LOCAL_COPY_FAILED' })], NOW), 'FAILED');
});

test('D-146: un detail malformado no rompe la respuesta: cada campo con tipo inesperado queda en null', () => {
  const base = { runDate: new Date('2026-12-02T00:00:00Z'), startedAt: ago(3 * H), finishedAt: ago(2 * H), result: 'OK' };
  for (const detail of [null, 'texto', 42, [1, 2], {}]) {
    const parsed = parseBackupRun({ ...base, detail } as RawScheduledRun);
    assert.deepEqual([parsed.sizeBytes, parsed.uploaded, parsed.localCopy, parsed.errorCode], [null, null, null, null], JSON.stringify(detail));
  }
  const bad = parseBackupRun({ ...base, detail: { sizeBytes: '1000', uploaded: 'true', localCopy: 1, errorCode: 'C:\\respaldos\\secreto', counts: { sales: 3 }, sha256Prefix: 'abcdef0123456789' } });
  assert.deepEqual([bad.sizeBytes, bad.uploaded, bad.localCopy, bad.errorCode], [null, null, null, null]);
  for (const sizeBytes of [-1, 1.5, Number.NaN, Infinity]) assert.equal(parseBackupRun({ ...base, detail: { sizeBytes } }).sizeBytes, null, String(sizeBytes));
  assert.equal(parseBackupRun({ ...base, result: 'RARO', detail: {} }).result, 'FAILED', 'un result desconocido no se toma como OK');
  const good = parseBackupRun({ ...base, detail: { sizeBytes: 1234, uploaded: false, localCopy: null, errorCode: 'UPLOAD_FAILED' } });
  assert.deepEqual([good.runDate, good.sizeBytes, good.uploaded, good.localCopy, good.errorCode], ['2026-12-02', 1234, false, null, 'UPLOAD_FAILED']);
  // La respuesta no incluye counts ni sha256Prefix.
  const status = backupStatus([bad], NOW);
  assert.deepEqual(Object.keys(status.lastRun!).sort(), ['errorCode', 'finishedAt', 'localCopy', 'result', 'runDate', 'sizeBytes', 'startedAt', 'uploaded']);
  assert.deepEqual(status.lastOk, { finishedAt: ago(2 * H).toISOString(), sizeBytes: null });
  assert.doesNotMatch(JSON.stringify(status), /sha256|counts|secreto/);
});

test('D-146: con más fallas seguidas que la ventana de lectura, el último OK se busca aparte y el aviso dice su fecha', async () => {
  const failed: RawScheduledRun[] = Array.from({ length: BACKUP_READ_LIMIT }, (_, i) => ({ runDate: new Date(Date.UTC(2026, 11, 2 - i)), startedAt: ago((i + 1) * 24 * H), finishedAt: ago((i + 1) * 24 * H - 60_000), result: 'FAILED', detail: { errorCode: 'DUMP_FAILED' } }));
  const ok: RawScheduledRun = { runDate: new Date('2026-11-20T00:00:00Z'), startedAt: ago(13 * 24 * H), finishedAt: ago(13 * 24 * H - 60_000), result: 'OK', detail: { sizeBytes: 500, uploaded: true, localCopy: null, errorCode: null } };
  const calls: { method: string; args: unknown }[] = [];
  const db = { scheduledRun: {
    findMany: async (args: unknown) => { calls.push({ method: 'findMany', args }); return failed; },
    findFirst: async (args: unknown) => { calls.push({ method: 'findFirst', args }); return ok; },
  } } as unknown as PrismaClient;
  const status = await readBackupStatus(db, NOW);
  assert.equal(status.problem, 'FAILED');
  assert.deepEqual(status.lastOk, { finishedAt: ok.finishedAt!.toISOString(), sizeBytes: 500 });
  assert.deepEqual(status.lastGood, { finishedAt: ok.finishedAt!.toISOString() });
  // D-147: busca el último bueno (OK que llegó a Drive), no cualquier OK.
  assert.deepEqual((calls[1]!.args as { where: unknown }).where, { job: 'BACKUP', result: 'OK', detail: { path: '$.uploaded', equals: true } });
  // Con un OK dentro de la ventana no hace la segunda lectura.
  calls.length = 0;
  await readBackupStatus({ scheduledRun: { findMany: async () => [ok], findFirst: async () => { throw new Error('no debería'); } } } as unknown as PrismaClient, NOW);
});

test('D-146: backupStatus sin filas', () => {
  assert.deepEqual(backupStatus([], NOW), { lastRun: null, lastOk: null, lastGood: null, problem: 'NEVER' });
});

function routes(role: 'ADMIN' | 'SUPERADMIN' | 'SELLER', rows: RawScheduledRun[]) {
  const token = '9'.repeat(64), tokenHash = createHash('sha256').update(token).digest('hex'), csrf = '8'.repeat(64);
  const user = { id: 1n, login: 'backup_fixture', active: true, passwordHash: 'unused', mustChangePassword: false, role: { code: role } };
  const auth = { findSession: async (h: string) => h === tokenHash ? { tokenHash, csrfToken: csrf, id: 1n, createdAt: new Date(), lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 60000), revokedAt: null, user } : null } as unknown as AuthStore;
  const calls: { call: string; args: unknown }[] = [];
  const db = new Proxy({}, { get: (_t, model) => new Proxy({}, { get: (_m, method) => async (args: unknown) => {
    calls.push({ call: `${String(model)}.${String(method)}`, args });
    return model === 'scheduledRun' && method === 'findMany' ? rows : null;
  } }) }) as unknown as PrismaClient;
  const app = buildApp({ checkDatabase: async () => {}, auth: { store: auth, publicOrigin: 'https://indecia.test', secureCookies: true }, tasksDatabase: db });
  return { app, calls, headers: { origin: 'https://indecia.test', cookie: `indecia_session=${token}`, 'x-csrf-token': csrf } };
}

test('D-146: GET /system/backup/status: 200 para A y S con lectura acotada; 403 para la vendedora y 401 sin sesión', async () => {
  const now = Date.now();
  const rows: RawScheduledRun[] = [
    { runDate: new Date('2026-12-02T00:00:00Z'), startedAt: new Date(now - 2 * H), finishedAt: new Date(now - H), result: 'OK', detail: { sizeBytes: 2048, durationMs: 900, sha256Prefix: '0123456789abcdef', uploaded: false, localCopy: true, errorCode: 'UPLOAD_FAILED', counts: { sales: 10 } } },
    // El de ayer sí llegó a Drive: es el "respaldo bueno" (D-147) y evita el STALE.
    { runDate: new Date('2026-12-01T00:00:00Z'), startedAt: new Date(now - 21 * H), finishedAt: new Date(now - 20 * H), result: 'OK', detail: { sizeBytes: 2000, uploaded: true, localCopy: true, errorCode: null } },
  ];
  for (const role of ['ADMIN', 'SUPERADMIN'] as const) {
    const ctx = routes(role, rows);
    try {
      const response = await ctx.app.inject({ url: '/system/backup/status', headers: ctx.headers });
      assert.equal(response.statusCode, 200, role);
      assert.equal(response.headers['cache-control'], 'no-store');
      assert.deepEqual(response.json(), {
        lastRun: { runDate: '2026-12-02', startedAt: new Date(now - 2 * H).toISOString(), finishedAt: new Date(now - H).toISOString(), result: 'OK', sizeBytes: 2048, uploaded: false, localCopy: true, errorCode: 'UPLOAD_FAILED' },
        lastOk: { finishedAt: new Date(now - H).toISOString(), sizeBytes: 2048 },
        lastGood: { finishedAt: new Date(now - 20 * H).toISOString() },
        problem: 'NOT_UPLOADED',
      });
      assert.deepEqual(ctx.calls.map(c => c.call), ['scheduledRun.findMany']);
      const args = ctx.calls[0]!.args as { where: unknown; orderBy: unknown; take: number };
      assert.deepEqual(args.where, { job: 'BACKUP' });
      assert.deepEqual(args.orderBy, { runDate: 'desc' });
      assert.ok(args.take > 0 && args.take <= 20);
    } finally { await ctx.app.close(); }
  }
  const seller = routes('SELLER', rows);
  try {
    assert.equal((await seller.app.inject({ url: '/system/backup/status' })).statusCode, 401);
    const denied = await seller.app.inject({ url: '/system/backup/status', headers: seller.headers });
    assert.equal(denied.statusCode, 403);
    assert.doesNotMatch(denied.body, /sizeBytes|BACKUP/);
    assert.equal(seller.calls.length, 0, 'a la vendedora ni se le lee la base');
  } finally { await seller.app.close(); }
});
