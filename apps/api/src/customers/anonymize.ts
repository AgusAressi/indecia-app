import type { Prisma } from '@prisma/client';
import { customerDebt, customerHasCredit } from '../commerce/customer-balance.js';
import { anonymizeSaleCopies } from '../commerce/customer-anonymization.js';
import { anonymizeImportCopies } from '../imports/customer-anonymization.js';

type Tx = Prisma.TransactionClient;

export type AnonymizeRejection = 'PERSON_IS_SUPPLIER' | 'PERSON_HAS_USER' | 'CUSTOMER_HAS_DEBT' | 'CUSTOMER_HAS_CREDIT';
export type AnonymizeOutcome =
  | { kind: 'not-found' }
  | { kind: 'rejected'; code: AnonymizeRejection }
  | { kind: 'anonymized'; alreadyAnonymized: boolean };

export const anonymizedName = (personId: bigint) => `Cliente anonimizado #${personId}`;

/**
 * F3.1 PR B (`06` 4.8, `08` 2.2, CP-SEG-12 y 13, D-143): anonimiza a un cliente. **Es el único punto de la
 * anonimización:** F3.2 suma acá el borrado de las etiquetas de preferencia y sus sugerencias (`05` 6.4, D-022), en la
 * misma transacción.
 *
 * El llamador abre la transacción (ReadCommitted, para leer lo confirmado después de esperar los bloqueos) y ya bloqueó
 * y validó al actor (`customers.manage`). Acá se bloquean Person → Customer → sus Collectible, el mismo orden que la
 * venta y el cobro (`commerce/store.ts` lockCustomerPerson): una venta o un cobro de este cliente esperan, y una
 * reversión de cobro (que bloquea el Collectible) también.
 *
 * Los rechazos no cambian nada. Una persona ya anonimizada responde `alreadyAnonymized` sin cambios ni auditoría.
 * La auditoría existente no se toca (RNF-05); se agrega `person.anonymized` solo con cantidades.
 * Una persona dada de baja (`deletedAt`) sí se anonimiza: la baja no borra sus datos y el pedido de supresión sigue.
 */
export async function anonymizeCustomer(tx: Tx, personId: bigint, actor: { id: bigint }, reason: string): Promise<AnonymizeOutcome> {
  await tx.$queryRaw`SELECT id FROM Person WHERE id = ${personId} FOR UPDATE`;
  const person = await tx.person.findUnique({ where: { id: personId }, select: {
    id: true, anonymizedAt: true,
    customer_person: { select: { id: true } }, supplier_person: { select: { id: true } }, user_person: { select: { id: true } },
  } });
  if (!person?.customer_person) return { kind: 'not-found' };
  const customerId = person.customer_person.id;
  await tx.$queryRaw`SELECT id FROM Customer WHERE id = ${customerId} FOR UPDATE`;
  if (person.anonymizedAt) return { kind: 'anonymized', alreadyAnonymized: true };
  if (person.supplier_person) return { kind: 'rejected', code: 'PERSON_IS_SUPPLIER' };
  if (person.user_person) return { kind: 'rejected', code: 'PERSON_HAS_USER' };
  await tx.$queryRaw`SELECT id FROM Collectible WHERE customerId = ${customerId} ORDER BY id FOR UPDATE`;
  // CP-SEG-13: la misma deuda que `GET /collections` y el límite (RF-CLI-09).
  if ((await customerDebt(tx, customerId)).gt(0)) return { kind: 'rejected', code: 'CUSTOMER_HAS_DEBT' };
  if (await customerHasCredit(tx, customerId)) return { kind: 'rejected', code: 'CUSTOMER_HAS_CREDIT' };

  const name = anonymizedName(personId), now = new Date();
  await tx.person.update({ where: { id: personId }, data: {
    name, document: null, documentKey: null, email: null, phone: null, tradeName: null, address: null, locality: null,
    zone: null, notes: null, grossIncomeRegistration: null, documentTypeSource: null, taxStatusSource: null, anonymizedAt: now,
  } });
  await tx.customer.update({ where: { id: customerId }, data: { messagingConsent: false, messagingConsentAt: null } });
  // F3.2: acá va el borrado de las etiquetas de preferencia y de sus sugerencias (se borran, no se anonimizan).

  const sales = await anonymizeSaleCopies(tx, customerId, name);
  const imports = await anonymizeImportCopies(tx, personId, name);
  await tx.auditEvent.create({ data: {
    actorId: actor.id, action: 'person.anonymized', entity: 'Person', entityId: String(personId), reason,
    // Solo cantidades: ningún dato personal (ni el de antes ni el nombre nuevo, que se deduce del id).
    changes: { customerId: String(customerId), ...sales, ...imports },
  } });
  return { kind: 'anonymized', alreadyAnonymized: false };
}

