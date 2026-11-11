# TP2 · Fase 0 · Plan por funcionalidad (tanda 1)

> Aprobado por Agus el 07/11/2026, con las respuestas de `dudas.md`. Brechas en `analisis-brechas.md`.

## Reglas para todas las funcionalidades
- Cada funcionalidad tiene su rama, su PR y su carpeta `docs/changes/2026-11-<tema>/` (`plan.md` al empezar, `review.md` al cerrar). El plan de cada una se aprueba antes de escribir código.
- El flujo es el de CLAUDE.md: contrato → `datos-migraciones` → `backend` + tests → `frontend` → `qa-ux` → `revisor`. Se suma `seguridad` cuando la funcionalidad toca permisos, dinero o datos personales. Cierra `documentador`.
- **Contratos:** se mantienen las convenciones del prototipo (D-4). La idempotencia va en `idempotencyKey`, dentro del cuerpo. La revisión de precio va con `quoteHash` y 409. Las rutas son en inglés. De `06` §4 se toman la forma, los roles y las reglas.
- Las migraciones son aditivas y se revisan antes de aplicarse. Toda confirmación nueva pasa por `runOperation` (`treasury/operation.ts`). Cada CA lleva su test con `node --test`.
- Si una funcionalidad toca datos ya cargados, primero va el plan de reversión.

## Fase 1 · Cambios al prototipo que no dependen de lotes
La tabla de `03` se amplió con D-1. RF-VTO-02, RF-VTO-08 y RF-COM-08 pasan a la Fase 2 porque necesitan el modelo de lote (D-12).

### F1.1 Redondeo hacia abajo (RF-VEN-04, RN-VEN-01) · *sin dependencias*
- **Contrato:** sin cambios.
- **Datos:** ninguno. Las ventas confirmadas no se tocan (RN-PRE-02).
- **Lógica:** `ROUND_DOWN` en `commerce/calculation.ts` y en `web/features/sales/newSale.ts`.
- **Tests:** CA-VEN-04 y los ajustes de `commerce.test.ts`.
- **Revisa:** `revisor` + `seguridad` (dinero).

### F1.2 Turno compartido de la caja menor (RF-CAJ-04, RF-CAJ-05, M-14; D-2, D-3)
- **Contrato:**
  - `POST /cash/shifts` agrega el motivo de la diferencia de apertura.
  - La venta, el cobro y el pago con caja menor usan el turno abierto de la caja, no el de cada usuario.
  - Se agrega la operación "empezar cierre" (estado en cierre).
- **Datos:**
  - `Shift`: fondo esperado, motivo de la diferencia de apertura y estado `CLOSING`.
  - `AccountMovement.authorId`, para registrar quién cobró.
- **Lógica:**
  - Hay una sola caja menor.
  - En cierre se rechaza el efectivo (RT-29).
  - Cierra quien termina su turno, y queda registrado.
  - La administración corrige con auditoría, sin necesitar turno propio.
  - Una diferencia de apertura se registra como `CashAdjustment`.
- **Tests:**
  - CAJ-01 a CAJ-04.
  - La dueña vende en el turno abierto y queda como autora.
  - Diferencia de apertura con motivo.
  - Efectivo rechazado en cierre.
  - Corrección de la administración sin turno propio.
  - Concurrencia.
- **Revisa:** `revisor` + `seguridad`.

### F1.3 Vuelto (RF-COB-03; D-7)
- **Contrato:** el componente en efectivo agrega `tendered`, y la respuesta agrega `change`.
- **Datos:** `PaymentComponent.tenderedAmount` (se guarda).
- **Lógica:** a la caja entra solo lo aplicado.
- **Tests:**
  - Se entregan 20.000 para 12.345: vuelto de 7.655 y la caja suma 12.345.
  - Un reintento con la misma clave devuelve el mismo vuelto.
  - Si lo entregado no alcanza, devuelve 400.

### F1.4 Descuento manual con tope y descuento por medio de pago (RF-PRE-04, RN-PRE-07; D-5)
- **Datos:**
  - Tabla `Parameter` (`05:391`), que reutilizan las fases 2 y 3. Guarda el tope del descuento manual de la vendedora.
  - Reglas de descuento por medio, configurables: días de la semana, porcentaje y monto mínimo. Reemplazan al `CommercePolicy.cashDiscountPercent` único.
  - `PriceAdjustment.reason` pasa a guardar el motivo real.
- **Lógica:**
  - Efectivo y transferencia cuentan como un mismo medio. Un pago mixto entre esos dos califica; si hay tarjeta o QR, no.
  - El monto mínimo se mide antes de otras promociones.
  - Compite por renglón con el resto de los descuentos (RN-PRE-01).
  - El tope del descuento manual se valida en el servidor según el rol.
- **Datos iniciales (D-5):** jueves y viernes 5 %; miércoles 10 % si la compra supera $30.000; el resto de los días, sin descuento.
- **Tests:**
  - CA-PRE-01, adaptado mientras no haya promociones.
  - Miércoles con $29.999 / $30.001.
  - Pago mixto con tarjeta.
  - La vendedora por encima del tope recibe un error.
  - El motivo queda en la auditoría.
- **Revisa:** `revisor` + `seguridad`.

### F1.5 Anular una venta pagada en un paso (M-13; D-6)
- **Contrato:** `POST /sales/:id/cancel` revierte los cobros vigentes y anula, todo en una transacción.
- **Lógica:** no se puede revertir solo el cobro de una venta a consumidor final.
- **Tests:**
  - Anular una venta pagada compensa la caja, el stock y el cobrable.
  - Una falla a mitad de camino no deja nada aplicado.
  - Revertir solo el cobro a consumidor final se rechaza.
- **Revisa:** `revisor` + `seguridad`.

### F1.6 Ticket por email a pedido o con consentimiento (RF-CLI-10 parcial; D-18)
- **Contrato:** la venta agrega `sendTicketEmail`, que se marca cuando el cliente lo pide en ese momento.
- **Datos:** `Customer.messagingConsent` y `messagingConsentAt`. Son aditivos; la ficha completa llega en F3.1.
- **Lógica:** el ticket se encola solo si el cliente lo pidió en ese momento o si tiene consentimiento.
- **Tests:** sin pedido y sin consentimiento no se encola; con cualquiera de los dos, sí.

## Fase 2 · Vencimientos

### F2.1 Tipo de vencimiento y umbrales (RF-VTO-01, RF-VTO-03, RN-VTO-02; D-9)
- **Datos:**
  - En categoría: tipo de vencimiento (obligatorio), umbral y % de promoción.
  - En producto: tipo de vencimiento (nulo = hereda) y umbral.
  - El umbral general se guarda en `Parameter`.
  - Valores iniciales: "normal" por defecto; vencimiento corto para panificados, lácteos y frescos (lo confirma la dueña).
- **Tests:** RN-VTO-02 y CA-VTO-03.

### F2.2 Recepción según el TP1, también para la vendedora (RF-VTO-02, RF-COM-08, RN-COM-04, M-06, M-11; D-11, D-14)
- **Contrato:**
  - La vendedora puede recibir mercadería, sin costo.
  - Error si falta la fecha o si ya pasó.
  - Operación nueva "cargar costo pendiente" (Administración y Superadmin).
- **Datos:**
  - `Lot`: fecha de recepción, código interno `INT-…`, origen como enum y estado de acción.
  - Recepción pendiente de costo cuando `unitCost` es nulo.
- **Permisos:** `receipts.write` (Vendedora, Administración y Superadmin) y `receipts.cost` (Administración y Superadmin). El DTO depende del rol.
- **Tests:** CA-VTO-02a/b/c, CA-COM-08, CP-SEG-01 y lote interno.
- **Revisa:** `revisor` + `seguridad`.

### F2.3 Stock por lote y FEFO (RF-VTO-08, RF-VTO-09, RN-VTO-01, RN-VTO-03, M-03; D-8)
- **Datos:**
  - `StockMovement`: clase, advertencia y autor.
  - Migración de datos: un lote de apertura "desconocido" por cada SKU con `sourceStock` distinto de 0; desde ahí `sourceStock` deja de sumarse.
- **Plan de reversión:**
  - Ensayo en `*_dev`.
  - **Conciliación de totales antes y después**, que se le muestra a Agus.
  - Migración inversa y respaldo.
- **Lógica:** asignación FEFO dentro de la transacción de venta. La anulación devuelve las unidades al mismo lote.
- **Tests:**
  - CA-VTO-08 y CA-VTO-09.
  - Los lotes sin fecha salen primero.
  - El faltante sale sin lote.
  - La anulación devuelve al lote.
  - Concurrencia.

### F2.4 Tareas y revisión diaria (RF-TAR-01, RF-VTO-06, M-02; D-15)
- **Contrato:** `GET /tasks`, `POST /tasks` y `POST /tasks/:id/done`.
- **Datos:** `Task` (con clave de deduplicación única), `TaskLot` único por (lote, tipo) y `ScheduledRun`.
- **Lógica:**
  - Se ejecuta a las 6:00 dentro del proceso de Node y se recupera al arrancar.
  - Es idempotente.
  - Las acciones automáticas quedan auditadas con el actor "sistema".
- **Tests:**
  - CA-VTO-06 y CA-TAR-01.
  - Repetir la ejecución no duplica tareas.
  - Recuperación después de un día caído.

### F2.5 ABM de vencimientos y calendario (RF-VTO-04, RF-VTO-05, RN-VTO-04; D-14)
- **Contrato:** `GET /lots` (sin costos para la vendedora) y `PATCH /lots/:id/expiry` (Administración y Superadmin, con motivo y auditoría).
- **Lógica:** el estado M-01 se calcula; los estados de freezer quedan para la tanda 2.
- **Tests:**
  - CA-VTO-03.
  - Desconocido no cuenta como vencido.
  - Corregir sin motivo da error.

### F2.6 Baja por merma, informe y ajuste por conteo (RF-VTO-10, RF-VTO-15; D-16, D-17)
- **Costo de la baja:**
  - Se toma de la recepción del lote.
  - Si el stock es migrado, se usa `sourceCost`.
  - Si el costo está pendiente, la baja queda en "costo pendiente" y se completa cuando se carga.
- **Ajuste por conteo:**
  - Un faltante se descuenta primero del balde sin lote y después por FEFO.
  - Un sobrante va a un lote desconocido.
- **Tests:**
  - CA-VTO-10 y CA-VTO-15.
  - La vendedora no recibe el costo.
  - Una baja con costo pendiente se completa al cargarlo.
- **Revisa:** `revisor` + `seguridad`.

### F2.7 Recorrida guiada desde el celular (RF-VTO-11)
- Lotes desconocidos agrupados por categoría crítica. Al cargar la fecha cambia el estado.
- No se acepta una fecha pasada.

### F2.8 Motor de promociones y promoción por vencimiento (RF-PRE-02, RF-PRE-03, RF-VTO-07, M-04)
- **Alcance:** ABM de promociones y decisión sobre la promoción sugerida (Administración y Superadmin).
- **Lógica:** la promoción compite por renglón con los demás descuentos. La promoción por vencimiento termina cuando se agota el lote o cuando vence. Si el precio queda bajo costo, avisa.
- **Tests:** CA-PRE-01 completo, CA-PRE-03, CA-VTO-07, 2x1 y segunda unidad con cantidades impares.

## Fase 3 · Resto de la tanda 1

### F3.1 Clientes: cuenta corriente, DNI y ficha (RF-CLI-05, 08, 09, 10, 11; RN-CLI-04; D-24)
- DNI `@unique`: antes se detectan los duplicados en `*_dev`.
- Cuenta corriente: suspendida y límite de deuda.
- Consentimiento de mensajes en la ficha.
- Búsqueda por DNI desde la venta.
- **La vendedora puede crear la ficha básica.**
- Queda abierto qué ve la vendedora en `/people` (D-19).
- **Tarea (Agus, 10/11/2026):** la auditoría `person.contacts.updated` guarda correo, teléfono y documento completos; revisarla con la anonimización (CP-SEG-12).
- **Tests:** CA-CLI-09, cuenta suspendida y DNI duplicado.

### F3.2 Etiquetas de preferencia con consentimiento (RF-CLI-01, 02, 07; D-022; D-19, D-20, D-25)
- Hay etiquetas sensibles, y vegano cuenta como sensible.
- Se ve la sección de preferencias sin importes.
- `/collections` se limita al cobro en curso y queda auditado.
- La auditoría **nunca** guarda valores personales.
- Se borran con un clic o al anonimizar.
- Los campos extra de `Person` se revisan acá.
- **Revisa:** `revisor` + `seguridad`.

### F3.3 Listas de precios con vigencia (RF-PRE-01; D-21 a decidir)

### F3.4 Producto–proveedor, precio manual y etiquetas A4 (RF-COM-01, RF-PRE-09, RF-PRE-07, RF-ETQ-01)
- **Tests:** CA-PRE-09; un cambio de precio encola la etiqueta; la vendedora no recibe el último costo.

### F3.5 Exportación al contador y tarea mensual (RF-VEN-10)
- **D-48:** agrupa por la fecha de cada evento (la venta por su fecha de comprobante, la anulación por su fecha), no por el estado actual de la venta. Anular una venta de un mes ya exportado se permite y cuenta en el mes de la anulación.
- Completa `AccountantExport` (un registro por mes, D-30): desde ahí se rechazan ventas con fecha de ese mes.
- **Tests:** CA-VEN-10, 403 para la vendedora y mes sin ventas.

### F3.6 Celular y comprobante (RF-VEN-02, RF-VEN-07, RF-VEN-05; D-22)
- Librería de escaneo con cámara probada en iPhone y Android.
- Impresión del ticket.
- Bloqueo configurable del stock negativo.

### F3.7 Migración para salir (RF-MIG-01, RF-MIG-02; D-13, D-23)
- Importadores de saldos y lotes de apertura.
- CLI más un **acta de aprobación de saldos firmada por la dueña**.
- **La corrida real la hace Agus.** Ningún agente toca datos reales.

### F3.8 Endurecimiento de seguridad para salir (`08` §4.3 y §12; D-24)
- Los 403 quedan auditados.
- Sesión: 30 min de inactividad, 12 h como máximo.
- Bloqueo tras 5 intentos fallidos, con auditoría.
- Se quita `DELETE /admin/users`: los usuarios se desactivan.
- Purga de las filas crudas de importación.
- **Revisa:** `revisor` + `seguridad`.

### F3.9 Reportes: informe de diferencias de caja (D-28, pedido de Agus al cerrar F1.2)
- Diferencias de **apertura** (auditoría `cash.shift.opening_difference`: esperado, contado, motivo, turno anterior y quién lo cerró) junto con las de **cierre**, por fecha y por persona.
- Suma los recuentos declarados al abrir (`cash.shift.opening_count_declared`, D-27).
- **D-46 (control posterior de F1.4):** lista las ventas con fecha anterior (`businessDateReason` en `sale.confirmed`) y los descuentos manuales (`discountReason`, `manualDiscountRequested`), por vendedora.
- Solo Administración y Superadmin (RN-PAN-01): nunca a la vendedora.
- **Revisa:** `revisor` + `seguridad`.
