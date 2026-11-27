import type { Prisma, PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole, type RoleCode } from './auth/policy.js';

export interface PeopleActor { id: bigint; role: { code: RoleCode }; }
export interface PersonRecord {
  id: bigint; name: string; document: string | null; email: string | null;
  phone: string | null; active: boolean;
  customer_person: { id: bigint } | null;
  supplier_person: { id: bigint } | null;
}
export interface PeopleQuery { page: number; pageSize: number; q?: string; kind?: 'customer' | 'supplier'; }
export interface ContactPatch { email?: string | null; phone?: string | null; name?: string; document?: string | null; }
export interface PersonCreate extends ContactPatch { name: string; isCustomer: boolean; isSupplier: boolean; }
export type PersonMutation = { kind: 'updated'; person: PersonRecord } | { kind: 'not-found' | 'forbidden' };
export interface PeopleStore {
  create?(data: PersonCreate, actor: PeopleActor): Promise<PersonMutation>;
  setActive?(id: bigint, active: boolean, reason: string, actor: PeopleActor): Promise<PersonMutation>;
  remove?(id: bigint, reason: string, actor: PeopleActor): Promise<PersonMutation>;
  list(query: PeopleQuery, actor: PeopleActor): Promise<{ people: PersonRecord[]; total: number }>;
  patch(id: bigint, changes: ContactPatch, actor: PeopleActor): Promise<PersonRecord | null>;
}
const selection = {
  id: true, name: true, document: true, email: true, phone: true, active: true,
  customer_person: { select: { id: true } }, supplier_person: { select: { id: true } },
} as const;
export function personDto(person: PersonRecord) {
  return {
    id: String(person.id), name: person.name, document: person.document,
    email: person.email, phone: person.phone, active: person.active,
    isCustomer: person.customer_person !== null, isSupplier: person.supplier_person !== null,
  };
}
/**
 * F3.8 (decisión 4, D-20 de `dudas.md`): la auditoría de contactos guarda solo QUÉ campos cambiaron, nunca los valores (ni antes ni
 * después). Un campo que se manda con el mismo valor no cuenta como cambio.
 */
export function changedContactFields(previous: object, changes: ContactPatch): string[] {
  const before = previous as Record<string, unknown>, after = changes as Record<string, unknown>;
  return Object.keys(after).filter(key => after[key] !== undefined && (after[key] ?? null) !== (before[key] ?? null)).sort();
}
export function prismaPeopleStore(db: PrismaClient): PeopleStore {
  async function manage(id: bigint | null, data: PersonCreate | { active?: boolean; deletedAt?: Date; reason: string }, actor: PeopleActor): Promise<PersonMutation> {
    return db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM User WHERE id = ${actor.id} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: actor.id }, include: { role: true } });
      if (!user?.active || user.mustChangePassword || !['SUPERADMIN', 'ADMIN'].includes(user.role.code)) return { kind: 'forbidden' };
      if (id === null) {
        const input = data as PersonCreate;
        const person = await tx.person.create({ data: { name: input.name, document: input.document ?? null, email: input.email ?? null, phone: input.phone ?? null,
          ...(input.isCustomer ? { customer_person: { create: {} } } : {}), ...(input.isSupplier ? { supplier_person: { create: {} } } : {}) }, select: selection });
        await tx.auditEvent.create({ data: { actorId: actor.id, action: 'person.created', entity: 'Person', entityId: String(person.id), changes: { isCustomer: !!input.isCustomer, isSupplier: !!input.isSupplier } } });
        return { kind: 'updated', person };
      }
      await tx.$queryRaw`SELECT id FROM Person WHERE id = ${id} FOR UPDATE`;
      const previous = await tx.person.findFirst({ where: { id, deletedAt: null }, select: selection });
      if (!previous) return { kind: 'not-found' };
      const change = data as { active?: boolean; deletedAt?: Date; reason: string };
      const person = await tx.person.update({ where: { id }, data: { active: change.deletedAt ? false : change.active, ...(change.deletedAt ? { deletedAt: change.deletedAt } : {}) }, select: selection });
      await tx.auditEvent.create({ data: { actorId: actor.id, action: change.deletedAt ? 'person.deleted' : 'person.status.updated', entity: 'Person', entityId: String(id), changes: { before: { active: previous.active }, after: { active: person.active, deleted: !!change.deletedAt }, reason: change.reason } } });
      return { kind: 'updated', person };
    });
  }
  return {
    create: (data, actor) => manage(null, data, actor),
    setActive: (id, active, reason, actor) => manage(id, { active, reason }, actor),
    remove: (id, reason, actor) => manage(id, { deletedAt: new Date(), reason }, actor),
    async list(query, actor) {
      const clauses: Prisma.PersonWhereInput[] = [{ deletedAt: null }];
      if (actor.role.code === 'SELLER') clauses.push({ active: true });
      if (actor.role.code === 'SELLER' || query.kind === 'customer') clauses.push({ customer_person: { isNot: null } });
      if (query.kind === 'supplier') clauses.push({ supplier_person: { isNot: null } });
      if (query.q) clauses.push({ OR: ['name', 'document', 'email', 'phone'].map(field => ({ [field]: { contains: query.q } })) });
      const where: Prisma.PersonWhereInput = clauses.length ? { AND: clauses } : {};
      const [people, total] = await db.$transaction([
        db.person.findMany({ where, select: selection, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.person.count({ where }),
      ]);
      return { people, total };
    },
    async patch(id, changes, actor) {
      return db.$transaction(async tx => {
        // Serialize against account deactivation/role changes before mutating contact data.
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${actor.id} FOR UPDATE`;
        const currentActor = await tx.user.findUnique({ where: { id: actor.id }, include: { role: true } });
        if (!currentActor?.active || currentActor.mustChangePassword || !isRole(currentActor.role.code)) return null;
        await tx.$queryRaw`SELECT id FROM Person WHERE id = ${id} FOR UPDATE`;
        const person = await tx.person.findFirst({ where: { id, deletedAt: null }, select: selection });
        if (!person || (currentActor.role.code === 'SELLER' && (!person.customer_person || !person.active || changes.document !== undefined))) return null;
        const updated = await tx.person.update({ where: { id }, data: changes, select: selection });
        await tx.auditEvent.create({ data: { actorId: actor.id, action: 'person.contacts.updated', entity: 'Person', entityId: String(id), changes: { fields: changedContactFields(person, changes), isCustomer: updated.customer_person !== null, isSupplier: updated.supplier_person !== null } } });
        return updated;
      });
    },
  };
}
interface PeopleOptions {
  store: PeopleStore;
  currentUser: (request: FastifyRequest) => { id: bigint; role: { code: string } } | undefined;
}
const nullableContact = (maxLength: number) => ({ anyOf: [{ type: 'string', maxLength }, { type: 'null' }] });
function actorFor(request: FastifyRequest, reply: FastifyReply, currentUser: PeopleOptions['currentUser']): PeopleActor | undefined {
  const actor = currentUser(request);
  if (!actor || !isRole(actor.role.code)) { reply.code(401).send({ message: 'Iniciá sesión para continuar.' }); return undefined; }
  return { id: actor.id, role: { code: actor.role.code } };
}
export function registerPeople(app: FastifyInstance, { store, currentUser }: PeopleOptions) {
  function strictFields(allowed: string[], booleanFields: string[] = []) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) return;
      const body = request.body as Record<string, unknown>;
      if (Object.entries(body).some(([key, value]) => !allowed.includes(key) || (booleanFields.includes(key) ? typeof value !== 'boolean' : value !== null && typeof value !== 'string'))) return reply.code(400).send({ message: 'Revisá los campos ingresados.' });
      if (typeof body.reason === 'string' && body.reason.trim().length < 3) return reply.code(400).send({ message: 'Ingresá un motivo de al menos tres caracteres.' });
    };
  }
  const params = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } } };
  const reason = { type: 'string', minLength: 3, maxLength: 255 };
  function result(reply: FastifyReply, value: PersonMutation | undefined) {
    if (!value || value.kind === 'not-found') return reply.code(404).send({ message: 'Persona no encontrada.' });
    if (value.kind === 'forbidden') return reply.code(403).send({ message: 'No tenés permiso para gestionar personas.' });
    if ('person' in value) return { person: personDto(value.person) };
  }
  app.post<{ Body: PersonCreate }>('/people', {
    config: { permission: 'customers.write' },
    preValidation: strictFields(['name', 'document', 'email', 'phone', 'isCustomer', 'isSupplier'], ['isCustomer', 'isSupplier']),
    schema: { body: { type: 'object', required: ['name', 'isCustomer', 'isSupplier'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 191 }, document: nullableContact(40), email: nullableContact(254), phone: nullableContact(80), isCustomer: { type: 'boolean' }, isSupplier: { type: 'boolean' } } } },
  }, async (request, reply) => {
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    if (actor.role.code === 'SELLER') return reply.code(403).send({ message: 'No tenés permiso para crear personas.' });
    const input = request.body;
    input.name = input.name.trim(); input.email = input.email?.trim() || null; input.phone = input.phone?.trim() || null; input.document = input.document?.trim() || null;
    if (!input.name || (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email))) return reply.code(400).send({ message: 'Revisá nombre y email.' });
    const value = await store.create?.(input, actor);
    if (value?.kind === 'updated') reply.code(201);
    return result(reply, value);
  });
  app.patch<{ Params: { id: string }; Body: { active: boolean; reason: string } }>('/people/:id/status', {
    config: { permission: 'customers.write' },
    preValidation: strictFields(['active', 'reason'], ['active']),
    schema: { params, body: { type: 'object', additionalProperties: false, required: ['active', 'reason'], properties: { active: { type: 'boolean' }, reason } } },
  }, async (request, reply) => {
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    if (actor.role.code === 'SELLER') return reply.code(403).send({ message: 'No tenés permiso para gestionar personas.' });
    const id = BigInt(request.params.id); if (id > 18446744073709551615n) return reply.code(400).send({ message: 'Persona no válida.' });
    return result(reply, await store.setActive?.(id, request.body.active, request.body.reason.trim(), actor));
  });
  app.delete<{ Params: { id: string }; Body: { reason: string } }>('/people/:id', {
    config: { permission: 'customers.write' },
    preValidation: strictFields(['reason']),
    schema: { params, body: { type: 'object', additionalProperties: false, required: ['reason'], properties: { reason } } },
  }, async (request, reply) => {
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    if (actor.role.code === 'SELLER') return reply.code(403).send({ message: 'No tenés permiso para borrar personas.' });
    const id = BigInt(request.params.id); if (id > 18446744073709551615n) return reply.code(400).send({ message: 'Persona no válida.' });
    const value = await store.remove?.(id, request.body.reason.trim(), actor);
    if (value?.kind === 'updated') return reply.code(204).send();
    return result(reply, value);
  });
  app.get<{ Querystring: { page?: number; pageSize?: number; q?: string; kind?: 'customer' | 'supplier' } }>('/people', {
    config: { permission: 'customers.write' },
    schema: { querystring: { type: 'object', additionalProperties: false, properties: {
      page: { type: 'integer', minimum: 1, maximum: 1000000 }, pageSize: { type: 'integer', minimum: 1, maximum: 100 },
      q: { type: 'string', maxLength: 100 }, kind: { type: 'string', enum: ['customer', 'supplier'] },
    } } },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const query: PeopleQuery = { page: request.query.page ?? 1, pageSize: request.query.pageSize ?? 25,
      ...(request.query.q?.trim() ? { q: request.query.q.trim() } : {}), ...(request.query.kind ? { kind: request.query.kind } : {}) };
    const result = await store.list(query, actor);
    return { people: result.people.map(personDto), total: result.total, page: query.page, pageSize: query.pageSize };
  });
  app.patch<{ Params: { id: string }; Body: ContactPatch }>('/people/:id', {
    config: { permission: 'customers.write' },
    // Reject unknown fields before AJV's default removeAdditional processing. Credit/roles are not contact edits.
    preValidation: strictFields(['email', 'phone', 'name', 'document']),
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } } },
      body: { type: 'object', additionalProperties: false, minProperties: 1, properties: { email: nullableContact(254), phone: nullableContact(80), name: { type: 'string', minLength: 1, maxLength: 191 }, document: nullableContact(40) } },
    },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const id = BigInt(request.params.id);
    if (id > 18446744073709551615n) return reply.code(400).send({ message: 'Persona no válida.' });
    if (request.body.document !== undefined && actor.role.code === 'SELLER') return reply.code(403).send({ message: 'No tenés permiso para editar documentos.' });
    const changes: ContactPatch = {};
    if (request.body.document !== undefined) changes.document = request.body.document?.trim() || null;
    if (request.body.email !== undefined) {
      const email = request.body.email?.trim() || null;
      if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) return reply.code(400).send({ message: 'Ingresá un email válido.' });
      changes.email = email;
    }
    if (request.body.phone !== undefined) changes.phone = request.body.phone?.trim() || null;
    if (request.body.name !== undefined) {
      const name = request.body.name.trim();
      if (!name) return reply.code(400).send({ message: 'El nombre no puede quedar vacío.' });
      changes.name = name;
    }
    const person = await store.patch(id, changes, actor);
    if (!person) return reply.code(404).send({ message: 'Persona no encontrada.' });
    return { person: personDto(person) };
  });
}
