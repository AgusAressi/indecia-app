import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole } from './auth/policy.js';
import type { Actor } from './treasury/operation.js';
import { businessDate } from './commerce/calculation.js';
import { cancelWriteOff, registerWriteOff, setWriteOffCost, writeOffReport, type CancelWriteOffInput, type WriteOffCostInput, type WriteOffInput } from './inventory/write-offs.js';
import { MAX_COUNT_LINES, registerCount, stockControl, type CountInput } from './inventory/counts.js';

// F2.6 (RF-VTO-10, RF-VTO-15; `08` §4.2; D-122). Permisos en el servidor, en cada ruta (RNF-04):
// - `stock.writeoff` (V A S): registrar una baja; la vendedora sin costo (lista blanca en write-offs.ts);
// - `stock.adjust` (A S): anular una baja, completar su costo pendiente (D-126), el informe de pérdida (con costos), el control de stock y el ajuste por conteo.
// `runOperation` vuelve a leer el rol de la base dentro de la transacción.

interface Options { db: PrismaClient; currentUser: (request: FastifyRequest) => { id: bigint; role: { code: string } } | undefined }
export function registerStockControl(app: FastifyInstance, { db, currentUser }: Options) {
  const actorOf = (request: FastifyRequest, reply: FastifyReply): Actor | undefined => {
    const user = currentUser(request);
    if (!user || !isRole(user.role.code)) { reply.code(401).send({ message: 'Iniciá sesión para continuar.' }); return undefined; }
    return { id: user.id, role: { code: user.role.code } };
  };
  const key = { type: 'string', minLength: 8, maxLength: 120, pattern: '^[A-Za-z0-9._:-]+$' };
  const id = { type: 'string', pattern: '^[1-9][0-9]{0,19}$' };
  const params = { type: 'object', additionalProperties: false, required: ['id'], properties: { id } };
  // Fastify quita en silencio los campos de más y convierte tipos: acá se rechazan (por ejemplo, un costo mandado por la
  // vendedora da 400, CP-SEG-01) y se exige texto.
  const invalid = (reply: FastifyReply) => reply.code(400).send({ code: 'INVALID_FIELDS', message: 'Datos no válidos.' });
  const isPlain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
  const strict = (fields: string[]) => async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body;
    if (!isPlain(body) || Object.entries(body).some(([k, v]) => !fields.includes(k) || typeof v !== 'string')) return invalid(reply);
  };
  const strictCount = async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body;
    if (!isPlain(body) || Object.keys(body).some(k => !['lines', 'reason', 'idempotencyKey'].includes(k)) || typeof body.reason !== 'string' || typeof body.idempotencyKey !== 'string' || !Array.isArray(body.lines)) return invalid(reply);
    if (body.lines.some(line => !isPlain(line) || Object.entries(line).some(([k, v]) => !['skuId', 'lotId', 'counted', 'reason'].includes(k) || typeof v !== 'string'))) return invalid(reply);
  };

  app.post<{ Body: WriteOffInput }>('/stock/write-offs', { config: { permission: 'stock.writeoff' }, preValidation: strict(['lotId', 'quantity', 'reason', 'note', 'idempotencyKey']), schema: { body: { type: 'object', additionalProperties: false, required: ['lotId', 'quantity', 'reason', 'idempotencyKey'], properties: {
    lotId: id, quantity: { type: 'string', maxLength: 20 }, reason: { type: 'string', enum: ['EXPIRED', 'BROKEN'] }, note: { type: 'string', maxLength: 255 }, idempotencyKey: key } } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorOf(request, reply); if (!actor) return;
    return reply.code(201).send(await registerWriteOff(db, request.body, actor));
  });
  app.post<{ Params: { id: string }; Body: CancelWriteOffInput }>('/stock/write-offs/:id/cancel', { config: { permission: 'stock.adjust' }, preValidation: strict(['reason', 'idempotencyKey']), schema: { params, body: { type: 'object', additionalProperties: false, required: ['reason', 'idempotencyKey'], properties: {
    reason: { type: 'string', maxLength: 255 }, idempotencyKey: key } } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorOf(request, reply); if (!actor) return;
    return cancelWriteOff(db, request.params.id, request.body, actor);
  });
  // D-126: A y S completan el costo de una baja pendiente, con motivo.
  app.post<{ Params: { id: string }; Body: WriteOffCostInput }>('/stock/write-offs/:id/cost', { config: { permission: 'stock.adjust' }, preValidation: strict(['unitCost', 'reason', 'idempotencyKey']), schema: { params, body: { type: 'object', additionalProperties: false, required: ['unitCost', 'reason', 'idempotencyKey'], properties: {
    unitCost: { type: 'string', maxLength: 20 }, reason: { type: 'string', maxLength: 255 }, idempotencyKey: key } } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorOf(request, reply); if (!actor) return;
    return setWriteOffCost(db, request.params.id, request.body, actor);
  });
  app.get<{ Querystring: { month?: string } }>('/stock/write-offs', { config: { permission: 'stock.adjust' }, schema: { querystring: { type: 'object', additionalProperties: false, properties: { month: { type: 'string', pattern: '^\\d{4}-\\d{2}$' } } } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!actorOf(request, reply)) return;
    return writeOffReport(db, request.query.month ?? businessDate().slice(0, 7));
  });
  app.get('/stock/control', { config: { permission: 'stock.adjust' } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (!actorOf(request, reply)) return;
    return stockControl(db);
  });
  app.post<{ Body: CountInput }>('/stock/counts', { bodyLimit: 65_536, config: { permission: 'stock.adjust' }, preValidation: strictCount, schema: { body: { type: 'object', additionalProperties: false, required: ['lines', 'reason', 'idempotencyKey'], properties: {
    reason: { type: 'string', maxLength: 255 }, idempotencyKey: key,
    lines: { type: 'array', minItems: 1, maxItems: MAX_COUNT_LINES, items: { type: 'object', additionalProperties: false, required: ['skuId', 'counted'], properties: { skuId: id, lotId: id, counted: { type: 'string', maxLength: 20 }, reason: { type: 'string', maxLength: 255 } } } } } } } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorOf(request, reply); if (!actor) return;
    return reply.code(201).send(await registerCount(db, request.body, actor));
  });
}
