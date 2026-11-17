import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole } from './auth/policy.js';
import { runOperation, type Actor } from './treasury/operation.js';
import { DomainError } from './treasury/money.js';
import { businessDate } from './commerce/calculation.js';
import { lotDateStatus } from './inventory/expiry.js';
import { nearDaysBySku } from './inventory/stock.js';
import { lastDailyReview, runDailyReview } from './inventory/daily-review.js';

// F2.4 (RF-TAR-01, RF-VTO-06; `08` 4.2 "Tareas: ver y marcar" A S V; D-114). Lista de tareas compartida: los tres roles
// ven, crean tareas manuales y marcan como hechas (queda quién y cuándo, CA-TAR-01). Una tarea hecha no se reabre (D-114).
// Los lotes de una tarea automática se muestran sin costos (N1).

export interface TaskQuery { status: 'PENDING' | 'DONE'; page: number; pageSize: number }
export interface TaskInput { title: string; taskDate?: string; assignedToId?: string; idempotencyKey: string }
type Db = PrismaClient;

function fail(status: number, code: string, message: string): never { throw new DomainError(status, code, message); }
function idOf(value: string): bigint {
  if (!/^[1-9][0-9]{0,19}$/.test(value) || BigInt(value) > 18446744073709551615n) fail(400, 'INVALID_ID', 'Identificador no válido.');
  return BigInt(value);
}
const day = (value: Date | null) => value ? value.toISOString().slice(0, 10) : null;
const personName = (user: { login: string; person: { name: string } | null } | null) => user ? user.person?.name ?? user.login : null;
const userSelect = { select: { login: true, person: { select: { name: true } } } } as const;

export async function listTasks(db: Db, query: TaskQuery) {
  const where = { status: query.status };
  const [rows, total] = await db.$transaction([
    db.task.findMany({ where, orderBy: query.status === 'PENDING' ? [{ taskDate: 'asc' }, { id: 'asc' }] : [{ doneAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize,
      include: { assignedTo: userSelect, doneBy: userSelect, createdBy: userSelect,
        taskLot_task: { orderBy: { id: 'asc' }, take: 200, include: { lot: { select: { id: true, skuId: true, supplierCode: true, internalCode: true, expiresOn: true, actionState: true, sku: { select: { code: true, unit: true, product: { select: { name: true } } } } } } } } } }),
    db.task.count({ where }),
  ]);
  const lotIds = rows.flatMap(row => row.taskLot_task.map(link => link.lot.id));
  const sums = lotIds.length ? await db.stockMovement.groupBy({ by: ['lotId'], where: { lotId: { in: lotIds } }, _sum: { quantity: true } }) : [];
  const balance = new Map(sums.map(row => [String(row.lotId), (row._sum.quantity ?? 0).toString()]));
  const nearDays = await nearDaysBySku(db as never, [...new Set(rows.flatMap(row => row.taskLot_task.map(link => link.lot.skuId)))]);
  const today = businessDate();
  return {
    tasks: rows.map(row => ({
      id: String(row.id), title: row.title, kind: row.kind, origin: row.origin, taskDate: day(row.taskDate), status: row.status,
      assignedTo: personName(row.assignedTo), createdBy: personName(row.createdBy), createdBySystem: row.createdById === null,
      doneBy: personName(row.doneBy), doneAt: row.doneAt?.toISOString() ?? null,
      lots: row.taskLot_task.map(link => { const expiresOn = day(link.lot.expiresOn); return {
        lotId: String(link.lot.id), productName: link.lot.sku.product.name, productCode: link.lot.sku.code, unit: link.lot.sku.unit, lotCode: link.lot.supplierCode ?? link.lot.internalCode,
        expiresOn, noticeStatus: link.dateStatus, dateStatus: lotDateStatus(expiresOn, today, nearDays.get(String(link.lot.skuId)) ?? null),
        balance: balance.get(String(link.lot.id)) ?? '0', state: link.lot.actionState }; }),
    })),
    total, page: query.page, pageSize: query.pageSize,
  };
}

/** D-120: la fecha máxima de una tarea manual: el mismo día, un año después (el 29/2 pasa al 28/2). */
export function taskDateLimit(today: string): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const next = new Date(Date.UTC(y + 1, m - 1, d));
  return next.getUTCMonth() === m - 1 ? next.toISOString().slice(0, 10) : new Date(Date.UTC(y + 1, m - 1, d - 1)).toISOString().slice(0, 10);
}

export async function createTask(db: Db, input: TaskInput, actor: Actor) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (title.length < 3 || title.length > 160) fail(400, 'INVALID_TITLE', 'Escribí la tarea en 3 a 160 caracteres.');
  const today = businessDate();
  const taskDate = input.taskDate ?? today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(taskDate) || new Date(`${taskDate}T00:00:00Z`).toISOString().slice(0, 10) !== taskDate) fail(400, 'INVALID_DATE', 'Ingresá una fecha válida.');
  // D-120: desde hoy hasta un año adelante (fecha del local).
  if (taskDate < today || taskDate > taskDateLimit(today)) fail(400, 'INVALID_DATE', 'La fecha de la tarea va desde hoy hasta un año adelante.');
  const assignedToId = input.assignedToId ? idOf(input.assignedToId) : null;
  // Asignar a otra persona es de A y S (`seguridad`): así la vendedora no puede sondear qué cuentas existen. D-114 no asigna por defecto.
  if (assignedToId !== null && actor.role.code === 'SELLER') fail(403, 'ASSIGN_NOT_ALLOWED', 'Asignar tareas a otra persona lo hace la administración.');
  return runOperation(db, actor, 'task.create', input.idempotencyKey, input, async (tx, ctx) => {
    if (assignedToId !== null && ctx.actor.role.code === 'SELLER') fail(403, 'ASSIGN_NOT_ALLOWED', 'Asignar tareas a otra persona lo hace la administración.');
    if (assignedToId !== null && !await tx.user.findFirst({ where: { id: assignedToId, active: true }, select: { id: true } })) fail(400, 'INVALID_ASSIGNEE', 'Elegí una persona activa.');
    const task = await tx.task.create({ data: { title, kind: 'MANUAL', origin: 'OTHER', taskDate: new Date(`${taskDate}T00:00:00Z`), assignedToId, createdById: ctx.actor.id } });
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'task.created', entity: 'Task', entityId: String(task.id), changes: { taskDate, assigned: assignedToId !== null } } });
    return { task: { id: String(task.id), title: task.title, taskDate, status: task.status } };
  }, 'tasks.use');
}

export async function markTaskDone(db: Db, value: string, input: { idempotencyKey: string }, actor: Actor) {
  const taskId = idOf(value);
  return runOperation(db, actor, 'task.done', input.idempotencyKey, { id: value }, async (tx, ctx) => {
    await tx.$queryRaw`SELECT id FROM Task WHERE id=${taskId} FOR UPDATE`;
    const task = await tx.task.findUnique({ where: { id: taskId } });
    if (!task) fail(404, 'TASK_NOT_FOUND', 'Tarea no encontrada.');
    if (task!.status === 'DONE') fail(409, 'TASK_ALREADY_DONE', 'Esa tarea ya está hecha.');
    const doneAt = new Date();
    await tx.task.update({ where: { id: taskId }, data: { status: 'DONE', doneById: ctx.actor.id, doneAt } });
    await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'task.done', entity: 'Task', entityId: value, changes: { origin: task!.origin, kind: task!.kind } } });
    return { task: { id: value, status: 'DONE', doneAt: doneAt.toISOString() } };
  }, 'tasks.use');
}

interface Options { db: Db; currentUser: (request: FastifyRequest) => { id: bigint; role: { code: string } } | undefined }
export function registerTasks(app: FastifyInstance, { db, currentUser }: Options) {
  const actorOf = (request: FastifyRequest, reply: FastifyReply): Actor | undefined => {
    const user = currentUser(request);
    if (!user || !isRole(user.role.code)) { reply.code(401).send({ message: 'Iniciá sesión para continuar.' }); return undefined; }
    return { id: user.id, role: { code: user.role.code } };
  };
  const key = { type: 'string', minLength: 8, maxLength: 120, pattern: '^[A-Za-z0-9._:-]+$' };
  const params = { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } } };
  // Fastify quita en silencio los campos de más: acá se rechazan y se exige texto (sin coerción).
  const strict = (fields: string[]) => async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.entries(body).some(([k, v]) => !fields.includes(k) || typeof v !== 'string')) return reply.code(400).send({ code: 'INVALID_FIELDS', message: 'Datos no válidos.' });
  };
  app.get<{ Querystring: { status?: 'PENDING' | 'DONE'; page?: number; pageSize?: number } }>('/tasks', { config: { permission: 'tasks.use' }, schema: { querystring: { type: 'object', additionalProperties: false, properties: {
    status: { type: 'string', enum: ['PENDING', 'DONE'] }, page: { type: 'integer', minimum: 1, maximum: 100000 }, pageSize: { type: 'integer', minimum: 1, maximum: 50 } } } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!actorOf(request, reply)) return;
    return listTasks(db, { status: request.query.status ?? 'PENDING', page: request.query.page ?? 1, pageSize: request.query.pageSize ?? 20 });
  });
  app.post<{ Body: TaskInput }>('/tasks', { config: { permission: 'tasks.use' }, preValidation: strict(['title', 'taskDate', 'assignedToId', 'idempotencyKey']), schema: { body: { type: 'object', additionalProperties: false, required: ['title', 'idempotencyKey'], properties: {
    title: { type: 'string', minLength: 1, maxLength: 160 }, taskDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }, assignedToId: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' }, idempotencyKey: key } } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorOf(request, reply); if (!actor) return;
    return reply.code(201).send(await createTask(db, request.body, actor));
  });
  app.post<{ Params: { id: string }; Body: { idempotencyKey: string } }>('/tasks/:id/done', { config: { permission: 'tasks.use' }, preValidation: strict(['idempotencyKey']), schema: { params, body: { type: 'object', additionalProperties: false, required: ['idempotencyKey'], properties: { idempotencyKey: key } } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorOf(request, reply); if (!actor) return;
    return markTaskDone(db, request.params.id, request.body, actor);
  });
  app.get('/tasks/daily-review/status', { config: { permission: 'tasks.review' } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!actorOf(request, reply)) return;
    return { lastRun: await lastDailyReview(db), today: businessDate() };
  });
  // "Reintentar" (A y S): corre la de hoy si no está OK (o si quedó caída, D-115). Es idempotente por ScheduledRun.
  app.post('/tasks/daily-review/run', { config: { permission: 'tasks.review' } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorOf(request, reply); if (!actor) return;
    // D-118: "Reintentar" queda en la auditoría con quien lo tocó (sin datos: solo si corrió y cómo terminó), también si
    // la revisión tira un error inesperado (`revisor`).
    let result: Awaited<ReturnType<typeof runDailyReview>> | null = null;
    try { result = await runDailyReview(db, new Date(), true); }
    finally { await db.auditEvent.create({ data: { actorId: actor.id, action: 'task.review.run', entity: 'ScheduledRun', entityId: businessDate(), changes: { ran: result?.ran ?? false, result: result ? result.result ?? null : 'ERROR' } } }); }
    return { ...result, lastRun: await lastDailyReview(db) };
  });
}
