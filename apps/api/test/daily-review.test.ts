import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { dailyReviewScheduler, expiryTaskTitle, localHour, pickLotsToNotify, runDailyReview, shouldRun, STALE_RUNNING_MS, type LotToReview } from '../src/inventory/daily-review.js';
import { createTask, listTasks, markTaskDone, taskDateLimit } from '../src/tasks.js';
import { createDatabase } from '../src/database.js';
import { buildApp } from '../src/app.js';
import type { AuthStore } from '../src/auth/store.js';

// Córdoba es UTC-3 (sin horario de verano): las 6:00 locales son las 9:00 UTC.
const at = (iso: string) => new Date(iso);

test('D-115: reloj simulado: antes de las 6:00 de Córdoba no corre; después corre si no hay una OK de hoy', () => {
  assert.equal(localHour(at('2026-11-16T08:59:00Z')), 5);
  assert.equal(localHour(at('2026-11-16T09:00:00Z')), 6);
  assert.equal(shouldRun(at('2026-11-16T08:59:00Z'), null), false);
  assert.equal(shouldRun(at('2026-11-16T09:00:00Z'), null), true);
  assert.equal(shouldRun(at('2026-11-16T20:00:00Z'), { result: 'OK', startedAt: at('2026-11-16T09:00:00Z') }), false);
  assert.equal(shouldRun(at('2026-11-16T20:00:00Z'), { result: 'FAILED', startedAt: at('2026-11-16T09:00:00Z') }), true);
  // Pasada la medianoche de Córdoba (03:00 UTC) pero antes de las 6:00 locales, todavía no.
  assert.equal(shouldRun(at('2026-11-17T04:00:00Z'), null), false);
  // "Reintentar" no espera a las 6:00, pero no repite una OK.
  assert.equal(shouldRun(at('2026-11-16T08:00:00Z'), null, true), true);
  assert.equal(shouldRun(at('2026-11-16T10:00:00Z'), { result: 'OK', startedAt: at('2026-11-16T09:00:00Z') }, true), false);
});

test('D-120: la fecha de una tarea manual va de hoy a un año adelante (el 29/2 pasa al 28/2)', () => {
  assert.equal(taskDateLimit('2026-11-16'), '2027-11-16');
  assert.equal(taskDateLimit('2028-02-29'), '2029-02-28');
  assert.equal(taskDateLimit('2026-12-31'), '2027-12-31');
});

test('D-115: una ejecución en RUNNING se respeta 15 minutos; después se considera caída y se puede volver a correr', () => {
  const started = at('2026-11-16T09:00:00Z');
  assert.equal(shouldRun(new Date(started.getTime() + STALE_RUNNING_MS - 1), { result: 'RUNNING', startedAt: started }), false);
  assert.equal(shouldRun(new Date(started.getTime() + STALE_RUNNING_MS), { result: 'RUNNING', startedAt: started }), true);
  assert.equal(shouldRun(new Date(started.getTime() + 60_000), { result: 'RUNNING', startedAt: started }, true), false, 'Reintentar tampoco pisa una que está corriendo');
});

test('D-115: el chequeo usa el reloj inyectado, el primero es inmediato y no se superpone', async () => {
  let now = at('2026-11-16T08:30:00Z');
  const calls: Date[] = [];
  let release: () => void = () => {};
  const run = (async (_db: unknown, when: Date) => { calls.push(when); await new Promise<void>(resolve => { release = resolve; }); return { ran: true, result: 'OK' as const }; }) as never;
  const scheduler = dailyReviewScheduler({} as PrismaClient, () => {}, () => now, 1_000_000, run);
  const first = scheduler.tick();
  const second = await scheduler.tick();
  assert.deepEqual(second, { ran: false }, 'mientras corre uno, el siguiente no arranca');
  release(); await first;
  now = at('2026-11-16T09:15:00Z');
  const third = scheduler.tick(); release(); await third;
  assert.deepEqual(calls.map(c => c.toISOString()), ['2026-11-16T08:30:00.000Z', '2026-11-16T09:15:00.000Z']);
});

test('CA-VTO-06 / D-114: elige los lotes con saldo y fecha, no avisados, en "vence pronto" o vencidos', () => {
  const lot = (id: number, expiresOn: string | null, extra: Partial<LotToReview> = {}): LotToReview => ({ lotId: BigInt(id), expiresOn, nearDays: 7, balancePositive: true, alreadyNotified: false, ...extra });
  const picked = pickLotsToNotify([
    lot(1, '2026-11-18'), lot(2, '2026-11-20'), lot(3, '2026-11-23'), lot(4, '2026-11-16'), // 4 en "vence pronto"
    lot(5, '2026-11-24'), // fuera del umbral
    lot(6, null), // sin fecha (RN-VTO-01)
    lot(7, '2026-11-17', { balancePositive: false }), // agotado
    lot(8, '2026-11-17', { alreadyNotified: true }), // ya avisado
    lot(9, '2026-11-10'), // vencido y nunca avisado (D-114)
    lot(10, '2026-11-17', { nearDays: null }), // "no vence" (D-87): sin umbral, no avisa
    lot(11, '2026-11-01', { nearDays: null }), // D-119: "no vence" con fecha pasada, tampoco
  ], '2026-11-16');
  assert.deepEqual(picked.map(p => [Number(p.lotId), p.dateStatus]), [[1, 'NEAR'], [2, 'NEAR'], [3, 'NEAR'], [4, 'NEAR'], [9, 'EXPIRED']]);
  assert.equal(expiryTaskTitle(1), 'Revisar 1 lote por vencer');
  assert.equal(expiryTaskTitle(4), 'Revisar 4 lotes por vencer');
});

function routes(role: 'ADMIN' | 'SELLER') {
  const token = '9'.repeat(64), tokenHash = createHash('sha256').update(token).digest('hex'), csrf = '8'.repeat(64);
  const user = { id: 1n, login: 'tasks_fixture', active: true, passwordHash: 'unused', mustChangePassword: false, role: { code: role } };
  const auth = { findSession: async (h: string) => h === tokenHash ? { tokenHash, csrfToken: csrf, id: 1n, createdAt: new Date(), lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 60000), revokedAt: null, user } : null } as unknown as AuthStore;
  const calls: string[] = [];
  const db = new Proxy({}, { get: (_t, model) => new Proxy({}, { get: (_m, method) => async () => { calls.push(`${String(model)}.${String(method)}`); return null; } }) }) as unknown as PrismaClient;
  const app = buildApp({ checkDatabase: async () => {}, auth: { store: auth, publicOrigin: 'https://indecia.test', secureCookies: true }, tasksDatabase: db });
  return { app, calls, headers: { origin: 'https://indecia.test', cookie: `indecia_session=${token}`, 'x-csrf-token': csrf } };
}

test('F2.4: la vendedora usa la lista, pero no ve ni reintenta la revisión diaria; el cuerpo se valida estricto', async () => {
  const seller = routes('SELLER');
  try {
    assert.equal((await seller.app.inject({ url: '/tasks' })).statusCode, 401);
    assert.equal((await seller.app.inject({ url: '/tasks/daily-review/status', headers: seller.headers })).statusCode, 403);
    assert.equal((await seller.app.inject({ method: 'POST', url: '/tasks/daily-review/run', headers: seller.headers })).statusCode, 403);
    for (const payload of [{ title: 'Ok', idempotencyKey: 'task-key-0001', extra: '1' }, { title: 5, idempotencyKey: 'task-key-0002' }, { title: 'Sin clave' }])
      assert.equal((await seller.app.inject({ method: 'POST', url: '/tasks', headers: seller.headers, payload })).statusCode, 400, JSON.stringify(payload));
    assert.equal((await seller.app.inject({ method: 'POST', url: '/tasks/1/done', headers: seller.headers, payload: { idempotencyKey: 'task-key-0003', doneById: '2' } })).statusCode, 400);
    assert.equal(seller.calls.length, 0);
  } finally { await seller.app.close(); }
});

// MySQL de prueba (datos ficticios; todo en una transacción que se revierte). TASKS_DB_TEST=1 y una base local *_dev.
test('MySQL: CA-VTO-06, idempotencia, recuperación de un día caído, ejecución caída y CA-TAR-01', { skip: process.env.TASKS_DB_TEST !== '1' }, async () => {
  const url = new URL(process.env.DATABASE_URL ?? '');
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_dev'), 'Solo base local *_dev');
  const db = createDatabase(), marker = `f24-${randomUUID().slice(0, 10)}`, rollback = new Error('ROLLBACK_F24');
  try {
    await assert.rejects(db.$transaction(async tx => {
      // La base de prueba puede tener tareas y lotes de otras corridas: se miden solo los lotes de este test.
      await tx.taskLot.deleteMany({}); await tx.task.deleteMany({}); await tx.scheduledRun.deleteMany({});
      await tx.lot.updateMany({ where: { actionState: 'ACTIVE' }, data: { actionState: 'EXHAUSTED' } });
      const role = (code: string) => tx.role.upsert({ where: { code }, create: { code }, update: {} });
      const admin = await tx.user.create({ data: { login: `${marker}-a`, passwordHash: 'not-an-authentication-credential', roleId: (await role('ADMIN')).id, mustChangePassword: false } });
      const seller = await tx.user.create({ data: { login: `${marker}-v`, passwordHash: 'not-an-authentication-credential', roleId: (await role('SELLER')).id, mustChangePassword: false } });
      const A = { id: admin.id, role: { code: 'ADMIN' as const } }, V = { id: seller.id, role: { code: 'SELLER' as const } };
      const cat = await tx.category.create({ data: { name: `${marker} rubro`, expiryType: 'SHORT', nearExpiryDays: 7 } });
      const sku = await tx.sku.create({ data: { code: marker, unit: 'UNIT', tracksStock: true, sourceStock: '0', product: { create: { name: 'Yogur ficticio', categoryId: cat.id } } } });
      const warehouse = await tx.warehouse.upsert({ where: { name: 'Depósito principal' }, create: { name: 'Depósito principal' }, update: {} });
      const lot = async (expiresOn: string | null, quantity = '3') => {
        const adj = await tx.stockAdjustment.create({ data: { skuId: sku.id, quantity, reason: 'Lote ficticio', authorId: admin.id } });
        const l = await tx.lot.create({ data: { skuId: sku.id, origin: 'RECEIPT', expiresOn: expiresOn ? new Date(`${expiresOn}T00:00:00Z`) : null, receivedOn: new Date('2026-11-01T00:00:00Z') } });
        await tx.stockMovement.create({ data: { skuId: sku.id, warehouseId: warehouse.id, lotId: l.id, adjustmentId: adj.id, quantity, postedAt: new Date(), originKey: `${marker}:lot:${l.id}` } });
        return l;
      };
      const scoped = new Proxy(tx, { get: (target, key) => key === '$transaction' ? (fn: ((client: typeof tx) => unknown) | unknown[]) => Array.isArray(fn) ? Promise.all(fn) : (fn as (client: typeof tx) => unknown)(tx) : (target as never)[key] }) as unknown as PrismaClient;
      // Día 1 (16/11, 10:00 de Córdoba): 4 lotes en "vence pronto", uno lejos y uno sin fecha.
      const day1 = at('2026-11-16T13:00:00Z');
      const near = [await lot('2026-11-18'), await lot('2026-11-20'), await lot('2026-11-22'), await lot('2026-11-23')];
      await lot('2026-12-31'); await lot(null);
      const first = await runDailyReview(scoped, day1);
      assert.equal(first.result, 'OK');
      let tasks = await tx.task.findMany({ include: { taskLot_task: true } });
      assert.equal(tasks.length, 1, 'CA-VTO-06: una sola tarea'); assert.equal(tasks[0]!.taskLot_task.length, 4);
      assert.equal(tasks[0]!.title, 'Revisar 4 lotes por vencer'); assert.equal(tasks[0]!.createdById, null, 'la creó el sistema');
      assert.deepEqual(tasks[0]!.taskLot_task.map(t => String(t.lotId)).sort(), near.map(l => String(l.id)).sort());
      // Repetir el mismo día no duplica (ya hay una OK).
      assert.deepEqual(await runDailyReview(scoped, at('2026-11-16T20:00:00Z')), { ran: false });
      // Día 2 no corrió (PC apagada). Día 3: entra un lote nuevo; los ya avisados no se repiten.
      const later = await lot('2026-11-24'); // con umbral 7, entra en "vence pronto" el 17/11: justo el día que no corrió
      await runDailyReview(scoped, at('2026-11-18T12:00:00Z'));
      tasks = await tx.task.findMany({ orderBy: { id: 'asc' }, include: { taskLot_task: true } });
      assert.equal(tasks.length, 2); assert.deepEqual(tasks[1]!.taskLot_task.map(t => String(t.lotId)), [String(later.id)]);
      assert.equal(tasks[1]!.dedupeKey, 'EXPIRY:2026-11-18');
      // `revisor`: si la tarea del día ya está hecha, los lotes nuevos van a otra tarea del mismo día, no a la hecha.
      await tx.task.update({ where: { id: tasks[1]!.id }, data: { status: 'DONE', doneById: seller.id, doneAt: new Date() } });
      await tx.scheduledRun.update({ where: { job_runDate: { job: 'DAILY_REVIEW', runDate: new Date('2026-11-18T00:00:00Z') } }, data: { result: 'FAILED' } });
      const late = await lot('2026-11-21');
      await runDailyReview(scoped, at('2026-11-18T15:00:00Z'));
      const sameDay = await tx.task.findMany({ where: { taskDate: new Date('2026-11-18T00:00:00Z') }, orderBy: { id: 'asc' }, include: { taskLot_task: true } });
      assert.equal(sameDay.length, 2); assert.equal(sameDay[1]!.dedupeKey, 'EXPIRY:2026-11-18:2');
      assert.deepEqual(sameDay[1]!.taskLot_task.map(t => String(t.lotId)), [String(late.id)]);
      await tx.task.update({ where: { id: tasks[1]!.id }, data: { status: 'PENDING', doneById: null, doneAt: null } }); // vuelve como estaba para lo que sigue
      // Ejecución caída: RUNNING hace 20 minutos → se retoma; RUNNING hace 5 → se respeta.
      await tx.scheduledRun.create({ data: { job: 'DAILY_REVIEW', runDate: new Date('2026-11-19T00:00:00Z'), startedAt: at('2026-11-19T11:40:00Z'), result: 'RUNNING' } });
      assert.equal((await runDailyReview(scoped, at('2026-11-19T11:45:00Z'))).ran, false);
      const resumed = await runDailyReview(scoped, at('2026-11-19T12:00:00Z'));
      assert.equal(resumed.result, 'OK');
      assert.equal((await tx.scheduledRun.findFirstOrThrow({ where: { runDate: new Date('2026-11-19T00:00:00Z') } })).result, 'OK');
      // CA-TAR-01: la vendedora marca hecha la tarea automática y queda que fue ella, y cuándo.
      const done: any = await markTaskDone(scoped, String(tasks[0]!.id), { idempotencyKey: `${marker}-done` }, V);
      assert.deepEqual(await markTaskDone(scoped, String(tasks[0]!.id), { idempotencyKey: `${marker}-done` }, V), JSON.parse(JSON.stringify(done)));
      await assert.rejects(markTaskDone(scoped, String(tasks[0]!.id), { idempotencyKey: `${marker}-done2` }, A), (e: { code?: string }) => e.code === 'TASK_ALREADY_DONE');
      const doneRow = await tx.task.findUniqueOrThrow({ where: { id: tasks[0]!.id } });
      assert.equal(doneRow.status, 'DONE'); assert.equal(doneRow.doneById, seller.id); assert.ok(doneRow.doneAt);
      // Tarea manual de la vendedora (D-114) y la lista con lotes, sin costos.
      await createTask(scoped, { title: 'Limpiar la heladera', idempotencyKey: `${marker}-t1` }, V);
      // `seguridad`: asignar a otra persona es de A y S.
      await assert.rejects(createTask(scoped, { title: 'Asignada', assignedToId: String(admin.id), idempotencyKey: `${marker}-t2` }, V), (e: { code?: string }) => e.code === 'ASSIGN_NOT_ALLOWED');
      await createTask(scoped, { title: 'Asignada a la vendedora', assignedToId: String(seller.id), idempotencyKey: `${marker}-t3` }, A);
      const pending = await listTasks(scoped, { status: 'PENDING', page: 1, pageSize: 20 });
      assert.deepEqual(pending.tasks.map(t => t.kind).sort(), ['AUTOMATIC', 'AUTOMATIC', 'MANUAL', 'MANUAL']);
      assert.equal(pending.tasks.find(t => t.title === 'Asignada a la vendedora')!.assignedTo, `${marker}-v`);
      const auto = pending.tasks.find(t => t.kind === 'AUTOMATIC')!;
      assert.equal(auto.lots[0]!.productName, 'Yogur ficticio'); assert.equal(JSON.stringify(pending).toLowerCase().includes('cost'), false);
      const doneList = await listTasks(scoped, { status: 'DONE', page: 1, pageSize: 20 });
      assert.equal(doneList.tasks[0]!.doneBy, `${marker}-v`);
      assert.equal(await tx.auditEvent.count({ where: { action: 'task.done', entityId: String(tasks[0]!.id) } }), 1);
      throw rollback;
    }, { timeout: 120000 }), error => error === rollback);
  } finally { await db.$disconnect(); }
});
