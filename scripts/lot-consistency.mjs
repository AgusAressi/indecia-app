import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';

// F2.3 (D-104): control de consistencia de los lotes, para correr al final de cada verify que mueve stock.
// EXHAUSTED ⇒ saldo 0; ACTIVE ⇒ saldo > 0; ningún lote con saldo negativo (WRITTEN_OFF puede quedar en 0 o más, F2.6).
export async function assertLotConsistency(db, label = '') {
  const lots = await db.lot.findMany({ select: { id: true, actionState: true } });
  const sums = lots.length ? await db.stockMovement.groupBy({ by: ['lotId'], where: { lotId: { in: lots.map(lot => lot.id) } }, _sum: { quantity: true } }) : [];
  // Decimal, no Number (`seguridad` B-5).
  const balance = new Map(sums.map(row => [String(row.lotId), new Prisma.Decimal((row._sum.quantity ?? 0).toString())]));
  for (const lot of lots) {
    const sum = balance.get(String(lot.id)) ?? new Prisma.Decimal(0);
    assert.ok(!sum.lt(0), `${label} lote ${lot.id} con saldo negativo (${sum})`);
    if (lot.actionState === 'EXHAUSTED') assert.ok(sum.isZero(), `${label} lote ${lot.id} agotado con saldo ${sum}`);
    if (lot.actionState === 'ACTIVE') assert.ok(sum.gt(0), `${label} lote ${lot.id} activo sin saldo`);
  }
  return lots.length;
}
