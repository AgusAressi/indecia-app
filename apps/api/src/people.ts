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
export interface ContactPatch { email?: string | null; phone?: string | null; name?: string; }
export interface PeopleStore {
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
export function prismaPeopleStore(db: PrismaClient): PeopleStore {
  return {
    async list(query, actor) {
      const clauses: Prisma.PersonWhereInput[] = [];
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
        const person = await tx.person.findUnique({ where: { id }, select: selection });
        if (!person || (currentActor.role.code === 'SELLER' && !person.customer_person)) return null;
        const updated = await tx.person.update({ where: { id }, data: changes, select: selection });
        await tx.auditEvent.create({ data: { actorId: actor.id, action: 'person.contacts.updated', entity: 'Person', entityId: String(id), changes: { ...changes } } });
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
    preValidation: async (request, reply) => {
      if (request.body && typeof request.body === 'object' && Object.keys(request.body).some(key => !['email', 'phone', 'name'].includes(key))) return reply.code(400).send({ message: 'Solo se pueden editar datos de contacto.' });
    },
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,19}$' } } },
      body: { type: 'object', additionalProperties: false, minProperties: 1, properties: { email: nullableContact(254), phone: nullableContact(80), name: { type: 'string', minLength: 1, maxLength: 191 } } },
    },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const id = BigInt(request.params.id);
    if (id > 18446744073709551615n) return reply.code(400).send({ message: 'Persona no válida.' });
    const changes: ContactPatch = {};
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
