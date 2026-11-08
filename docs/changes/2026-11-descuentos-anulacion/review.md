# F1.4 + F1.5 · Revisión al cerrar

> 08/11/2026. Rama `tp2/f1-4-5-descuentos-anulacion`. Plan: [`plan.md`](plan.md) (aprobado por Agus, versión 2 con sus ajustes).

## Qué quedó hecho
- **F1.4 · Descuentos**
  - Tablas nuevas `Parameter`, `PaymentMethodDiscountRule` y `AccountantExport`, con las semillas de D-40 (tope 15 %) y D-5 (jueves y viernes 5 %; miércoles 10 % si supera $30.000).
  - **Tope y motivo:** tope de la vendedora en el servidor, por renglón y a toda la venta. Motivo obligatorio con descuento manual; queda en `PriceAdjustment.reason` y en la auditoría.
  - **Regla por medio:** se aplica la de la fecha del comprobante (D-41), con el bruto comparado de forma estricta contra el mínimo, y compite por renglón sin acumular.
  - **D-30:** la vendedora puede cargar hoy, o ayer con motivo; administración, cualquier fecha con motivo. Nunca en un mes pasado al contador.
  - **Cotización:** el medio (o su grupo), la regla aplicada y los motivos entran en el `quoteHash`. Un cambio entre la vista previa y la confirmación da 409 `QUOTE_CHANGED`.
  - **Pantalla "Descuentos y parámetros"** (solo administración): reglas (alta, edición, desactivar y reactivar), tope de la vendedora y umbral del vuelto. Todo con motivo, idempotencia y auditoría del antes y el después.
  - Se quitó `PATCH /commerce/policy` (descuento fijo por efectivo). `CommercePolicy.cashDiscountPercent` queda en la base sin uso.
- **F1.5 · Anulación en un paso**
  - `POST /sales/:id/cancel` revierte los cobros vigentes de la venta y la anula en una sola transacción. El núcleo de la reversión se comparte con `POST /payments/:id/reverse`.
  - Se rechaza si un cobro también pagó otra venta (D-42) o ya tiene acreditaciones de Payway.
  - **Revertir solo el cobro de un consumidor final o de un cliente sin cuenta corriente:** 409 `CONSUMER_PAYMENT_NEEDS_CANCEL` (M-13, D-47).
- **D-45:** `verify-shared-shift` registra el código de Prisma y el de MySQL de cada error inesperado. No se agregó reintento.

## Revisiones
- **`seguridad`:** sin bloqueantes.
  - Aplicado:
    - S-2: aviso "No escribas datos del cliente ni de salud" en los dos motivos;
    - S-3: el motivo manual se audita siempre que se pidió, aunque gane otro descuento;
    - S-4: la fecha se valida una sola vez por confirmación;
    - S-5: un parámetro corrupto da 503 `CONFIG_INVALID`;
    - S-6: `rollback.sql` corta con un error si `AccountantExport` tiene meses.
  - **S-1:** se acepta así (D-46); ver "Respuestas de Agus".
- **`revisor`:** aprobado con observaciones.
  - Aplicado:
    - B-1, igual que S-3;
    - B-5: mensaje con varios cobros en dos cajas;
    - B-6: el rol se valida con `isRole`;
    - B-8: vuelve el reintento de una reversión exitosa en `verify-shared-shift`.
  - Sin cambios:
    - B-2: el contrato de `paymentMethodRule` es `{ruleId, percent, minGross, weekday}`, más rico que el del plan; se documenta en `06`.
    - B-3: F1.5 se prueba contra MySQL en el CI (`verify-cash-commerce` y `verify-abm`).
    - B-4: queda el atajo de "regla fija" para las pruebas viejas de cálculo.
    - B-7: el resumen previo dice el total a revertir; el detalle por medio llega con la respuesta.
  - **M-2 · `06` §4 desactualizado** (fila de anulación y rutas nuevas): va en el commit de `docs/tp1/` (D-44).

## Verificación (una sola vez, antes del commit)
- **Local:**
  - `npm run typecheck` OK;
  - `npm test`: API 121 pasan y 2 omitidos (los de MySQL), web 40;
  - `npm run build` OK;
  - `prisma validate` OK.
- **`indecia-test-db`:**
  - pasan los 5 `verify-*.mjs` y los 2 tests de MySQL;
  - la migración y `rollback.sql` funcionan de ida y vuelta.
- **Navegador (datos ficticios, `indecia_flow_ui_dev`):**
  - pantalla de reglas: desactivar con motivo;
  - venta de administración con fecha del jueves y motivo: la vista previa y la revisión muestran "Descuento por medio de pago: jueves 5 %"; total $1.900, entregó $5.000;
  - anulación de esa venta: "la caja devuelve $1.900 en efectivo".
  - Sin errores en el log de la API.

## Respuestas de Agus (08/11/2026)
Anotadas en `docs/changes/2026-11-tp2-fase-0/dudas.md`.
1. **S-1 / P-2 → D-46:** se acepta. Con fecha anterior se aplica la regla del día del comprobante (D-41): el tope manual de la vendedora (15 %) ya permite más, y aplicar otra regla generaría un faltante de caja falso. Control posterior en F3.9 (ventas con fecha anterior y descuentos manuales, por vendedora).
2. **P-1 → D-47:** se cierra en este PR. Revertir solo el cobro de un cliente sin cuenta corriente da 409 `CONSUMER_PAYMENT_NEEDS_CANCEL`, igual que el consumidor final. Test en `verify-cash-commerce`: el 409 no revierte nada y anular la venta revierte el cobro.
3. **P-3 → D-48:** la anulación no se bloquea por mes exportado; sus movimientos cuentan en el mes actual. Para F3.5: la exportación agrupa por la fecha de cada evento.
4. **P-4 → D-49:** se decide con cada parámetro nuevo; si hace falta, `minRole` en `Parameter` en esa migración.

**Verificación de P-1:** `npm run typecheck`; `npm test` (API 121 pasan y 2 omitidos, web 40); `verify-cash-commerce`, `verify-shared-shift` (revierte el cobro de un cliente con cuenta corriente) y `verify-abm` contra `indecia-test-db`.

**Revisión del ajuste P-1 (`revisor`):** aprobado, sin bloqueantes. Queda una pregunta baja para Agus: la verificación usa el `creditEnabled` **actual** del cliente, no el que tenía al vender. Si se le desactiva la cuenta, sus cobros se corrigen anulando la venta; si se le habilita después de una venta de contado, ese cobro se podría revertir aparte y la venta quedaría con saldo.
