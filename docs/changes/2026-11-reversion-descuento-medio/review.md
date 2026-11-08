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

## Venta trabada entre D-51 y D-42 (obs. 3 del `revisor`)
Una venta con descuento por medio de pago queda trabada si se juntan dos cosas:
- su cobro se revirtió **antes** de D-51, así que la venta quedó con saldo;
- después la pagó un cobro compartido con otra venta.

En ese caso, D-51 no deja revertir el cobro vigente y D-42 no deja anular la venta.

**Decisión de Agus (08/11/2026):** no se cambia el código. Antes de desplegar, se controla con la consulta de abajo.

## Despliegue (lo hace Agus)
1. **Control previo, de solo lectura** (solo `SELECT`): lista las ventas no anuladas que cumplen las tres condiciones:
   - tienen un ajuste por medio de pago (`CASH_POLICY`);
   - tienen algún cobro revertido;
   - tienen algún cobro vigente que también pagó otra venta o una apertura.

   **Lo esperable es que no devuelva filas**, porque el sistema todavía no se usa en el local. Si devuelve alguna, no desplegar y revisarla con Agus: habría que decidir si D-51 se aplica solo al cobro de la confirmación.

```sql
-- Solo lectura. Ventas no anuladas con descuento por medio de pago (CASH_POLICY), algún cobro revertido
-- y algún cobro vigente que también pagó otra venta o apertura: D-51 no deja revertirlo y D-42 no deja anularla.
SELECT
  s.id                AS venta_id,
  s.number            AS comprobante,
  s.businessDate      AS fecha_comprobante,
  s.total             AS total,
  (SELECT GROUP_CONCAT(DISTINCT r.id ORDER BY r.id)
     FROM PaymentAllocation a JOIN PaymentReceipt r ON r.id = a.receiptId
    WHERE a.collectibleId = c.id AND r.reversedAt IS NOT NULL)          AS cobros_revertidos,
  (SELECT GROUP_CONCAT(DISTINCT r.id ORDER BY r.id)
     FROM PaymentAllocation a JOIN PaymentReceipt r ON r.id = a.receiptId
    WHERE a.collectibleId = c.id AND r.reversedAt IS NULL
      AND EXISTS (SELECT 1 FROM PaymentAllocation o
                   WHERE o.receiptId = r.id AND o.collectibleId <> c.id)) AS cobros_vigentes_compartidos
FROM Sale s
JOIN Collectible c ON c.saleId = s.id
WHERE s.cancelledAt IS NULL
  AND EXISTS (SELECT 1 FROM SaleLine l JOIN PriceAdjustment pa ON pa.lineId = l.id
               WHERE l.saleId = s.id
                 AND JSON_UNQUOTE(JSON_EXTRACT(pa.ruleSnapshot, '$.source')) = 'CASH_POLICY')
  AND EXISTS (SELECT 1 FROM PaymentAllocation a JOIN PaymentReceipt r ON r.id = a.receiptId
               WHERE a.collectibleId = c.id AND r.reversedAt IS NOT NULL)
  AND EXISTS (SELECT 1 FROM PaymentAllocation a JOIN PaymentReceipt r ON r.id = a.receiptId
               WHERE a.collectibleId = c.id AND r.reversedAt IS NULL
                 AND EXISTS (SELECT 1 FROM PaymentAllocation o
                              WHERE o.receiptId = r.id AND o.collectibleId <> c.id))
ORDER BY s.id
LIMIT 500;
```

2. **Respaldo:** el habitual.
3. **Código:** sin migración.
4. **Reversión:** volver al código anterior.

**Prueba de la consulta**, solo en `indecia-test-db` (`indecia_flow_cash_dev`, después de `verify-cash-commerce`). Se plantó el caso dentro de una transacción y se deshizo con `ROLLBACK`:
- **Sin cambios:** 0 filas. La venta con descuento tiene su propio cobro vigente.
- **Con el cobro original revertido:** 0 filas. Falta el cobro compartido.
- **Con un cobro vigente de otras deudas asignado también a esa venta:** 1 fila, la venta esperada, con su cobro revertido y el cobro compartido.
