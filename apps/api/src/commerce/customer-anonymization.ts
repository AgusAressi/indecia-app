import { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;

/** Estados de un ticket por correo que todavía no salió y que, sin destinatario, ya no van a salir (`06` 4.8). */
const UNSENT = ['PENDING', 'FAILED', 'NOT_REQUESTED'] as const;

export interface SaleCopiesResult { saleTickets: number; ticketEmails: number; unsentEmails: number; operationResults: number; }

/**
 * F3.1 PR B (`06` 4.8, D-32): servicio de Ventas que borra las copias del cliente en sus tablas (SaleTicket y
 * TicketEmail), dentro de la transacción de la anonimización (`06` 3.2, regla 2). El llamador ya bloqueó Person y Customer.
 *
 * - `SaleTicket.payload.customerName` pasa al nombre anonimizado (el resto del ticket, importes y renglones, queda).
 * - `TicketEmail.recipient` y `saleRecipient` a null en todas sus ventas (excepción legal a D-59, anotada en D-59).
 * - `PENDING`, `FAILED` y `NOT_REQUESTED` pasan a `NO_RECIPIENT`, soltando el turno de envío.
 * - `SENDING` conserva estado, `attemptToken` y `leaseUntil`: el worker (`ticket-mail.ts`) ya tomó la fila, manda con el
 *   destino que leyó en memoria y cierra con `WHERE saleId, status='SENDING', attemptToken`, que no mira el destino. Si
 *   el envío falla y vuelve a PENDING, la pasada siguiente lo ve sin destino válido y lo deja en NO_RECIPIENT.
 *   Un reenvío a otro correo (D-56) sale sin datos del cliente: `saleRecipient` nulo hace que `redacted` sea true.
 * - `OperationRequest.result` de `sale.confirm` (la respuesta guardada para la idempotencia, D-143): `ticket.customerName`
 *   y `sale.customerName` pasan al nombre anonimizado. JSON_REPLACE solo cambia lo que existe. Las filas salen de
 *   `Sale.idempotencyKey = 'operation:' + OperationRequest.id` (`treasury/operation.ts`), sin leer el JSON. El
 *   `requestHash` es del pedido, no del resultado: una repetición sigue respondiendo, ya con el nombre anonimizado.
 */
export async function anonymizeSaleCopies(tx: Tx, customerId: bigint, anonymizedName: string): Promise<SaleCopiesResult> {
  const saleTickets = await tx.$executeRaw`UPDATE SaleTicket t JOIN Sale s ON s.id = t.saleId SET t.payload = JSON_SET(t.payload, '$.customerName', ${anonymizedName}) WHERE s.customerId = ${customerId}`;
  // Primero los que no salieron (cambian de estado), después el resto: así se cuentan por separado.
  const unsentEmails = await tx.$executeRaw`UPDATE TicketEmail e JOIN Sale s ON s.id = e.saleId SET e.recipient = NULL, e.saleRecipient = NULL, e.status = 'NO_RECIPIENT', e.attemptToken = NULL, e.leaseUntil = NULL WHERE s.customerId = ${customerId} AND e.status IN (${Prisma.join([...UNSENT])})`;
  const otherEmails = await tx.$executeRaw`UPDATE TicketEmail e JOIN Sale s ON s.id = e.saleId SET e.recipient = NULL, e.saleRecipient = NULL WHERE s.customerId = ${customerId} AND (e.recipient IS NOT NULL OR e.saleRecipient IS NOT NULL)`;
  // Los ids de OperationRequest salen de las claves de sus ventas ('operation:' + id): así el UPDATE va por clave primaria
  // y no recorre ni bloquea las respuestas de otros clientes.
  const operationIds = (await tx.sale.findMany({ where: { customerId }, select: { idempotencyKey: true } }))
    .map(sale => /^operation:([1-9][0-9]{0,19})$/.exec(sale.idempotencyKey)?.[1]).filter((id): id is string => id !== undefined).map(id => BigInt(id));
  const operationResults = operationIds.length
    ? await tx.$executeRaw`UPDATE OperationRequest SET result = JSON_REPLACE(result, '$.ticket.customerName', ${anonymizedName}, '$.sale.customerName', ${anonymizedName}) WHERE id IN (${Prisma.join(operationIds)}) AND action = 'sale.confirm' AND result IS NOT NULL`
    : 0;
  return { saleTickets, ticketEmails: unsentEmails + otherEmails, unsentEmails, operationResults };
}
