// Ayudante compartido de las pruebas que venden contra MySQL (tests `*-db` y `scripts/verify-*.mjs`).
//
// Las reglas de descuento por medio de pago dependen del día de la semana: la migración siembra 5 % en efectivo los
// jueves y viernes, y 10 % los miércoles desde $30.000, según el día de la fecha del comprobante (D-5, D-41). Una
// prueba que vende con la fecha de hoy e importes fijos pasa unos días y falla otros. Regla (CLAUDE.md): ninguna prueba que venda depende del día de la semana; o llama a
// este ayudante antes de vender, o fija la fecha de la venta (`businessDate`) y deja explícitas las reglas que espera.
//
// Apaga todas las reglas activas, también una que cargue otra prueba o la comprobación "regla de todos los días".
// Devuelve una función que vuelve a encender exactamente las que apagó: hace falta solo cuando los datos quedan
// confirmados en una base compartida; dentro de una transacción que se revierte, o en una base desechable, no.
//
// Dentro de una transacción, el `updateMany` deja bloqueadas las filas de reglas hasta el final: los tests `*-db` que lo
// usan se corren de a uno contra la misma base (`--test-concurrency=1`, como en el CI).

import type { Prisma } from '@prisma/client';

// Sirve con el PrismaClient y con el `tx` de una transacción.
type RulesClient = Pick<Prisma.TransactionClient, 'paymentMethodDiscountRule'>;

export async function disablePaymentMethodDiscountRules(db: RulesClient): Promise<() => Promise<void>> {
  const ids = (await db.paymentMethodDiscountRule.findMany({ where: { active: true }, select: { id: true } })).map(r => r.id);
  if (ids.length) await db.paymentMethodDiscountRule.updateMany({ where: { id: { in: ids } }, data: { active: false } });
  return async () => { if (ids.length) await db.paymentMethodDiscountRule.updateMany({ where: { id: { in: ids } }, data: { active: true } }); };
}
