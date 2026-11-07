# TP2 · Fase 0 · Análisis de brechas de la tanda 1

> Fecha: 07/11/2026 · Rama `tp2/fase-0` · Base: `docs/tp1/` (03 v1.17, D-025) contra el código en `a1c43dd`.
> Sin código. Las citas `archivo:línea` las relevaron tres agentes de solo lectura. Las críticas se verificaron a mano.

Leyenda: ✅ cumple · 🔁 cumple distinto (lo cambia el TP1) · ◐ parcial · ❌ falta. Las rutas son relativas a `apps/api/` salvo que digan `web/` (= `apps/web/src/`).

**Resumen:** ✅ 15 · 🔁/◐ 21 · ❌ 19, sobre 55 RF.
- **Ya está sólido y se reusa:** lo transaccional y financiero (Decimal, idempotencia, `FOR UPDATE`, auditoría básica, Argon2id, filtro de costos en productos).
- **Lo que falta de verdad:** lote y vencimiento, tareas, promociones, etiquetas de preferencia y clientes con consentimiento.

## Vencimientos y stock

| ID | Estado | Evidencia | Brecha |
|---|---|---|---|
| RF-VTO-01 tipo de vencimiento | ❌ | `prisma/schema.prisma:140-161` (Category y Product sin campo) | Falta el campo y la herencia desde la categoría |
| RF-VTO-02 fecha obligatoria y no pasada; lote interno | 🔁 fila 1 de la tabla de `03` | `src/procurement/routes.ts:48`, `receipts.ts:59,78-79`; test `procurement-receipts.test.ts:45-48` | Hoy acepta lote y fecha nulos y no valida fecha pasada |
| RF-VTO-03 umbral producto > categoría > general | ❌ | Sin campos ni tabla de parámetros | — |
| RF-VTO-04 calendario en el Inicio | ❌ | `web/main.tsx:85-90` | — |
| RF-VTO-05 ABM de vencimientos desde productos | ❌ | `products.ts` sin rutas de lotes | Falta la corrección de fecha con motivo (RN-VTO-04) |
| RF-VTO-06 tarea diaria agrupada | ❌ | No hay Task ni proceso diario; solo el temporizador de `commerce/ticket-mail.ts:55` | — |
| RF-VTO-07 promoción sugerida | ❌ | No hay modelo de promoción | — |
| RF-VTO-08 FEFO | 🔁 fila 5 | `src/commerce/store.ts:88`: el movimiento de venta va **sin `lotId`**; el stock es `sourceStock + Σmov` (`store.ts:31`) | No hay stock por lote |
| RF-VTO-09 advertencia de lote vencido | ❌ | `store.ts:96` (solo `stockWarnings` por stock negativo) | — |
| RF-VTO-10 baja por merma e informe | ❌ | El lote no tiene costo (`schema:216-227`); el costo está en `ReceiptLine.unitCost` | — |
| RF-VTO-11 stock desconocido y recorrida guiada | ◐ | `Lot.expiresOn` nullable (`schema:220`); el stock migrado está en `Sku.sourceStock` (`imports/products.ts:118`) | No hay lotes de apertura ni recorrida |
| RF-VTO-15 ajuste por conteo | ◐ (solo esquema) | `StockAdjustment` (`schema:445-457`) sin uso; `inventory.manage` ya excluye a SELLER (`auth/policy.ts`) | Faltan lote, cantidad del sistema, cantidad contada y endpoint |

## Ventas, cobros y caja

| ID | Estado | Evidencia | Brecha |
|---|---|---|---|
| RF-VEN-01 búsqueda, barras, kg con 3 decimales | ✅ | `products.ts:145-161`, `commerce/calculation.ts:36-37`, `schema:357` | Falta probar el lector USB en el local |
| RF-VEN-02 cámara en el celular | ❌ | No hay `BarcodeDetector` ni zxing en `web/` | — |
| RF-VEN-03 precio del servidor y fijado | ✅ | `store.ts:26,31,88`; `calculation.ts:26-55` | — |
| RF-VEN-04 / RN-VEN-01 redondeo hacia abajo | 🔁 fila 4 | `calculation.ts:5,47,49` `ROUND_HALF_UP`; tests `commerce.test.ts:78,83`; `web/features/sales/newSale.ts:23` | Hay que cambiarlo en el servidor y en la web |
| RF-VEN-05 stock negativo con advertencia | ◐ | `calculation.ts:41,45`; `store.ts:91,96` | Falta el bloqueo configurable |
| RF-VEN-06 consumidor final o cliente | ✅ | `store.ts:23,81` | — |
| RF-VEN-07 comprobante no fiscal | ◐ | `commerce/ticket.ts:19-40`, email en `routes.ts:35-40` | No hay impresión; el SMTP no está activo |
| RF-VEN-08 la vendedora ve sus ventas del día | ✅ | `commerce/sales-query.ts:11-16`, `store.ts:100,124-138` | — |
| RF-VEN-09 anular y revertir | ✅ contra `03` / 🔁 contra `04` M-13 | `commerce/corrections.ts:11-63` | M-13: anular una venta pagada en un paso (D-6) |
| RF-VEN-10 exportación al contador y tarea | ❌ | `web/main.tsx:89` ("Reportes", en preparación) | — |
| RF-COB-01 medios combinados y parciales | ✅ | `commerce/routes.ts:7`, `store.ts:40-68` | — |
| RF-COB-02 un cobro para varias ventas | ✅ | `store.ts:52-61` | — |
| RF-COB-03 vuelto | ❌ | `store.ts:53,80` (cobro = aplicado; rechaza el sobrepago) | — |
| RF-CAJ-01 turno y cierre solo con efectivo | ✅ | `treasury/store.ts:135-160` | — |
| RF-CAJ-02 caja compartida; retiro solo de la administración | ✅ | `treasury/store.ts:150`, `treasury/routes.ts:32` | — |
| RF-CAJ-03 la vendedora no edita un turno confirmado | ✅ | `treasury/store.ts:146`, `treasury/corrections.ts:7-33` | — |
| RF-CAJ-04 un turno por caja en el que vende cualquiera | ◐ contradice | `treasury/store.ts:137` (uno por caja **y** por persona); `commerce/store.ts:37`, `corrections.ts:45`, `procurement/payments.ts:42` exigen `shift.userId === actor.id` | — |
| RF-CAJ-05 apertura con lo esperado y diferencia con motivo | ◐ contradice | `treasury/store.ts:138` bloquea con `OPENING_CASH_MISMATCH` | — |

## Clientes

| ID | Estado | Evidencia | Brecha |
|---|---|---|---|
| RF-CLI-01 ficha con consentimientos | ◐ | `schema:79-125`; `src/people.ts:27-32` | Faltan las etiquetas y los dos consentimientos; la cuenta corriente no se ve ni se edita |
| RF-CLI-02 etiquetas compartidas con productos, sensibles | ❌ | No hay etiquetas en el esquema | — |
| RF-CLI-05 búsqueda por nombre o DNI | ◐ | El ABM busca por DNI (`people.ts:65`); la venta solo por nombre (`commerce/store.ts:140`) | — |
| RF-CLI-07 la vendedora ve etiquetas y habituales; saldo solo al cobrar | 🔁 fila 3 / ◐ | `/collections` da el saldo de cualquier cliente (`store.ts:124-137`); `/people` le da DNI y contacto (`people.ts:29-30,62-63`) | — |
| RF-CLI-08 cuenta corriente por cliente | ◐ | `store.ts:81`; no hay API para habilitarla; el importador la habilitó a todos (`imports/personas.ts:106`) | — |
| RF-CLI-09 límite de deuda que avisa | ❌ | — | — |
| RF-CLI-10 consentimiento de mensajes | ❌ | El ticket se manda por email sin consentimiento (`store.ts:94-95`) | — |
| RF-CLI-11 suspender cuenta corriente | ❌ | — | — |
| RN-CLI-04 DNI único si está cargado | ◐ | `schema:93` sin `@unique` | — |
| D-022 auditoría sin valor; anonimizar | ❌ | La auditoría de personas guarda valores (`people.ts:83`); el "borrar" es lógico (`people.ts:51`) | — |

## Precios y etiquetas

| ID | Estado | Evidencia | Brecha |
|---|---|---|---|
| RF-PRE-01 listas con vigencia, asignables | ◐ | `PriceList` sin vigencia (`schema:102-110`); un recargo bloquea la venta (`store.ts:23`) | Falta ABM y asignación |
| RF-PRE-02 promociones %, 2x1 y 2.ª al X % | ❌ | No hay modelo en Prisma | — |
| RF-PRE-03 promoción por vencimiento | ❌ | — | — |
| RF-PRE-04 descuento manual con tope y motivo | ◐ contradice | `calculation.ts:39-40`: cualquier rol hasta 100 %; motivo fijo en `store.ts:88` | — |
| RF-PRE-07 etiquetas a reimprimir | ❌ | Cambio de precio en `products.ts:95-99`, sin cola | — |
| RF-PRE-09 precio manual y margen real | ❌ | Solo `Sku.sourceCost` (`schema:170`) | — |
| RF-ETQ-01 etiquetas A4 | ❌ | — | — |
| RN-PRE-01 mayor descuento sin acumular | ◐ | `calculation.ts:39-40` | Las promociones no compiten porque no existen |
| RN-PRE-07 descuento por medio de pago | 🔁 | `calculation.ts:32,48`: un único % para efectivo y transferencia | Faltan las reglas por día y monto (D-5) |

## Compras, tareas y migración

| ID | Estado | Evidencia | Brecha |
|---|---|---|---|
| RF-COM-01 producto–proveedor, preferido, código | ❌ | `Supplier` sin relación con SKU (`schema:127-138`) | — |
| RF-COM-07 recepción vinculable | ✅ para la tanda 1 (D-11) | Recepción sin pedido y vínculo con **factura** (`receipts.ts:90-106`) | El vínculo con el pedido pasa a la tanda 2 |
| RF-COM-08 la vendedora recibe sin costo | 🔁 fila 2 | 403 en `procurement/routes.ts:30`; `unitCost` obligatorio (`:48`); el DTO devuelve el costo (`receipts.ts:16`) | En la tanda 1, solo recepciones (D-11) |
| RF-COM-09 tres efectos separados | ✅ | `documents.ts:79`, `receipts.ts:83`, `payments.ts:76-133` | — |
| RF-COM-10 cuenta corriente del proveedor y pagos combinados | ✅ | `documents.ts:108-121`, `payments.ts:14-30` | — |
| RF-COM-11 gastos con rubros | ✅ | `expenses.ts:31,68-85` | — |
| RF-COM-12 correcciones auditadas | ✅ | `payments.ts:135`, `receipts.ts:107`, `documents.ts:86` | — |
| RF-TAR-01 lista de tareas | ❌ | — | — |
| RF-MIG-01 migración con aprobación | ◐ | Personas y productos con checksum, dry-run e idempotencia (`imports/personas.ts`, `products.ts`) | Faltan saldos, lotes de apertura y el acta de la dueña; hoy es CLI solo sobre `*_dev` |
| RF-MIG-02 historial sin stock ni cobros | ◐ | `imports/sales-history.ts:63` (0 movimientos); solo cabeceras (`:38-39`) | Faltan los renglones para la tanda 2 (D-13) |

## Seguridad transversal (`08` §4.3 y §12)

| Control | Estado | Evidencia |
|---|---|---|
| Argon2id, actor desde la sesión, CSRF/Origin, costos fuera de la respuesta a la vendedora en productos | ✅ | `auth/routes.ts:11-13,39-52`, `treasury/operation.ts:17-22`, `products.ts:38-60` |
| Sesión: 30 min de inactividad y 12 h como máximo | ◐ | 8 h absolutas (`auth/routes.ts:8,18,45`) |
| Bloqueo tras 5 intentos fallidos, auditado | ◐ | Cuenta también los exitosos y no audita (`auth/store.ts:43-54`) |
| Un 403 se audita | ❌ | `auth/routes.ts:55` |
| Usuarios: se desactivan, no se borran | 🔁 | `DELETE /admin/users` (`auth/routes.ts:97-101`) |
| La vendedora crea la ficha básica de un cliente | 🔁 | 403 en `people.ts:121` |

## Piezas existentes que se reusan

- `treasury/operation.ts` `runOperation`: transacción, `OperationRequest`, idempotencia y 409. Toda confirmación nueva pasa por acá.
- `AuditEvent` (`schema:712`) y el patrón compensatorio de `commerce/corrections.ts` y `procurement/receipts.ts:107-126`.
- El filtro por rol de `products.ts:38-60` (select + DTO), como patrón para no enviarle costos a la vendedora.
- `Lot`, `StockMovement.lotId` y `StockAdjustment` ya existen: se extienden.
- El temporizador de `commerce/ticket-mail.ts`, como patrón para la revisión diaria dentro del proceso de Node (D-020).
- Los importadores con checksum y dry-run (`imports/*`), para los saldos y los lotes de apertura.
