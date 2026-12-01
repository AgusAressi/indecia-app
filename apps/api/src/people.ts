import { Prisma, type PrismaClient } from '@prisma/client';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole, permissionsByRole, type RoleCode } from './auth/policy.js';
import { normalizeDocumentKey } from './imports/document-key.js';
import { documentHint, maskEmail, phoneHint } from './contact-hints.js';
import { anonymizeCustomer, type AnonymizeRejection } from './customers/anonymize.js';

export interface PeopleActor { id: bigint; role: { code: RoleCode }; }
/** F3.1: los campos de cuenta corriente y consentimiento son opcionales en el tipo para que los stores de prueba no los repitan. */
export interface CustomerRecord {
  id: bigint; creditEnabled?: boolean; creditSuspended?: boolean; debtLimit?: Prisma.Decimal | null;
  messagingConsent?: boolean; messagingConsentAt?: Date | null;
}
export interface PersonRecord {
  id: bigint; name: string; document: string | null; documentKey?: string | null; email: string | null;
  phone: string | null; active: boolean;
  /** F3.1 PR B (`06` 4.8): opcional en el tipo para que los stores de prueba no lo repitan. */
  anonymizedAt?: Date | null;
  customer_person: CustomerRecord | null;
  supplier_person: { id: bigint } | null;
}
export interface PeopleQuery { page: number; pageSize: number; q?: string; kind?: 'customer' | 'supplier'; }
export interface ContactPatch { email?: string | null; phone?: string | null; name?: string; document?: string | null; }
export interface PersonCreate extends ContactPatch { name: string; isCustomer: boolean; isSupplier: boolean; messagingConsent?: boolean; }
/** F3.1 (RF-CLI-08/09/11): `debtLimit` llega validado como string decimal (≥ 0, hasta 2 decimales) o null. */
export interface CustomerAccountPatch { creditEnabled?: boolean; creditSuspended?: boolean; debtLimit?: string | null; }
export type PersonMutation = { kind: 'updated'; person: PersonRecord } | { kind: 'not-found' | 'forbidden' };
/** F3.1 PR B (`06` 4.8): resultado de `POST /people/{id}/anonymize`. */
export type AnonymizeMutation =
  | { kind: 'not-found' | 'forbidden' }
  | { kind: 'rejected'; code: AnonymizeRejection }
  | { kind: 'anonymized'; alreadyAnonymized: boolean; person: PersonRecord };
export interface PeopleStore {
  create?(data: PersonCreate, actor: PeopleActor): Promise<PersonMutation>;
  setActive?(id: bigint, active: boolean, reason: string, actor: PeopleActor): Promise<PersonMutation>;
  remove?(id: bigint, reason: string, actor: PeopleActor): Promise<PersonMutation>;
  list(query: PeopleQuery, actor: PeopleActor): Promise<{ people: PersonRecord[]; total: number }>;
  patch(id: bigint, changes: ContactPatch, actor: PeopleActor): Promise<PersonRecord | null>;
  updateCustomerAccount?(id: bigint, changes: CustomerAccountPatch, reason: string, actor: PeopleActor): Promise<PersonMutation>;
  setConsent?(id: bigint, granted: boolean, actor: PeopleActor): Promise<PersonMutation>;
  anonymize?(id: bigint, reason: string, actor: PeopleActor): Promise<AnonymizeMutation>;
}
/**
 * F3.1 (RN-CLI-04): otro `Person` ya tiene ese documento normalizado. El 409 no dice de quién es: sería una forma de
 * averiguar a quién pertenece un DNI.
 */
export class DocumentTakenError extends Error { constructor() { super('DOCUMENT_TAKEN'); } }
/**
 * F3.1 PR B (`06` 4.8): la persona está anonimizada y es irreversible: no se edita, no se reactiva y no cambia su
 * consentimiento ni su cuenta corriente. Lo tira el store con la persona bloqueada; la ruta responde 409.
 */
export class PersonAnonymizedError extends Error { constructor() { super('PERSON_ANONYMIZED'); } }
/**
 * P2002 sobre `Person.documentKey`. Según el motor y el adaptador, `meta.target` llega como el nombre del índice
 * (`Person_documentKey_key`) o como la lista de campos (`['documentKey']`); el adaptador de MariaDB también puede
 * dejarlo dentro de `driverAdapterError`. Se busca en todo `meta` para cubrir las formas.
 */
export function isDocumentKeyConflict(error: unknown): boolean {
  const failure = error as { code?: string; meta?: unknown };
  if (failure?.code !== 'P2002') return false;
  return JSON.stringify(failure.meta ?? {}).includes('documentKey');
}
async function translateDocumentConflict<T>(work: Promise<T>): Promise<T> {
  try { return await work; } catch (error) { if (isDocumentKeyConflict(error)) throw new DocumentTakenError(); throw error; }
}
const selection = {
  id: true, name: true, document: true, documentKey: true, email: true, phone: true, active: true, anonymizedAt: true,
  customer_person: { select: { id: true, creditEnabled: true, creditSuspended: true, debtLimit: true, messagingConsent: true, messagingConsentAt: true } },
  supplier_person: { select: { id: true } },
} as const;
/**
 * F3.1 (D-19 (dudas), RN-COM-04): lista blanca por rol. La vendedora recibe documento, correo y teléfono en null y solo
 * las pistas enmascaradas, más si tiene cuenta corriente y el consentimiento; nunca el límite, la deuda ni la fecha del
 * consentimiento. La suspensión tampoco viaja acá: la recibe en `/commerce/customers`, porque Vender la necesita para
 * no ofrecer la cuenta corriente (no es un importe). Administración recibe todo, sin pistas.
 */
export function personDto(person: PersonRecord, role: RoleCode) {
  const customer = person.customer_person;
  const common = {
    id: String(person.id), name: person.name, active: person.active, anonymized: !!person.anonymizedAt,
    isCustomer: customer !== null, isSupplier: person.supplier_person !== null,
    creditEnabled: customer?.creditEnabled ?? false, messagingConsent: customer?.messagingConsent ?? false,
  };
  if (role === 'SELLER') {
    return {
      ...common, document: null, email: null, phone: null,
      documentHint: documentHint(person.documentKey !== undefined ? person.documentKey : normalizeDocumentKey(person.document)),
      emailHint: maskEmail(person.email), phoneHint: phoneHint(person.phone),
    };
  }
  return {
    ...common, document: person.document, email: person.email, phone: person.phone,
    creditSuspended: customer?.creditSuspended ?? false,
    debtLimit: customer?.debtLimit ? customer.debtLimit.toFixed(2) : null,
    messagingConsentAt: customer?.messagingConsentAt?.toISOString() ?? null,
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
type Tx = Prisma.TransactionClient;
/** Mismo orden de bloqueos que el resto: primero el `User` del actor, con su rol y estado leídos de la base. */
async function lockActor(tx: Tx, actor: PeopleActor, permission: string): Promise<RoleCode | null> {
  await tx.$queryRaw`SELECT id FROM User WHERE id = ${actor.id} FOR UPDATE`;
  const user = await tx.user.findUnique({ where: { id: actor.id }, include: { role: true } });
  if (!user?.active || user.mustChangePassword || !isRole(user.role.code) || !permissionsByRole[user.role.code].includes(permission)) return null;
  return user.role.code;
}
const accountView = (customer: { creditEnabled: boolean; creditSuspended: boolean; debtLimit: Prisma.Decimal | null }) =>
  ({ creditEnabled: customer.creditEnabled, creditSuspended: customer.creditSuspended, debtLimit: customer.debtLimit?.toFixed(2) ?? null });
export function prismaPeopleStore(db: PrismaClient): PeopleStore {
  async function manage(id: bigint | null, data: PersonCreate | { active?: boolean; deletedAt?: Date; reason: string }, actor: PeopleActor): Promise<PersonMutation> {
    return translateDocumentConflict(db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM User WHERE id = ${actor.id} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: actor.id }, include: { role: true } });
      if (!user?.active || user.mustChangePassword || !['SUPERADMIN', 'ADMIN', 'SELLER'].includes(user.role.code)) return { kind: 'forbidden' };
      if (id === null) {
        const input = data as PersonCreate;
        // F3.1 (`08` 4.2, decisión 2): la vendedora da de alta solo la ficha básica de un cliente, sin proveedor. La cuenta
        // corriente nunca se habilita en el alta (queda en false para todos); se habilita con `customer-account`.
        if (user.role.code === 'SELLER' && (!input.isCustomer || input.isSupplier)) return { kind: 'forbidden' };
        const consent = input.isCustomer && input.messagingConsent === true;
        const person = await tx.person.create({ data: { name: input.name, document: input.document ?? null, documentKey: normalizeDocumentKey(input.document), email: input.email ?? null, phone: input.phone ?? null,
          ...(input.isCustomer ? { customer_person: { create: consent ? { messagingConsent: true, messagingConsentAt: new Date() } : {} } } : {}), ...(input.isSupplier ? { supplier_person: { create: {} } } : {}) }, select: selection });
        await tx.auditEvent.create({ data: { actorId: actor.id, action: 'person.created', entity: 'Person', entityId: String(person.id), changes: { isCustomer: !!input.isCustomer, isSupplier: !!input.isSupplier } } });
        // RF-CLI-10: el consentimiento dado en el alta queda como cualquier otro, sin el correo ni otros valores.
        if (consent && person.customer_person) await tx.auditEvent.create({ data: { actorId: actor.id, action: 'customer.consent.granted', entity: 'Customer', entityId: String(person.customer_person.id), changes: { personId: String(person.id), viaCreate: true } } });
        return { kind: 'updated', person };
      }
      if (!['SUPERADMIN', 'ADMIN'].includes(user.role.code)) return { kind: 'forbidden' };
      await tx.$queryRaw`SELECT id FROM Person WHERE id = ${id} FOR UPDATE`;
      const previous = await tx.person.findFirst({ where: { id, deletedAt: null }, select: selection });
      if (!previous) return { kind: 'not-found' };
      const change = data as { active?: boolean; deletedAt?: Date; reason: string };
      // F3.1 PR B (`06` 4.8, orquestador 01/12): una anonimizada no se activa, no se desactiva ni se da de baja.
      if (previous.anonymizedAt) throw new PersonAnonymizedError();
      const person = await tx.person.update({ where: { id }, data: { active: change.deletedAt ? false : change.active, ...(change.deletedAt ? { deletedAt: change.deletedAt } : {}) }, select: selection });
      await tx.auditEvent.create({ data: { actorId: actor.id, action: change.deletedAt ? 'person.deleted' : 'person.status.updated', entity: 'Person', entityId: String(id), changes: { before: { active: previous.active }, after: { active: person.active, deleted: !!change.deletedAt }, reason: change.reason } } });
      return { kind: 'updated', person };
    }, { isolationLevel: 'ReadCommitted' })); // F3.1 PR B (B1): leer lo confirmado después de esperar el bloqueo de Person (anonimización).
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
      if (query.q) {
        // F3.1 (RF-CLI-05, RN-CLI-04): el documento se busca exacto y normalizado ("20.123.456" = "20123456"); nombre y
        // contactos, como antes, por contenido. La vendedora no busca por correo ni teléfono: los recibe enmascarados
        // (decisión 1) y buscarlos por pedazos serviría para averiguarlos.
        const key = normalizeDocumentKey(query.q);
        const fields = actor.role.code === 'SELLER' ? ['name'] : ['name', 'email', 'phone'];
        clauses.push({ OR: [...fields.map(field => ({ [field]: { contains: query.q } })), ...(key ? [{ documentKey: key }] : [])] });
      }
      const where: Prisma.PersonWhereInput = clauses.length ? { AND: clauses } : {};
      const [people, total] = await db.$transaction([
        db.person.findMany({ where, select: selection, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
        db.person.count({ where }),
      ]);
      return { people, total };
    },
    async patch(id, changes, actor) {
      return translateDocumentConflict(db.$transaction(async tx => {
        // Serialize against account deactivation/role changes before mutating contact data.
        await tx.$queryRaw`SELECT id FROM User WHERE id = ${actor.id} FOR UPDATE`;
        const currentActor = await tx.user.findUnique({ where: { id: actor.id }, include: { role: true } });
        if (!currentActor?.active || currentActor.mustChangePassword || !isRole(currentActor.role.code)) return null;
        await tx.$queryRaw`SELECT id FROM Person WHERE id = ${id} FOR UPDATE`;
        const person = await tx.person.findFirst({ where: { id, deletedAt: null }, select: selection });
        if (person?.anonymizedAt) throw new PersonAnonymizedError();
        // F3.1: también acá, con el rol leído de la base, la vendedora no borra contactos.
        if (!person || (currentActor.role.code === 'SELLER' && (!person.customer_person || !person.active || changes.document !== undefined || changes.email === null || changes.phone === null))) return null;
        const data: Prisma.PersonUpdateInput = { ...changes, ...(changes.document !== undefined ? { documentKey: normalizeDocumentKey(changes.document) } : {}) };
        const updated = await tx.person.update({ where: { id }, data, select: selection });
        await tx.auditEvent.create({ data: { actorId: actor.id, action: 'person.contacts.updated', entity: 'Person', entityId: String(id), changes: { fields: changedContactFields(person, changes), isCustomer: updated.customer_person !== null, isSupplier: updated.supplier_person !== null } } });
        return updated;
      }, { isolationLevel: 'ReadCommitted' })); // F3.1 PR B (B1): leer lo confirmado después de esperar el bloqueo de Person (anonimización).
    },
    /**
     * F3.1 (RF-CLI-08/09/11): cuenta corriente, solo `customers.manage`. Bloqueos: User → Person → Customer (el mismo orden
     * que la venta y el cobro, `commerce/store.ts` lockCustomerPerson). Auditado con el antes y el después: no son datos
     * personales. Si no cambia nada, no audita.
     */
    async updateCustomerAccount(id, changes, reason, actor) {
      return db.$transaction(async tx => {
        if (!await lockActor(tx, actor, 'customers.manage')) return { kind: 'forbidden' } as const;
        await tx.$queryRaw`SELECT id FROM Person WHERE id = ${id} FOR UPDATE`;
        const person = await tx.person.findFirst({ where: { id, deletedAt: null }, select: selection });
        if (!person?.customer_person) return { kind: 'not-found' } as const;
        if (person.anonymizedAt) throw new PersonAnonymizedError();
        const customerId = person.customer_person.id;
        await tx.$queryRaw`SELECT id FROM Customer WHERE id = ${customerId} FOR UPDATE`;
        const before = await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
        const data: Prisma.CustomerUpdateInput = {
          ...(changes.creditEnabled !== undefined ? { creditEnabled: changes.creditEnabled } : {}),
          ...(changes.creditSuspended !== undefined ? { creditSuspended: changes.creditSuspended } : {}),
          ...(changes.debtLimit !== undefined ? { debtLimit: changes.debtLimit === null ? null : new Prisma.Decimal(changes.debtLimit) } : {}),
        };
        const after = await tx.customer.update({ where: { id: customerId }, data });
        const previous = accountView(before), next = accountView(after);
        if (JSON.stringify(previous) !== JSON.stringify(next)) {
          await tx.auditEvent.create({ data: { actorId: actor.id, action: 'customer.account.updated', entity: 'Customer', entityId: String(customerId), reason, changes: { personId: String(id), before: previous, after: next } } });
        }
        return { kind: 'updated', person: await tx.person.findUniqueOrThrow({ where: { id }, select: selection }) } as const;
      }, { isolationLevel: 'ReadCommitted' }); // M1 de `seguridad`: leer lo confirmado después de esperar los bloqueos.
    },
    /**
     * F3.1 (RF-CLI-10): alta o baja del consentimiento de mensajes, con la hora del servidor. Auditado sin el correo ni
     * ningún otro valor. Si no cambia, no toca la fecha ni audita. La vendedora, como en `patch`: solo clientes activos.
     */
    async setConsent(id, granted, actor) {
      return db.$transaction(async tx => {
        const role = await lockActor(tx, actor, 'customers.write');
        if (!role) return { kind: 'forbidden' } as const;
        await tx.$queryRaw`SELECT id FROM Person WHERE id = ${id} FOR UPDATE`;
        const person = await tx.person.findFirst({ where: { id, deletedAt: null }, select: selection });
        if (!person?.customer_person || (role === 'SELLER' && !person.active)) return { kind: 'not-found' } as const;
        if (person.anonymizedAt) throw new PersonAnonymizedError();
        const customerId = person.customer_person.id;
        await tx.$queryRaw`SELECT id FROM Customer WHERE id = ${customerId} FOR UPDATE`;
        const current = await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
        if (current.messagingConsent === granted) return { kind: 'updated', person } as const;
        await tx.customer.update({ where: { id: customerId }, data: { messagingConsent: granted, messagingConsentAt: new Date() } });
        await tx.auditEvent.create({ data: { actorId: actor.id, action: granted ? 'customer.consent.granted' : 'customer.consent.revoked', entity: 'Customer', entityId: String(customerId), changes: { personId: String(id) } } });
        return { kind: 'updated', person: await tx.person.findUniqueOrThrow({ where: { id }, select: selection }) } as const;
      }, { isolationLevel: 'ReadCommitted' }); // M1 de `seguridad`: leer lo confirmado después de esperar los bloqueos.
    },
    /**
     * F3.1 PR B (`06` 4.8): anonimizar, solo `customers.manage`. Bloqueo del actor acá (User primero, como el resto) y
     * todo lo demás en `anonymizeCustomer`, en esta misma transacción. ReadCommitted: la deuda se lee después de esperar
     * los bloqueos de Person, Customer y sus cobrables.
     */
    async anonymize(id, reason, actor) {
      return db.$transaction(async tx => {
        if (!await lockActor(tx, actor, 'customers.manage')) return { kind: 'forbidden' } as const;
        const outcome = await anonymizeCustomer(tx, id, actor, reason);
        if (outcome.kind !== 'anonymized') return outcome;
        return { ...outcome, person: await tx.person.findUniqueOrThrow({ where: { id }, select: selection }) };
      }, { isolationLevel: 'ReadCommitted', maxWait: 15000, timeout: 30000 });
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
const documentTaken = (reply: FastifyReply) => reply.code(409).send({ code: 'DOCUMENT_TAKEN', message: 'Ya hay una persona con ese documento.' });
const personAnonymized = (reply: FastifyReply) => reply.code(409).send({ code: 'PERSON_ANONYMIZED', message: 'Este cliente fue anonimizado: no se puede modificar.' });
/** F3.1 PR B: los errores del store que son un 409 (documento repetido, persona anonimizada). */
async function conflicts<T>(reply: FastifyReply, work: () => Promise<T>): Promise<{ value: T } | undefined> {
  try { return { value: await work() }; } catch (error) {
    if (error instanceof DocumentTakenError) { documentTaken(reply); return undefined; }
    if (error instanceof PersonAnonymizedError) { personAnonymized(reply); return undefined; }
    throw error;
  }
}
const anonymizeRejections: Record<AnonymizeRejection, string> = {
  PERSON_IS_SUPPLIER: 'También es proveedor: no se puede anonimizar.',
  PERSON_HAS_USER: 'Tiene un usuario del sistema: no se puede anonimizar.',
  GENERIC_CUSTOMER: 'Es el cliente genérico "Consumidor final": no se anonimiza.',
  CUSTOMER_HAS_DEBT: 'Tiene saldo pendiente en la cuenta corriente: no se puede anonimizar hasta saldarlo.',
  CUSTOMER_HAS_CREDIT: 'Tiene saldo a favor: antes de anonimizarlo hay que devolverlo o aplicarlo.',
};
// F3.1 (RF-CLI-09): Decimal(18,2) → hasta 16 enteros y 2 decimales; sin signo, así que ≥ 0.
const DEBT_LIMIT = /^\d{1,16}(?:\.\d{1,2})?$/;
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
  function result(reply: FastifyReply, value: PersonMutation | undefined, actor: PeopleActor) {
    if (!value || value.kind === 'not-found') return reply.code(404).send({ message: 'Persona no encontrada.' });
    if (value.kind === 'forbidden') return reply.code(403).send({ message: 'No tenés permiso para gestionar personas.' });
    if ('person' in value) return { person: personDto(value.person, actor.role.code) };
  }
  function personId(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply): bigint | undefined {
    const id = BigInt(request.params.id);
    if (id > 18446744073709551615n) { reply.code(400).send({ message: 'Persona no válida.' }); return undefined; }
    return id;
  }
  app.post<{ Body: PersonCreate }>('/people', {
    config: { permission: 'customers.write' },
    preValidation: strictFields(['name', 'document', 'email', 'phone', 'isCustomer', 'isSupplier', 'messagingConsent'], ['isCustomer', 'isSupplier', 'messagingConsent']),
    schema: { body: { type: 'object', required: ['name', 'isCustomer', 'isSupplier'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 191 }, document: nullableContact(40), email: nullableContact(254), phone: nullableContact(80), isCustomer: { type: 'boolean' }, isSupplier: { type: 'boolean' }, messagingConsent: { type: 'boolean' } } } },
  }, async (request, reply) => {
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const input = request.body;
    // F3.1 (`08` 4.2): la vendedora, solo un cliente (sin proveedor). El store lo vuelve a controlar con el rol de la base.
    if (actor.role.code === 'SELLER' && (!input.isCustomer || input.isSupplier)) return reply.code(403).send({ message: 'Solo podés dar de alta clientes.' });
    if (input.messagingConsent !== undefined && !input.isCustomer) return reply.code(400).send({ message: 'El consentimiento de mensajes es de un cliente.' });
    input.name = input.name.trim(); input.email = input.email?.trim() || null; input.phone = input.phone?.trim() || null; input.document = input.document?.trim() || null;
    if (!input.name || (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email))) return reply.code(400).send({ message: 'Revisá nombre y email.' });
    let value: PersonMutation | undefined;
    try { value = await store.create?.(input, actor); } catch (error) { if (error instanceof DocumentTakenError) return documentTaken(reply); throw error; }
    if (value?.kind === 'updated') reply.code(201);
    return result(reply, value, actor);
  });
  app.patch<{ Params: { id: string }; Body: { active: boolean; reason: string } }>('/people/:id/status', {
    config: { permission: 'customers.write' },
    preValidation: strictFields(['active', 'reason'], ['active']),
    schema: { params, body: { type: 'object', additionalProperties: false, required: ['active', 'reason'], properties: { active: { type: 'boolean' }, reason } } },
  }, async (request, reply) => {
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    if (actor.role.code === 'SELLER') return reply.code(403).send({ message: 'No tenés permiso para gestionar personas.' });
    const id = personId(request, reply); if (id === undefined) return;
    const done = await conflicts(reply, async () => store.setActive?.(id, request.body.active, request.body.reason.trim(), actor)); if (!done) return;
    return result(reply, done.value, actor);
  });
  app.delete<{ Params: { id: string }; Body: { reason: string } }>('/people/:id', {
    config: { permission: 'customers.write' },
    preValidation: strictFields(['reason']),
    schema: { params, body: { type: 'object', additionalProperties: false, required: ['reason'], properties: { reason } } },
  }, async (request, reply) => {
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    if (actor.role.code === 'SELLER') return reply.code(403).send({ message: 'No tenés permiso para borrar personas.' });
    const id = personId(request, reply); if (id === undefined) return;
    const done = await conflicts(reply, async () => store.remove?.(id, request.body.reason.trim(), actor)); if (!done) return;
    const value = done.value;
    if (value?.kind === 'updated') return reply.code(204).send();
    return result(reply, value, actor);
  });
  // F3.1 (RF-CLI-08/09/11): cuenta corriente. Solo A y S (`customers.manage`); la vendedora recibe 403 del permiso.
  // `debtLimit` con `type: ['string', 'null']` y no con anyOf: con la coerción de tipos de Fastify, un anyOf convertía null
  // en "" (o "" en null, según el orden). Así null y el texto llegan tal cual y el formato lo controla DEBT_LIMIT.
  app.patch<{ Params: { id: string }; Body: CustomerAccountPatch & { reason: string } }>('/people/:id/customer-account', {
    config: { permission: 'customers.manage' },
    preValidation: strictFields(['creditEnabled', 'creditSuspended', 'debtLimit', 'reason'], ['creditEnabled', 'creditSuspended']),
    schema: { params, body: { type: 'object', additionalProperties: false, required: ['reason'], properties: { creditEnabled: { type: 'boolean' }, creditSuspended: { type: 'boolean' }, debtLimit: { type: ['string', 'null'], maxLength: 20 }, reason } } },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const id = personId(request, reply); if (id === undefined) return;
    const { creditEnabled, creditSuspended, debtLimit } = request.body;
    if (creditEnabled === undefined && creditSuspended === undefined && debtLimit === undefined) return reply.code(400).send({ code: 'NOTHING_TO_UPDATE', message: 'Indicá qué cambia de la cuenta corriente.' });
    if (typeof debtLimit === 'string' && !DEBT_LIMIT.test(debtLimit)) return reply.code(400).send({ code: 'INVALID_DEBT_LIMIT', message: 'Ingresá un límite en pesos, mayor o igual a cero y con hasta dos decimales.' });
    const changes: CustomerAccountPatch = { ...(creditEnabled !== undefined ? { creditEnabled } : {}), ...(creditSuspended !== undefined ? { creditSuspended } : {}), ...(debtLimit !== undefined ? { debtLimit } : {}) };
    const done = await conflicts(reply, async () => store.updateCustomerAccount?.(id, changes, request.body.reason.trim(), actor)); if (!done) return;
    return result(reply, done.value, actor);
  });
  // F3.1 (RF-CLI-10): consentimiento de mensajes. A S V (`customers.write`).
  app.patch<{ Params: { id: string }; Body: { granted: boolean } }>('/people/:id/consent', {
    config: { permission: 'customers.write' },
    preValidation: strictFields(['granted'], ['granted']),
    schema: { params, body: { type: 'object', additionalProperties: false, required: ['granted'], properties: { granted: { type: 'boolean' } } } },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const id = personId(request, reply); if (id === undefined) return;
    const done = await conflicts(reply, async () => store.setConsent?.(id, request.body.granted, actor)); if (!done) return;
    return result(reply, done.value, actor);
  });
  // F3.1 PR B (`06` 4.8, CP-SEG-12 y 13): anonimizar un cliente. Solo A y S (`customers.manage`); la vendedora recibe 403
  // del permiso. Con motivo (3 a 255, recortado). Repetirlo responde 200 con `alreadyAnonymized: true`.
  app.post<{ Params: { id: string }; Body: { reason: string } }>('/people/:id/anonymize', {
    config: { permission: 'customers.manage' },
    preValidation: strictFields(['reason']),
    schema: { params, body: { type: 'object', additionalProperties: false, required: ['reason'], properties: { reason } } },
  }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const actor = actorFor(request, reply, currentUser); if (!actor) return;
    const id = personId(request, reply); if (id === undefined) return;
    const value = await store.anonymize?.(id, request.body.reason.trim(), actor);
    if (value?.kind === 'rejected') return reply.code(409).send({ code: value.code, message: anonymizeRejections[value.code] });
    if (value?.kind === 'anonymized') return { alreadyAnonymized: value.alreadyAnonymized, person: personDto(value.person, actor.role.code) };
    return result(reply, value, actor);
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
    return { people: result.people.map(person => personDto(person, actor.role.code)), total: result.total, page: query.page, pageSize: query.pageSize };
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
    // F3.1 (Agus, 01/12): la vendedora no borra contactos (los ve enmascarados; un vacío por error borraría un dato que no
    // puede recuperar). Borrar un correo o un teléfono es de A y S.
    if (actor.role.code === 'SELLER' && (changes.email === null || changes.phone === null)) return reply.code(403).send({ code: 'CONTACT_REMOVAL_FORBIDDEN', message: 'Para borrar un dato, pedíselo a administración.' });
    if (request.body.name !== undefined) {
      const name = request.body.name.trim();
      if (!name) return reply.code(400).send({ message: 'El nombre no puede quedar vacío.' });
      changes.name = name;
    }
    const done = await conflicts(reply, () => store.patch(id, changes, actor)); if (!done) return;
    const person = done.value;
    if (!person) return reply.code(404).send({ message: 'Persona no encontrada.' });
    return { person: personDto(person, actor.role.code) };
  });
}
