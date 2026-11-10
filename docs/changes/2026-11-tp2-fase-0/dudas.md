# TP2 · Fase 0 · Dudas y decisiones

> Respuestas de Agus del 07/11/2026. Lo marcado **pendiente** se decide en la fase que se indica.

## Fase 1

| # | Duda | Decisión |
|---|---|---|
| D-1 | RF-CAJ-04/05, RF-COB-03, el tope de RF-PRE-04, M-13 y el email sin consentimiento cambiaban el prototipo y no figuraban en la tabla de cambios de `03` | Se agregan a la tabla (hecho en `03` v1.18) y entran en la Fase 1 |
| D-2 | ¿Una caja menor o varias? ¿Estado "en cierre"? | **Una sola caja menor.** El estado "en cierre" va: mientras se cuenta, se rechaza el efectivo (RT-29) |
| D-3 | Con turno compartido, ¿quién cierra y cómo corrige la administración? | Cierra quien termina su turno, y queda registrado. La administración corrige con auditoría **sin** necesitar un turno propio abierto |
| D-4 | Convenciones de `06` §4.1 contra el prototipo: idempotencia en el cuerpo, 400 contra 422, `quoteHash` contra `total_visto`, 409 sin el total nuevo | **Se mantienen las del prototipo.** Hay que corregir `06` (ver "Pendiente de llevar al diseño") |
| D-5 | Descuento por medio de pago | Solo efectivo y transferencia, que cuentan como **un mismo medio**: un pago mixto entre esos dos califica; con tarjeta o QR, no. Reglas actuales: **jueves y viernes 5 %; miércoles 10 % si la compra supera $30.000** (monto antes de otras promociones); el resto de los días, sin descuento. **Configurables** (días, %, monto mínimo), no fijos en el código. Compiten por renglón (RN-PRE-01) |
| D-6 | ¿Anular una venta pagada en uno o dos pasos? | **Un paso** (M-13). No se revierte solo el cobro de un consumidor final |
| D-7 | Vuelto: ¿se guarda el efectivo entregado? | **Sí, se guarda** |

## Fase 2

| # | Duda | Decisión |
|---|---|---|
| D-8 | Stock inicial (`sourceStock` + movimientos) | Lotes de apertura "desconocidos", con ensayo en `*_dev`, **conciliación de totales antes y después (mostrársela a Agus)** y migración inversa |
| D-9 | Tipo de vencimiento inicial por categoría | "Normal" por defecto. Vencimiento corto: panificados, lácteos y frescos. **Agus lo confirma con la dueña antes de la Fase 2** |
| D-10 | La tabla de `03` decía que el prototipo sugería el lote | Corregido en `03` v1.17 (`a1c43dd`) |
| D-11 | Vincular una recepción a un pedido en la tanda 1 | En la tanda 1 alcanza con la recepción sin pedido y el vínculo a factura. **El vínculo a pedido pasa a la tanda 2** |
| D-12 | Pasar RF-VTO-02, RF-VTO-08 y RF-COM-08 a la Fase 2 | Sí |
| D-14 | Permisos de "cargar costo pendiente" y "corregir fecha de lote" | Administración y Superadmin en las dos |
| D-15 | Deduplicación de tareas | Una por tipo y por día, más `TaskLot` único por (lote, tipo) |
| D-16 | Costo de la baja por merma | Costo de la recepción del lote. Si el stock es migrado, `sourceCost`. Si el costo está pendiente, la baja queda "costo pendiente" y se completa al cargarlo |
| D-17 | Ajuste por conteo con varios lotes | Faltante: primero el balde sin lote y después FEFO. Sobrante: va a un lote desconocido |

## Fase 3

| # | Duda | Decisión |
|---|---|---|
| D-13 | El historial de ventas solo tiene cabeceras | Agus revisa si Loguisoft exporta renglones. No bloquea la tanda 1 |
| D-18 | Ticket por email | Se manda si el cliente lo pide en el momento o si tiene consentimiento de mensajes (se implementa en F1.6) |
| D-19 | "Saldo solo al cobrar" y lo que ve la vendedora en `/people` | `/collections` se limita al cobro en curso y queda auditado. **Pendiente (Fase 3):** qué ve la vendedora en `/people` |
| D-20 | Anonimizar frente a la auditoría de solo altas; campos extra de `Person` | La auditoría **nunca guarda valores personales**. **Pendiente (Fase 3):** los campos extra de `Person` |
| D-21 | Listas con recargo (por ejemplo, crédito en 3 cuotas con 10 %) | **Pendiente (Fase 3)** |
| D-22 | Librería para escanear con la cámara | La elige la IA y se prueba en iPhone y Android |
| D-23 | Procedimiento de la migración real | CLI más un acta de aprobación de saldos firmada por la dueña. **La corrida real la hace Agus** |
| D-24 | Seguridad: `08` contra el código | Se confirma `08` §4.3: 30 min de inactividad, 12 h como máximo, bloqueo tras 5 intentos fallidos. Los usuarios se desactivan y se quita `DELETE /admin/users`. La vendedora puede crear la ficha básica de un cliente |
| D-25 | ¿"Vegano" es una etiqueta sensible? | Sí, se trata como sensible |
| D-26 | Para F3.8: con el turno compartido (F1.2), al confirmar el cierre, ¿a quién se le cierra la sesión (`08` §4.3, CP-SEG-05): a quien confirma o a quien lo empezó? | **Pendiente (F3.8)** |
| D-27 | Al abrir el turno, ¿quien abre ve el efectivo esperado antes de contar? (lo planteó `seguridad` en F1.2) | **Conteo a ciegas** (cambia RF-CAJ-05): se carga lo contado y recién después se ven el esperado y la diferencia. Se puede **recontar**, y cada conteo declarado queda auditado con autor y hora. Se implementa como ajuste de F1.2 |
| D-28 | ¿Las diferencias de apertura van a un informe? | **Sí**, en un informe de diferencias de caja de la Fase 3 (F3.9), junto con las de cierre |
| D-29 | Para F3.1: hoy el ticket por correo se envía **automáticamente** al email del cliente al confirmar la venta (`commerce/store.ts`, `ticket-mail.ts`). Eso va contra D-18: solo a pedido o con consentimiento | **Queda apagado** (`TICKET_EMAIL_ENABLED=false`; el envío solo se activa con `'true'`) hasta ajustarlo en F3.1. Para encenderlo, F3.1 también resuelve: la cola deja `PENDING` cada venta con cliente aunque el envío esté apagado (al encenderlo saldría todo lo acumulado), y cualquier rol puede escribir el destinatario a mano |
| D-30 | ¿La vendedora puede cargar ventas con fecha anterior? ¿A qué turno van? Hoy, cualquier rol (también la vendedora) puede elegir cualquier fecha igual o anterior a hoy, sin límite hacia atrás (`saleBusinessDate` en `commerce/calculation.ts`). El stock y el cobro se registran en el **turno abierto actual**: el efectivo entra en la caja de hoy, y la venta lleva la fecha comercial elegida. Una fecha de un mes ya cerrado cambia los totales de ese mes, incluida la exportación al contador | **Aceptada (Agus, 08/11), va en F1.4** junto con D-41, porque el descuento por medio usa la fecha del comprobante. **Vendedora:** la fecha de hoy, o hasta 1 día atrás con motivo obligatorio. **Administración:** cualquier fecha (nunca futura), con motivo y `AuditEvent`. **Mes ya exportado al contador:** se rechaza la fecha. La venta sigue yendo al turno abierto actual (stock y cobro), con la fecha comercial elegida. **Mes exportado:** tabla `AccountantExport` (un registro por mes) que completa la exportación al contador de F3 (RF-VEN-10); hasta entonces queda vacía y la validación ya la consulta (409 `SALE_MONTH_EXPORTED`). **Sin marca manual** (Agus, 08/11) |
| D-31 | El repo tuvo cifras reales del histórico de Loguisoft y el correo del negocio en la documentación (revisión del PR #3). ¿Se reescribe el historial? | **No**: se quitaron con un commit (`65e0c2e`). El repo es privado y solo acceden Mati y Agus. **Si el repo se comparte fuera del equipo (por ejemplo, en la entrega del TP2), se entrega una copia sin historial** |
| D-32 | Anonimización (`08` §2.2, CP-SEG-12): ¿alcanza también las copias del nombre fuera de `Person`? | **Sí.** En F3 también se reemplaza el nombre en el ticket guardado (`SaleTicket.payload`), en la cola de correo (`TicketEmail.recipient`) y en el histórico (`HistoricalSale.customerName`), con auditoría |
| D-33 | ¿La vendedora puede ver el total a cuenta corriente de sus ventas del día (`summary.pendingTotal`, "A cuenta corriente" del ticket)? | **Sí**, solo el de sus propias ventas del día |
| D-34 | Los tickets nuevos arrancaban en `0001-00000001`, el mismo punto de venta que Loguisoft | **Punto de venta nuevo: 0002**, para no repetir números de Loguisoft. Va en el cambio chico de consultas después de F1.3 |
| D-35 | Correo real del negocio en `apps/api/.env.example` | Se cambió por uno de ejemplo (`65e0c2e`) |
| D-36 | Otros hallazgos de la revisión del PR #3 | De acuerdo con la ubicación: la cola de correo y el destinatario a mano, en F3.1 (D-29); el descuento a toda la venta sin tope (`saleDiscountPercent`), en F1.4 (también se limita ese); el tope de consultas de `/sales` con rango obligatorio para administración (hasta un año) y el índice `Sale(businessDate, id)`, **como cambio chico después de F1.3**, junto con D-34 |
| D-37 | F1.3: si se carga solo "Entregó" en efectivo y no alcanza, ¿queda la diferencia como deuda? | **No.** Con solo "Entregó", lo entregado tiene que cubrir lo que falta; si no alcanza, no se confirma y se muestra cuánto falta (`TENDERED_INSUFFICIENT`). La deuda solo se genera eligiendo cuenta corriente, con su importe |
| D-38 | F1.3: ¿tope para lo entregado? | **Sin tope fijo.** La revisión advierte "Entregó $X, vuelto $Y, ¿es correcto?" cuando el vuelto supera 5 veces lo aplicado. El umbral es configurable (`CommercePolicy.changeWarningMultiple`, `PATCH /commerce/policy/change-warning`, solo administración, con motivo y auditoría) |
| D-39 | F1.3: entregado vacío, ¿se guarda igual al importe o vacío? | **Vacío (NULL)**, para distinguir "pagó justo" de "no se registró". El ticket no muestra vuelto en ese caso |
| D-40 | F1.4: tope del descuento manual de la vendedora | **15 %**, por renglón y a toda la venta; configurable (`Parameter` `sale.manualDiscount.sellerMaxPercent`). Administración sin tope. Siempre con motivo |
| D-41 | F1.4: ¿qué día cuenta para la regla del descuento por medio? | La **fecha del comprobante** (`businessDate`, día de la semana en Córdoba), también en una venta con fecha anterior (acotada por D-30) |
| D-42 | F1.5: anular una venta pagada cuyo cobro también pagó otras ventas | **Se rechaza y se avisa** (409 `PAYMENT_SHARED_WITH_OTHER_SALES`): se revierte ese cobro a mano y después se anula |
| D-43 | F1.4: ¿dónde se configuran las reglas por medio y el tope? | En una **pantalla de administración** ("Descuentos y parámetros"), con motivo y auditoría de cada cambio |
| D-45 | F1.4: ¿reintento automático en `runOperation` ante deadlock? | **No**, sin evidencia: 80 corridas de `verify-shared-shift` sin 1213 ni 1205. El script registra el código de cada error; si aparece 1213 o 1205, se agrega en un PR chico |
| D-44 | Preguntas del `revisor` al cerrar D-34/D-36 y F1.3: (1) ¿D-34 y D-36 van al diseño? (2) ¿La búsqueda por número de comprobante respeta el tope de un año? (3) Con un único efectivo, la pantalla no muestra el importe: ¿cómo se deja saldo a cuenta corriente? | (1) **Sí, en el commit de documentación de `docs/tp1/`**, con el resto de "Pendiente de llevar al diseño". (2) **No:** buscar por número no exige período ni respeta el tope de un año de D-36. (3) **Botón "Dejar a cuenta corriente"** en lugar de mostrar siempre el importe |
| D-46 | F1.4 (S-1 de `seguridad`): con fecha de ayer, ¿la vendedora se lleva la regla de ese día? (un jueves carga con fecha del miércoles y obtiene 10 % en lugar de 5 %) | **Se acepta así (Agus, 08/11):** con fecha anterior se aplica la regla del día del comprobante (D-41). El tope manual de la vendedora (15 %, D-40) ya permite más que el 10 %, así que no suma riesgo; y en el caso legítimo el cliente ya pagó con la regla de ese día: aplicar otra generaría un faltante de caja falso. **Control posterior en F3.9:** el informe lista las ventas con fecha anterior y los descuentos manuales, por vendedora |
| D-47 | F1.5 (P-1): ¿se puede revertir solo el cobro de un cliente **sin cuenta corriente**? | **No (Agus, 08/11), como dice `04` M-13:** 409 `CONSUMER_PAYMENT_NEEDS_CANCEL`, igual que el consumidor final; se corrige anulando la venta. Solo se revierte aparte el cobro de un cliente con cuenta corriente (`creditEnabled`) |
| D-48 | F1.5 (P-3): ¿el mes pasado al contador bloquea **anular** una venta de ese mes? | **No (Agus, 08/11):** los movimientos de la anulación van con la fecha de hoy y cuentan en el mes actual. **Para F3.5:** la exportación agrupa por la fecha de cada evento (venta o anulación), no por el estado actual de la venta |
| D-49 | F1.4 (P-4): ¿qué parámetros quedan solo para superadmin? | **Se decide con cada parámetro nuevo (Agus, 08/11).** Cuando haga falta, se agrega `minRole` a `Parameter` en la migración de ese parámetro. Hoy los dos parámetros los cambia administración |
| D-50 | Al revertir solo un cobro (D-47), ¿se mira la cuenta corriente del cliente de hoy o la que tenía al vender? | **La de hoy (Agus, 08/11):** el saldo se crea al revertir, y en ese momento el cliente tiene que tener crédito habilitado |
| D-51 | Revertir solo el cobro de una venta con descuento por medio de pago (D-5) la deja a cuenta corriente con el precio de efectivo | **Se rechaza (Agus, 08/11):** 409 `PAYMENT_METHOD_DISCOUNT_NEEDS_CANCEL` si alguna venta pagada por el cobro tiene un ajuste por medio de pago (`CASH_POLICY`, también el descuento fijo del prototipo). Se corrige anulando la venta. El control corre antes de bloquear nada, como el de P-1 |
| D-52 | D-44 (obs. 7 del `revisor`): sin período, ¿la búsqueda exacta por número respeta los filtros de cliente, vendedor o estado que hayan quedado cargados? | **No, los ignora (Agus, 08/11)**, y la pantalla avisa cuáles ignoró y los muestra desactivados mientras el número esté completo, sin borrar lo cargado (09/11). Vale también para el histórico, cuyo único punto de venta es 0001 (confirmado por Agus). El alcance por rol del servidor se mantiene siempre: la vendedora sigue viendo solo lo suyo de hoy, con sus filtros |
| D-53 | Pool de conexiones: ¿se cambia `database.ts` (5 conexiones, 10 s de espera) por los 503 de `verify-shared-shift` con 20 ventas simultáneas? | **No se cambia (Agus, 10/11).** Medición de 5 rondas de 20 ventas, por venta: espera de conexión 3,6 s (p95 8,6 s; 57 %), bloqueo de `User` 1,5 s (24 %), bloqueo de cuentas 0,5 s (8 %), bloqueo del turno 0,02 s, trabajo propio 0,6 s. Subir el pool no acelera, porque la caja serializa las ventas (unos 0,6 s cada una). Subir la espera cambia un 503 que se puede reintentar por una pantalla trabada hasta 12 s. Con 2 personas, la espera es de alrededor de 1 s. El reintento con la misma clave cubre el caso raro. El bloqueo compartido de `User` queda como opción futura, sin tocar, porque toca permisos. Detalle en `changes/2026-11-pool-confirmacion/review.md` |

## Pendiente de llevar al diseño (`docs/tp1/`)
Lo decide y edita Agus. Queda anotado para no perderlo:
- **`06` §4.1 (D-4):** documentar las convenciones del prototipo: `idempotencyKey` en el cuerpo, 400/409 con `{code, message}`, `quoteHash` en lugar de `total_visto` y 409 `QUOTE_CHANGED` sin el total nuevo.
- **`06` §4 (F1.1):** cada renglón de la consulta de ventas (`GET /sales`, `GET /sales/:id`) suma `discountAmount` (cantidad × precio − neto), y los importes salen en notación fija. Sirve para mostrar 2 decimales que cierran con el total.
- **`06` §4 (F1.2):** rutas `POST /cash/shifts/{id}/closing` (empezar cierre) y `POST /cash/shifts/{id}/closing/cancel`; `GET /cash/shifts/current` devuelve el turno de la caja (no el del usuario) y, sin turno, solo la caja (D-27: nunca el esperado); `POST /cash/shifts/opening-count` declara lo contado y devuelve el esperado y la diferencia; `POST /cash/shifts` exige el esperado visto y el último conteo declarado; `shiftId` opcional en las correcciones de administración (devolución de cobro, corrección de turno, pago a proveedor).
- **`04` M-14 (F1.2):** sin turno abierto, la compensación de administración queda en la caja sin turno (decisión de Agus); el `CashAdjustment` referencia el turno corregido.
- **`08` §4.2 (F1.2):** fila "Cancelar o confirmar un cierre que empezó otra persona: A S"; la vendedora cancela o confirma solo el cierre que empezó ella.
- **`05` TURNO (F1.2):** agregar `cierre_iniciado_por` / `cierre_iniciado_en` (estado en cierre) y `confirmado_por`; la diferencia de apertura se registra como ajuste de caja con su movimiento **sin turno**, para que el esperado del turno no la cuente dos veces.
- **`03` RF-CAJ-05 y su CA (D-27):** conteo a ciegas al abrir: el esperado se muestra después de cargar lo contado; el recuento se permite y cada conteo queda auditado.
- **`03` §9 (D-28):** informe de diferencias de caja (apertura y cierre) en la Fase 3.
- **`03` §9 y `06` §4 (D-11):** la tanda 1 de RF-COM-07 y RF-COM-08 cubre la recepción sin pedido y el vínculo a factura. El vínculo a pedido, la sugerencia y los pedidos van en la tanda 2.
- **`03` RN-PRE-07 y `05` (D-5):** las reglas de descuento por medio, con día, % y monto mínimo, y efectivo y transferencia como un solo medio.
- **`05` (D-7):** columna del efectivo entregado en el componente de pago (`tenderedAmount`, F1.3).
- **`03` RF-COB-03 y `04` flujo de venta (D-37, D-38, D-39):** con solo "Entregó", lo entregado cubre lo que falta; advertencia de vuelto mayor que N veces lo aplicado (N configurable, 5 por defecto); entregado vacío = NULL.
- **`06` §4.4 (F1.3):** cada medio lleva `amount` (lo aplicado) y, en efectivo, `tendered` (lo entregado), en lugar de solo `entregado`; un único efectivo sin `amount` aplica lo que falta. La respuesta suma `change` por medio y total. Así funciona el pago mixto.
- **`08` §4.2 (D-14):** filas para "cargar costo pendiente" y "corregir fecha de lote" (Administración y Superadmin).
- **`06` §4 `GET /sales` (D-44):** sin `from`/`to`, administración busca solo un comprobante completo, con coincidencia exacta, ignorando los demás filtros y avisando cuáles (D-52); el número se normaliza (`1234`, `2-1234` y `0002-00001234` son el mismo). `03`: botón "Dejar a cuenta corriente" (lo aplicado lo indica la vendedora; con saldo no corresponde el descuento por medio de pago). Texto de D-42: "otras ventas o saldos iniciales".
- **`04` M-13 (D-47, D-50, D-51):** revertir solo un cobro (Pagada → ConSaldo) exige que el cliente tenga cuenta corriente **al revertir** y que la venta no tenga descuento por medio de pago; si no, se anula la venta.
- **`03` RF-CLI-02 y D-022 (D-25):** "vegano" pasa a sensible.
- **`docs/23` y `docs/24` (prototipo):** quedan desactualizados en turno por responsable, apertura bloqueante, anulación en dos pasos y borrado de usuarios. Manda `docs/tp1/`.
