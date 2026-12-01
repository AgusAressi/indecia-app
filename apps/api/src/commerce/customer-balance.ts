import { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;

/**
 * Lo que todavía se debe de cada cobrable en pesos: el de una venta no anulada o un saldo inicial, menos lo aplicado por
 * cobros no revertidos. Lo usan `GET /collections`, la deuda del límite (F3.1, RF-CLI-09) y la anonimización (F3.1 PR B,
 * CP-SEG-13), así todas cuentan igual. Está en su propio archivo para que Clientes lo lea sin importar todo el store de
 * Ventas.
 */
export const pendingCollectible = () => [Prisma.sql`(c.saleId IS NULL OR EXISTS(SELECT 1 FROM Sale s WHERE s.id=c.saleId AND s.cancelledAt IS NULL))`, Prisma.sql`c.currency='ARS'`];
export const appliedToCollectible = Prisma.sql`COALESCE((SELECT SUM(a.amount) FROM PaymentAllocation a JOIN PaymentReceipt r ON r.id=a.receiptId WHERE a.collectibleId=c.id AND r.reversedAt IS NULL),0)`;

/** F3.1 (RF-CLI-09): deuda actual del cliente en cuenta corriente, con `Decimal` (la suma vuelve como texto). */
export async function customerDebt(tx: Tx, customerId: bigint): Promise<Prisma.Decimal> {
  const rows = await tx.$queryRaw<{ debt: string | null }[]>(Prisma.sql`SELECT CAST(COALESCE(SUM(c.amount-${appliedToCollectible}),0) AS CHAR) AS debt FROM Collectible c WHERE ${Prisma.join([...pendingCollectible(), Prisma.sql`c.customerId=${customerId}`], ' AND ')}`);
  return new Prisma.Decimal(rows[0]?.debt ?? '0');
}

/**
 * F3.1 PR B (`06` 4.8): saldo a favor = algún cobrable vigente con más cobrado (cobros no revertidos) que su importe.
 * Hoy no puede darse (RF-CLI-08: el cobro no admite anticipos ni sobrantes); es un control defensivo. Se mira por
 * cobrable y no por la suma, para que un sobrante no quede escondido detrás de otra deuda.
 */
export async function customerHasCredit(tx: Tx, customerId: bigint): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: bigint }[]>(Prisma.sql`SELECT c.id FROM Collectible c WHERE ${Prisma.join([...pendingCollectible(), Prisma.sql`c.customerId=${customerId}`, Prisma.sql`c.amount < ${appliedToCollectible}`], ' AND ')} LIMIT 1`);
  return rows.length > 0;
}
