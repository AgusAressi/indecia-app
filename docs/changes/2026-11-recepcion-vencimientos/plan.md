# F2.2 · Recepción según el TP1, también para la vendedora · Plan

> Estado: **aprobado por Agus (13/11/2026)** con estas respuestas (D-89 a D-93 de dudas):
> 1. el costo de A y S es opcional; si falta, queda pendiente;
> 2. la vendedora ve solo lo que registró hoy, sin costos;
> 3. `Lot.origin` queda como texto con CHECK (para Mati, en `05`);
> 4. corregir un costo ya cargado queda fuera de F2.2, como cambio chico pendiente antes de la tanda 2 (D-92);
> 5. el remito es obligatorio, con una casilla "Vino sin remito" que lo deja nulo; la deduplicación queda en la idempotencia.
>
> Pendiente: si en la convivencia las recepciones se cargan en Indecia (D-94).
>
> Estado anterior: **propuesto, esperando el ok de Agus.** Rama `tp2/f2-2-recepcion`, desde `main` (`bdcbbf7`). Fase 2 del TP2.
> Toca permisos y costos (RN-COM-04): revisan `revisor` y `seguridad`.

## Qué cubre
**Requisitos:**
- **RF-VTO-02:**
  - la fecha de vencimiento es obligatoria salvo en los productos "no vence";
  - no se acepta una fecha anterior a hoy;
  - el código de lote es opcional y, si falta, se genera un lote interno.
- **RF-COM-08:** la vendedora registra recepciones sin ver costos. Es la parte de la tanda 1, D-11.
- **RN-COM-04:** la vendedora nunca recibe costos, ni por pantalla ni por API.
- **CA-VTO-02a, b y c, y CA-COM-08:** los criterios de aceptación.
- **CU-04:** el caso de uso "recibir mercadería".

**Diseño:**
- `04` M-06: el flujo de la recepción;
- `04` M-11: la parte de "recepción → costo pendiente";
- `05` `LOTE`: `codigo_lote`, `fecha_recepcion` y `origen`;
- `08` §4.2: los permisos de compras.

**Decisiones:** D-11, D-12, D-14 y D-16 (dudas); F2.1 (`inventory/expiry.ts`).

**Fuera de alcance:**
- **Vínculo a pedido y sugerencia de vincular:** van en la tanda 2 (D-11).
- **Precio sugerido al cargar el costo** (M-10, RF-PRE-05): tanda 2 (D-025 y D-027). Cargar el costo solo lo guarda.
- **Novedades (RF-NOV-02):** prioridad 2.
- **Stock por lote y FEFO:** van en F2.3.
- **Estado de acción del lote** (`estado_accion`, `freezado_en`): F2.3 y F2.6, que son los que lo usan.

## Lo que hay hoy
- **`POST /procurement/receipts`** es solo para administración y superadmin (`procurement.manage`).
  - Pide proveedor, remito (`reference`, único por proveedor), fecha de recepción no futura y de 1 a 100 renglones.
  - Cada renglón trae costo obligatorio, lote y vencimiento opcionales.
  - Todo va en una sola transacción con `runOperation`: crea el lote (`origin 'RECEIPT'`), el renglón y el movimiento de stock.
- **`Lot`:** `supplierCode`, `expiresOn` (puede ser nulo) y `origin` (texto). No tiene fecha de recepción ni código interno.
- **`ReceiptLine.unitCost`** ya acepta nulo en la base. Solo lo usan `receipts.ts` y las rutas.
- **La vendedora tiene:** `sales.*`, `payments.write`, `customers.write`, `inventory.read` y los permisos de turno. No tiene ningún permiso de compras.
- **Lo que no tiene que ver la vendedora:** el listado de proveedores y el de recepciones de hoy traen datos de compras (costos, documentos, deuda), así que no se le pueden abrir tal cual.

## Cambio

### Permisos (`auth/policy.ts`)
- **`receipts.write`:** para la vendedora, administración y superadmin. Sirve para registrar una recepción y ver lo que hace falta para eso.
- **`receipts.cost`:** solo administración y superadmin (D-14). Sirve para cargar el costo pendiente.
- **`procurement.manage`** no cambia: documentos, pagos, anulación de recepciones, el listado completo y los proveedores con sus saldos.

### Datos (migración aditiva `2026111x0001_lot_reception`)
- **`Lot.receivedOn DATE NULL`:** la fecha de recepción (`05` `fecha_recepcion`). Se completa en los lotes de recepción que ya existen con la fecha de su recepción. El stock de apertura de F2.3 va a tener la suya.
- **`Lot.internalCode VARCHAR(40) NULL UNIQUE`:** se genera **solo si falta el código del proveedor**. El formato es `INT-` + fecha de recepción + `-` + el número del lote, por ejemplo `INT-20261113-000123`.
  - Va en la misma transacción.
  - Es único porque sale del número del lote.
  - Es legible para una etiqueta.
  - A los lotes de recepción que ya existen sin código se les completa con la misma regla.
- **`Lot.origin`:** sigue siendo texto, con un CHECK en (`RECEIPT`, `OPENING`). Así se evita cambiar el tipo de la columna, que no sería aditivo (ver la pregunta 3).
- **`ReceiptLine.unitCost`:** ya acepta nulo, no hace falta tocarlo. Nulo quiere decir "pendiente de costo".
- **Reversión:** `rollback.sql`, documentado y sin ejecutar. El código anterior no lee las columnas nuevas.

### Lógica (`procurement/receipts.ts`, en la misma transacción que hoy)
- **Fecha por renglón (RF-VTO-02, M-06):**
  - se usa el tipo que vale para el producto (`resolveExpiry` de F2.1, leído dentro de la transacción);
  - con vencimiento corto o normal, sin fecha: **400 `EXPIRY_REQUIRED`**, que dice qué renglón y qué producto (CA-VTO-02a);
  - con "no vence", sin fecha: se acepta (CA-VTO-02b). Si trae fecha, se guarda igual;
  - si la fecha es anterior a la fecha comercial de hoy: **400 `EXPIRY_PAST`**, con el renglón (CA-VTO-02c). Una fecha igual a hoy se acepta.
- **Lote:** si no viene código, se genera `internalCode` y se guarda `receivedOn`.
- **Costo:**
  - **La vendedora:** si el cuerpo trae `unitCost`, **400 `COST_NOT_ALLOWED`**. Se rechaza en lugar de ignorarlo, para que un cliente mal armado no "cargue" un costo sin querer. Sus renglones quedan con costo nulo, pendientes (CA-COM-08).
  - **Administración:** el costo es opcional. Si no lo pone, queda pendiente, igual que el de la vendedora (M-06: "falta el costo").
  - Esto relaja la regla de hoy (costo obligatorio para A y S): ver la pregunta 1.
- **La vendedora tampoco puede mandar `purchaseDocumentId`**, porque el documento es deuda: 400 si lo manda.
- **Cargar costo pendiente (D-14):** una operación nueva, solo para A y S.
  - Va por renglón, con motivo, idempotencia y auditoría.
  - Solo si el costo está nulo: si ya tiene costo, **409 `COST_ALREADY_SET`**. Corregir un costo ya cargado no entra (ver la pregunta 4).
  - Rechaza si la recepción está anulada.
  - No toca el stock ni el precio (M-10 va en la tanda 2).
- **Auditoría:** `receipt.created` agrega quién registró y cuántos renglones quedaron pendientes de costo. **No guarda el costo.** `receipt.cost.set` guarda el costo, porque solo lo leen A y S.

### API
| Ruta | Quién | Qué hace |
|---|---|---|
| `POST /procurement/receipts` | V A S (`receipts.write`) | La misma de hoy, con las reglas de arriba. Respuesta según el rol: **sin costo, sin documento y sin remito de factura para la vendedora** |
| `GET /procurement/receipts/mine` | V A S (`receipts.write`) | Lo que registró la persona **hoy** (fecha del local), sin costos ni documentos. Le sirve a la vendedora para confirmar que quedó y para reintentar. Ver la pregunta 2 |
| `GET /procurement/suppliers/options` | V A S (`receipts.write`) | Proveedores activos para elegir: solo `id` y `name` (RN-COM-04: sin saldo ni deuda) |
| `PATCH /procurement/receipts/:id/lines/:lineId/cost` | A S (`receipts.cost`) | `{ unitCost, reason, idempotencyKey }`: carga el costo pendiente |
| `GET /procurement/receipts?pendingCost=true` | A S (`procurement.manage`) | El listado de hoy, con un filtro de recepciones con algún costo pendiente |

- **Los productos** se buscan con `GET /products`, que la vendedora ya tiene (`inventory.read`) y que ya trae `expiry` (F2.1). Así la pantalla sabe si la fecha es obligatoria.
- **Lista blanca en dos lugares:** el DTO de la vendedora se arma con una lista blanca de campos, como `productDto`, y la consulta ni siquiera lee `unitCost` para la vendedora. Es la misma defensa que en productos.

### Pantallas (`apps/web`)
- **"Recibir mercadería",** para la vendedora y también para A y S, desde el menú de Compras o el inicio. Según el prototipo (`07-interfaz`, CU-04):
  - elegir proveedor, remito y fecha de recepción;
  - buscar productos por nombre, código o lector;
  - por renglón, cantidad, código de lote (opcional) y vencimiento;
  - **la fecha se marca obligatoria** si el producto no es "no vence", y la pantalla avisa antes de enviar si falta o si ya pasó. El servidor igual lo vuelve a controlar;
  - **la vendedora no ve campo de costo;** A y S lo ven, opcional;
  - al confirmar: "Recepción confirmada · N productos ingresaron al stock (uno con lote interno)", más "costo pendiente" si corresponde.
- **Compras (A y S):**
  - un indicador "Costo pendiente" en las recepciones;
  - un filtro de pendientes;
  - en cada renglón pendiente, el botón "Cargar costo", con motivo.
- **Celular:** la recepción se usa desde el celular en el depósito. Campos de 16 px y botones de 44 px.

## Tests (a partir de los criterios de aceptación)
- **Unitarios, la regla de la fecha por renglón:**
  - CA-VTO-02a: corto sin fecha, rechaza;
  - CA-VTO-02b: "no vence" sin fecha, acepta;
  - CA-VTO-02c: corto con fecha de ayer, rechaza;
  - con fecha de hoy, acepta;
  - el cambio de día a las 00:00 de Córdoba;
  - el tipo heredado del rubro;
  - y el formato del `internalCode`.
- **Rutas (dobles):**
  - la vendedora con `unitCost` o `purchaseDocumentId` recibe 400;
  - la vendedora en `/cost`, en el listado completo o en `/procurement/suppliers` recibe 403;
  - el DTO de la vendedora no tiene `unitCost` en ningún nivel (CP-SEG-01, RN-COM-04);
  - los campos de más dan 400.
- **MySQL de prueba:**
  - CA-COM-08: la vendedora recibe 12 unidades con lote y fecha. Se guarda sin costo, queda pendiente y ella no recibe el costo en ninguna respuesta;
  - administración carga el costo: queda auditado, un reintento no duplica y un segundo intento da 409;
  - una recepción sin código de lote genera un `INT-…` único;
  - una falla a mitad no deja nada a medias: ni lote, ni movimiento, ni renglón;
  - un reintento con la misma clave no duplica el stock.
- **Migración:** en `indecia-test-db`, se completan `receivedOn` e `internalCode` de los lotes que ya existen, y los controles previo y posterior dan lo mismo.
- **`verify-procurement.mjs`:** se amplía con la vendedora y el costo pendiente.
- **Web:**
  - la vendedora no tiene campo de costo;
  - la fecha es obligatoria según `expiry`;
  - el aviso de fecha pasada;
  - "Cargar costo" solo para A y S.
- **Navegador**, con datos ficticios, en escritorio y celular:
  - la vendedora recibe;
  - administración ve el pendiente y carga el costo.

## Flujo
- **Carril:** chico, pero con `seguridad`, porque toca permisos y costos.
- **Orden:** migración → lógica → API → pantallas → tests.
- **Revisión:** `revisor` y `seguridad`.
- **Verificación completa** una sola vez.
- **Docs:**
  - `review.md`;
  - F2.2 en `PLAN_IMPLEMENTACION.md`;
  - en `dudas.md`, lo pendiente de `06` §4.2 (las rutas nuevas y "hoy solo A S" deja de valer) y de `08` §4.2 (la fila de recepciones para V), para que lo lleve Mati.
- **En el PR:** nada de "despliegue". Va lo que tiene que incluir la primera instalación: la migración y los controles de solo lectura.
- **Estimación:** de 4 a 6 h mías y 0,5 h de Agus, más el ok de este plan.

## Preguntas para Agus (con lo que recomiendo)
1. **Costo de administración: ¿obligatorio u opcional?**
   - **Recomiendo opcional:** si la dueña recibe sin la factura a mano, queda pendiente igual que el de la vendedora (M-06 lo prevé).
   - La alternativa es seguir obligatorio para A y S.
2. **Qué recepciones ve la vendedora.**
   - **Recomiendo:** solo las que registró ella hoy, sin costos, igual que con las ventas.
   - Las alternativas son todas las de hoy, o las de los últimos días.
3. **`Lot.origin`: ¿texto con CHECK o enum?**
   - **Recomiendo texto con CHECK** (`RECEIPT`, `OPENING`): cambiarlo a enum altera la columna y no es aditivo.
   - `05` dice ENUM; se anota para Mati.
4. **Corregir un costo ya cargado:** recomiendo que **no entre** en F2.2.
   - Hoy un error se corrige anulando la recepción y volviendo a cargarla (A y S).
   - Si hace falta, va en otro cambio, con movimiento compensatorio (RNF-05).
5. **El remito (`reference`, único por proveedor) sigue obligatorio también para la vendedora.**
   - **Recomiendo que sí:** es lo que evita cargar dos veces el mismo remito.
   - Si el envío no trae remito, ¿se escribe algo como "sin remito" + la fecha? Eso choca con la unicidad si hay dos en el mismo día; lo vemos si pasa.
