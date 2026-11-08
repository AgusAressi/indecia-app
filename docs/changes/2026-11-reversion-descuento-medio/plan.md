# Reversión de cobros: cuenta corriente actual (D-50) y descuento por medio de pago (D-51)

> 08/11/2026. Rama `tp2/f1-5-reversion-descuento-medio`. Plan aprobado por Agus, con tres ajustes.

## Por qué
- **D-50:** al revertir solo un cobro se mira si el cliente tiene cuenta corriente **hoy**. El saldo aparece al revertir,
  y en ese momento el cliente tiene que tener crédito habilitado. Solo documentación.
- **D-51:** revertir solo el cobro de una venta con descuento por medio de pago (D-5) la dejaba a cuenta corriente con
  el precio de efectivo. Ahora `POST /payments/:id/reverse` responde 409 `PAYMENT_METHOD_DISCOUNT_NEEDS_CANCEL`, y para
  corregirlo se anula la venta.
- **Hueco de las pruebas:** las reglas sembradas (jueves y viernes 5 %) están activas en la base nueva. Las pruebas que
  venden con la fecha de hoy y comparan importes exactos fallaban según el día de la semana.

## Cambio
- **`corrections.ts` → `reversePayment`:** después del control de P-1 y antes de bloquear nada. Si alguna venta pagada
  por el cobro tiene un `PriceAdjustment` con `ruleSnapshot.source = 'CASH_POLICY'` → 409. Las ventas viejas con el
  descuento fijo del prototipo usan el mismo origen y también quedan cubiertas. `cancelSale` no cambia.
- **Web:** mensaje local del código nuevo (`api.ts`), al lado del de P-1, con su test.

## Tests (`verify-cash-commerce`, bloque D-51)
Las reglas activas se dejan explícitas: **solo la del jueves**. Se apagan la de todos los días y las demás sembradas.
- **Cliente con cuenta corriente, sin lista de precios.** Venta del jueves en efectivo:
  - revertir solo el cobro → 409, y no se revierte nada;
  - anular la venta → revierte el cobro.
- **Venta del jueves en efectivo + transferencia, en un solo cobro.** Una venta con descuento por medio se cobra completa
  al confirmar, así que no puede tener dos cobros separados. Revertir el cobro → 409, y ninguno de los dos medios se
  compensa.
- **Control negativo, venta del lunes:** sin regla activa, revertir solo el cobro sigue funcionando.

## Pruebas independientes del día (ajuste 2)
- Las pruebas que venden con la fecha de hoy apagan las reglas sembradas al preparar la base desechable.
- Para confirmarlo: suite completa con una regla de todos los días cargada al preparar cada base.
