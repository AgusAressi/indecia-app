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
  - **Revertir solo el cobro de un consumidor final:** 409 `CONSUMER_PAYMENT_NEEDS_CANCEL`.
- **D-45:** `verify-shared-shift` registra el código de Prisma y el de MySQL de cada error inesperado. No se agregó reintento.

## Revisiones
- **`seguridad`:** sin bloqueantes.
  - Aplicado:
    - S-2: aviso "No escribas datos del cliente ni de salud" en los dos motivos;
    - S-3: el motivo manual se audita siempre que se pidió, aunque gane otro descuento;
    - S-4: la fecha se valida una sola vez por confirmación;
    - S-5: un parámetro corrupto da 503 `CONFIG_INVALID`;
    - S-6: `rollback.sql` corta con un error si `AccountantExport` tiene meses.
  - **S-1, pendiente de Agus:** ver "Preguntas abiertas".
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

## Preguntas abiertas para Agus
1. **S-1 / P-2 (dinero):** la vendedora puede cargar una venta con fecha de **ayer** (con motivo) y llevarse la regla de ayer. Por ejemplo, un jueves carga con fecha del miércoles y obtiene el 10 % en lugar del 5 %. Queda auditado. Opciones:
   - (a) aceptarlo;
   - (b) con fecha anterior, que se aplique la menor de las reglas entre el día del comprobante y hoy;
   - (c) con fecha anterior, que se aplique la regla del día de carga.
2. **P-1 (M-13):** ¿se puede revertir solo el cobro de un cliente **sin cuenta corriente**? `04` M-13 dice que no; `03` y el plan hablan solo del consumidor final. Hoy se permite.
3. **P-3:** ¿el mes pasado al contador también bloquea **anular** una venta de ese mes?
4. **P-4:** cuando haya más parámetros (fases 2 y 3), ¿cuáles quedan solo para superadmin?
