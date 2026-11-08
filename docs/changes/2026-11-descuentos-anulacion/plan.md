# F1.4 + F1.5 · Descuentos (manual con tope y por medio de pago) y anulación de una venta pagada en un paso

> **Aprobado por Agus (08/11/2026), versión 2 con sus ajustes** (ver "Ajustes de Agus al aprobar"). Rama `tp2/f1-4-5-descuentos-anulacion`, que sale de `main`.
> Van juntas en un solo plan y un solo ciclo de revisión, como pide CLAUDE.md. Tocan dinero y permisos: lo revisan `revisor` y `seguridad`.
> Requisitos: RF-PRE-04, RN-PRE-01, RN-PRE-07, CA-PRE-01, RF-VEN-09, M-13 (`04`). Decisiones: D-5, D-6, D-30, D-36 (`saleDiscountPercent`), D-44 y las de Agus del 08/11, que pasan a `dudas.md` como D-40 a D-43.

## Decisiones de Agus (08/11)
- **D-40 · Tope inicial de la vendedora: 15 %.**
  - Aplica al descuento por renglón y al descuento a toda la venta.
  - Administración no tiene tope.
  - Siempre se pide motivo.
  - El tope se puede configurar.
- **D-41 · Día que cuenta para la regla del descuento por medio:** la **fecha del comprobante** (`businessDate`, día de la semana en Córdoba), también en una venta cargada con fecha anterior.
- **D-42 · Anular una venta pagada cuyo cobro también pagó otras ventas:** **se rechaza y se avisa.** Hay que revertir ese cobro a mano y después anular. El caso común (un cobro para una sola venta, o varios cobros solo de esa venta) se resuelve en un paso.
- **D-43 · Configuración en una pantalla de administración**, con motivo y auditoría de cada cambio.
- **D-30 · Ventas con fecha anterior (aceptada, va en F1.4 junto con D-41):**
  - vendedora: la fecha de hoy, o hasta 1 día atrás con motivo obligatorio;
  - administración: cualquier fecha (nunca futura), con motivo y `AuditEvent`;
  - si el mes ya se exportó al contador, se rechaza la fecha;
  - la venta sigue yendo al turno abierto actual, como hoy.

## Observaciones de Agus al revisar el plan (08/11)
1. D-30 dentro de F1.4 (abajo, "Fecha del comprobante").
2. Concurrencia de `verify-shared-shift`: 50 corridas antes de implementar (abajo, "Concurrencia").
3. El medio de pago entra en la vista previa y en el `quoteHash` (abajo, "Cotización y medio de pago").
4. Tests nuevos: anular una venta pagada con vuelto y el caso abusivo de la fecha (abajo, "Tests").
5. Respuestas a las preguntas del `revisor` (D-44): la documentación va en el commit de `docs/tp1/`; buscar por número no respeta el tope de un año; botón "Dejar a cuenta corriente". Los dos cambios de código van en un PR chico propio, **después** de este (abajo, "Cambio chico siguiente").

## Ajustes de Agus al aprobar (08/11)
1. **Sin reintento en `runOperation`.** El `verify-shared-shift` del repo registra el código de cada error (Prisma y MySQL), como la copia de prueba.
2. **Mes exportado:** solo la tabla `AccountantExport` y la validación (409 `SALE_MONTH_EXPORTED`). **Sin** el botón "Marcar mes como pasado al contador": la tabla la completa la exportación de F3.
3. **Test del borde exacto:** miércoles con $30.000 justos → sin descuento (D-5 dice "supera").
4. Las corridas con carga fueron en el contenedor `indecia-test-db` (127.0.0.1:3317), bases `indecia_flow_shift_dev`, `indecia_flow_cash_dev` e `indecia_flow_ui_dev`.

## Concurrencia (antes de implementar)
**Resultado (08/11), contra `indecia-test-db`:** una copia del script registró el error de cada solicitud fallida (`name`, `code` de Prisma y `meta` con el código de MySQL).
- **50 corridas seguidas:** 50 pasaron, 0 fallaron.
- **30 corridas más con carga** (3 en paralelo sobre `indecia_flow_shift_dev`, `indecia_flow_cash_dev` e `indecia_flow_ui_dev`, 10 cada una): 30 pasaron, 0 fallaron.
- **Errores registrados:** solo los que la prueba espera, `SHIFT_CLOSING` (2 por corrida) y el 400 de abrir sin el esperado (1 por corrida). **Ningún 1213, 1205 ni otro error de MySQL o de Prisma.**
- **Conclusión:** no se reprodujeron los 2 fallos de F1.3 (17 y 18 de 20 ventas), así que no hay código de error que clasificar. Aquellos fallos fueron con `npm test` y otros scripts corriendo a la vez, y la causa puede haber sido otra, por ejemplo el `maxWait` de 15 s de Prisma para empezar la transacción (`P2028`), que no es de MySQL.

**Decidido (Agus):** no se agrega el reintento sin evidencia. Mientras tanto, el `verify-shared-shift` del repo registra el código de cada error (el mismo registro de la copia de prueba), así un próximo fallo en CI o en local dice si fue 1213, 1205 u otra cosa. Si aparece 1213 o 1205, se agrega el reintento de abajo en un PR chico; si es otra cosa, se frena y se avisa.

**Reintento (solo si aparece 1213 o 1205):**
- en `runOperation`, alrededor de `db.$transaction`, hasta **3 intentos** con espera de 50, 150 y 400 ms más un desvío aleatorio;
- solo ante deadlock o lock wait timeout (Prisma `P2034`, o el 1213/1205 de MySQL en el error); cualquier otro error sale enseguida;
- **es seguro** porque la transacción entera se deshace y el reintento repite la misma `idempotencyKey`: si la primera ya se había confirmado, devuelve la respuesta guardada; si no, la hace una sola vez;
- test unitario: un doble de `db.$transaction` que falla dos veces con 1213 y después confirma (una sola operación), y uno que falla con otro código (sin reintento).

## F1.4 · Descuentos

### Datos (migración aditiva)
- **`Parameter`** (`05` `PARAMETRO`):
  - columnas: `key` (único), `value` (texto), `kind` (`PERCENT`/`DECIMAL`/…), `updatedAt`, `updatedById`;
  - semilla: `sale.manualDiscount.sellerMaxPercent = 15`;
  - las fases 2 y 3 la reutilizan para el colchón, el margen, la tolerancia del freezer, etc.
- **`PaymentMethodDiscountRule`:**
  - columnas: `id`, `weekdays` (conjunto 0 a 6), `percent`, `minGross` (monto mínimo, medido antes de otras promociones), `active`, auditoría de alta y cambios;
  - semilla D-5: jueves y viernes 5 % sin mínimo; miércoles 10 % si la compra supera $30.000.
  - Efectivo y transferencia cuentan como un mismo medio (D-5).
- **`CommercePolicy.cashDiscountPercent`** deja de usarse. Queda en la base para no borrar nada. Si hoy tiene un valor distinto de 0, la migración **no** lo convierte en regla: se lo muestro a Agus antes de desplegar.
- **`PriceAdjustment.reason`:** guarda el motivo real del descuento manual, en lugar del fijo "Mayor descuento elegible". En los descuentos automáticos guarda la fuente (lista, medio de pago).

### Fecha del comprobante (D-30)
- `SaleInput` suma `businessDateReason?` (3 a 255 caracteres). Es obligatorio cuando la fecha no es hoy.
- `saleBusinessDate(value, actor, today)` valida según el rol, leído de la base dentro de la transacción (igual que el resto de los permisos):
  - **vendedora:** hoy, o ayer con motivo. Más atrás → 403 `SALE_DATE_NOT_ALLOWED` ("Solo podés cargar ventas de hoy o de ayer");
  - **administración y superadmin:** cualquier fecha igual o anterior a hoy, con motivo;
  - futura → 400 `INVALID_SALE_DATE`, como hoy;
  - **mes exportado al contador** → 409 `SALE_MONTH_EXPORTED`.
- Se valida en la vista previa y otra vez al confirmar. "Hoy" y "ayer" son días comerciales de Córdoba (`businessDate()`).
- La fecha y su motivo entran en el `quoteHash`. La auditoría `sale.confirmed` suma `businessDateReason` cuando la fecha no es hoy, para los dos roles.
- **Mes exportado (decidido por Agus):** tabla `AccountantExport` (`month` único `AAAA-MM`, `exportedAt`, `exportedById`) y la validación desde ahora. La completa la exportación al contador de F3 (RF-VEN-10); hasta entonces queda vacía. Sin marca manual.

### Cotización y medio de pago
- Hoy el `quoteHash` ya incluye los medios de pago de la venta (`saleInputSnapshot`), así que cambiar el medio entre la vista previa y la confirmación ya da 409 `QUOTE_CHANGED`. Se mantiene y se hace explícito:
  - la vista previa responde `paymentGroup` (`CASH_OR_TRANSFER`, `OTHER` o `NONE` si todavía no hay medios) y `paymentMethodRule` (`{ruleId, percent, reason}` o `null`);
  - los dos entran en el `quoteHash`. Si entre la vista previa y la confirmación cambia el medio, o cambia o se desactiva la regla, el descuento cambia y se responde 409 `QUOTE_CHANGED` ("Los precios o condiciones cambiaron. Revisá la venta nuevamente.");
  - en la pantalla, la vista previa en vivo del carrito manda los medios ya elegidos; sin medios, muestra "Sin descuento por medio de pago todavía".

### Contrato
- `SaleInput` suma `discountReason?` (3 a 255 caracteres). Es **obligatorio** si hay `manualDiscountPercent` o `saleDiscountPercent` mayor que 0, y entra en el `quoteHash`.
- **Tope en el servidor, según el rol** (`08` §4.2: V ◐, A ✔, S ✔). Si la vendedora supera el tope, responde 403 `MANUAL_DISCOUNT_ABOVE_LIMIT` con el tope en el mensaje. Se valida en la vista previa y otra vez al confirmar, leyendo el rol de la base.
- **Reglas por medio:**
  - `GET /commerce/discount-rules` para A y S;
  - `POST`, `PATCH` y desactivar, con motivo y auditoría (desactivar en lugar de borrar: nada confirmado se borra).
- **Parámetros:**
  - `GET /admin/parameters` para A y S;
  - `PATCH /admin/parameters/:key` con motivo y auditoría del valor anterior y el nuevo, y validación por tipo.
- La vista previa informa qué regla por medio aplicó: `paymentMethodRule: {percent, reason}`.

### Lógica (`commerce/calculation.ts`)
1. **Día de la regla:** la fecha del comprobante (D-41).
2. **Monto que se compara con el mínimo:** la suma de cantidad × precio, **antes** de cualquier descuento (D-5).
3. **Porcentaje por medio:** el mayor entre las reglas activas de ese día cuyo mínimo se cumple. Entra como un candidato más por renglón, solo si toda la venta es efectivo o transferencia y lo aplicado cubre el total (RN-PRE-07, D-5, F1.3).
4. **Comparación por renglón:** lista, manual por renglón, manual a toda la venta y por medio. Se aplica el **mayor, sin acumular** (RN-PRE-01; CA-PRE-01 adaptado mientras no haya promociones). Las promociones llegan en F2.8 como otro candidato.
5. **Redondeo:** el total se redondea hacia abajo, igual que hoy.

### Pantallas
- **Ventas:**
  - campo "Motivo del descuento" cuando hay descuento manual;
  - aviso del tope para la vendedora antes de calcular;
  - en la revisión, "Descuento por medio: jueves 5 %".
- **Administración → "Descuentos y parámetros"** (solo A y S):
  - tabla de reglas (días, %, mínimo, activa), con alta, edición y desactivación con motivo;
  - tope de la vendedora;
  - umbral de la advertencia de vuelto (D-38), que hoy no tiene pantalla.
  - Sigue `DESIGN.md` y los componentes de `apps/web/src/ui/`.

## F1.5 · Anulación en un paso (M-13, D-6, D-42)

### Contrato
`POST /sales/:id/cancel`, el mismo de hoy (A y S, `sales.correct`):
- **Venta sin cobros vigentes:** se anula como hoy.
- **Venta pagada:** en **una transacción** revierte los cobros vigentes de esa venta y la anula. Cada reversión es igual a la de `reversePayment` (movimientos compensatorios, caja del turno actual o sin turno; en cierre se rechaza) y después se anula, con la compensación de stock.
- **Respuesta:** suma `reversedPayments[]`.
- **Se rechaza (409) si:**
  - algún cobro también pagó otra venta: `PAYMENT_SHARED_WITH_OTHER_SALES` (D-42), con un mensaje que dice qué cobro revertir a mano;
  - algún cobro ya tiene acreditaciones de Payway: `PAYMENT_ALREADY_SETTLED`, como hoy.

### Revertir solo el cobro
`POST /payments/:id/reverse` rechaza con 409 `CONSUMER_PAYMENT_NEEDS_CANCEL` cuando el cobro es de un **consumidor final** o, desde la respuesta de Agus a P-1 (D-47), de un **cliente sin cuenta corriente**. Ese cobro se corrige anulando la venta (M-13: una venta de contado no puede quedar con saldo).

### Implementación
Se extrae el núcleo de `reversePayment` (`commerce/corrections.ts`) a una función que recibe la transacción. La usan `reversePayment` y `cancelSale`, así no se duplica la lógica de dinero.

**Orden de bloqueo:** cuentas → turno → SKU → venta → cobros → cobrable. Es el de confirmar una venta y el de revertir un cobro (que bloquea el cobro antes que el cobrable), así no se cruzan. *(Ajustado al implementar: el plan decía "cobrables → cobros".)*

### Pantalla (Ventas, detalle)
- "Anular venta" para una venta pagada, con un resumen: "Se revierten N cobros por $X; la caja devuelve $Y en efectivo".
- Pide motivo.
- Se sacan los textos que piden "revertí primero sus cobros".

## Tests (desde los CA)
- **F1.4:**
  - CA-PRE-01: lista 10 %, manual 15 % y medio 5 % → 15 %.
  - Miércoles con $29.999, con **$30.000 justos (sin descuento: D-5 dice "supera")** y con $30.001 (antes de descuentos); jueves 5 %; lunes, nada.
  - Venta cargada un jueves con fecha de comprobante de un lunes → sin descuento (D-41).
  - Mixto efectivo + transferencia califica; con débito o QR, no.
  - Lo aplicado no cubre el total → no califica (F1.3).
  - Vendedora con 16 % por renglón o a toda la venta → 403; administración con 40 % → OK.
  - **D-30:** vendedora con fecha de hoy → OK; ayer sin motivo → 400; ayer con motivo → OK y auditado; anteayer → 403. Administración con una fecha de hace 3 meses y motivo → OK y auditado; sin motivo → 400. Fecha futura → 400. Mes marcado como exportado → 409, para los dos roles.
  - **Caso abusivo (D-30 + D-41):** la vendedora, un lunes, carga una venta con fecha del jueves anterior pagada en efectivo → 403 `SALE_DATE_NOT_ALLOWED`; no se registra nada ni se aplica el 5 % del jueves.
  - **Cotización:** vista previa en efectivo un jueves (5 %) y confirmación con débito → 409 `QUOTE_CHANGED`. Lo mismo si la regla se desactiva entre la vista previa y la confirmación.
  - Descuento manual sin motivo → 400.
  - El motivo queda en `PriceAdjustment` y en la auditoría.
  - Permisos de los endpoints de reglas y parámetros: V → 403. Validación de tipo y auditoría del valor anterior y el nuevo.
- **F1.5:**
  - Anular una venta pagada (efectivo y débito) compensa la caja, el ítem de Payway, el stock y el cobrable en una sola transacción, y el reintento no duplica.
  - **Anular una venta pagada con vuelto** (total $12.345, entregó $20.000, vuelto $7.655): la caja devuelve solo lo aplicado ($12.345); el esperado del turno baja $12.345 y no $20.000.
  - Una falla a mitad de camino no deja nada aplicado (prueba de reversión en MySQL).
  - Cobro compartido con otra venta → 409 y nada cambia.
  - Revertir solo el cobro de un consumidor final → 409.
  - Caja en cierre → 409.
- **Integración:** `verify-cash-commerce` (descuentos por día y anulación pagada) y `verify-shared-shift` (anular con la caja en cierre), contra el MySQL de prueba.
- **Navegador:** venta con descuento manual y motivo; pantalla de reglas; anulación pagada, en escritorio y celular.

## Cambio chico siguiente (PR propio, después de este; D-44)
- **Buscar por número de comprobante** no exige período ni respeta el tope de un año (D-36). Para que siga acotado: coincidencia exacta o por prefijo sobre el índice de `Sale.number`, con la paginación de siempre.
- **Botón "Dejar a cuenta corriente"** en `PaymentEditor`, cuando el único medio es efectivo y hay un cliente con cuenta corriente habilitada: muestra el importe aplicado para que quede saldo. Sin cliente habilitado, el botón no aparece.

## Despliegue (lo hace Agus)
1. Respaldo.
2. Revisar `CommercePolicy.cashDiscountPercent` actual.
3. Migración (tablas `Parameter`, `PaymentMethodDiscountRule` y `AccountantExport`, con sus semillas).
4. Código.
5. Revisar las reglas sembradas en la pantalla nueva.
6. Para volver atrás: `rollback.sql`. Las tablas nuevas se pueden quitar; el motivo en `PriceAdjustment` ya existía.

## Fuera de alcance
- Promociones y su motor (F2.8).
- Listas de precios con vigencia (F3.3).
- Reversión parcial de un cobro compartido: D-42 la descartó por ahora.
