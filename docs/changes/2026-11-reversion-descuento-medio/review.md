# Reversión de cobros (D-50, D-51) · Revisión al cerrar

> 08/11/2026. Rama `tp2/f1-5-reversion-descuento-medio`. Plan: [`plan.md`](plan.md), aprobado por Agus con tres ajustes.

## Qué quedó hecho
- **D-51:** `POST /payments/:id/reverse` responde 409 `PAYMENT_METHOD_DISCOUNT_NEEDS_CANCEL` si alguna venta pagada por el cobro tiene un `PriceAdjustment` por medio de pago (`ruleSnapshot.source = 'CASH_POLICY'`, también el descuento fijo del prototipo).
  - Corre después de P-1 y antes de bloquear nada.
  - La corrección es anular la venta.
  - Las aperturas (`CustomerOpening`) no tienen venta y no lo activan.
- **Orden de errores (S-1 de `seguridad`, obs. 2 del `revisor`):** un cobro ya revertido responde `PAYMENT_ALREADY_REVERSED` antes que los controles de M-13.
- **D-50:** solo documentación (cuenta corriente de hoy).
- **Web:** mensaje local del código nuevo, con su test.
- **Pruebas independientes del día:**
  - `verify-shared-shift` y `verify-abm` apagan las reglas sembradas al preparar la base.
  - `verify-cash-commerce` deja explícitas las reglas activas en el bloque D-51 (solo la del jueves) y las apaga al terminarlo; la prueba de falla a mitad de camino vendía con la fecha de hoy.
  - Los tests contra MySQL (`ticket-db`, `sales-history-db`) usan fechas fijas sin cobros o ventas históricas: no dependen del día.

## Tests nuevos (`verify-cash-commerce`, bloque D-51)
- **Venta del jueves en efectivo** (cliente con cuenta corriente):
  - revertir el cobro → 409, sin `reversedAt` ni movimientos de compensación;
  - anular la venta → revierte el cobro;
  - reintentar la reversión → `PAYMENT_ALREADY_REVERSED`.
- **Venta del jueves con efectivo + transferencia** (un cobro con dos medios: una venta con descuento por medio se cobra completa al confirmar, así que no puede tener dos cobros separados) → 409, y ningún medio se compensa.
- **Control negativo, venta del lunes:** el cobro se revierte.

## Revisiones
- **`seguridad`:** sin bloqueantes.
  - S-1 aplicado.
  - S-2 (informativa): el control se apoya en que una venta con descuento por medio se cobra completa y con un solo cobro al confirmar. Si eso cambia, revisar D-42 y D-51 juntas.
- **`revisor`:** aprobado.
  - Obs. 1 (prueba de falla a mitad de camino dependiente del día) y obs. 2: aplicadas.
  - Obs. 4: `04` M-13 va en el lote de documentación de `docs/tp1/` (anotado en "Pendiente de llevar al diseño").
  - Obs. 5: este archivo.
  - Obs. 3, pregunta para Agus: ver abajo.

## Pregunta abierta para Agus
**Obs. 3 del `revisor`:** una venta con descuento por medio cuyo cobro se revirtió **antes** de D-51 queda con saldo. Si después un cobro de cuenta corriente la paga junto con otra venta, queda trabada:
- D-51 no deja revertir ese cobro;
- D-42 no deja anular la venta, porque el cobro es compartido.

Como el sistema todavía no se usa en el local (F1.2: hasta F3.8), no debería haber datos así. Si los hubiera, habría que decidir si D-51 se aplica solo al cobro de la confirmación.
