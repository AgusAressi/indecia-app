# F2.3 · Stock por lote y FEFO · Plan

> Estado: **aprobado por Agus (16/11/2026) con las 5 recomendaciones**, más:
> 1. **Pregunta 2 (SKU con `sourceStock` sin contar):** se acepta como red de seguridad. **Para F3.7:** antes de cerrar la
>    apertura, listar los productos con `sourceStock` que no fueron contados, para que la dueña los cuente o confirme 0.
> 2. **Pregunta 5:** el estado se guarda; **los `verify` suman un control de consistencia**: `EXHAUSTED` ⇒ saldo 0;
>    `ACTIVE` ⇒ saldo > 0.
> 3. **Una anulación que devuelve unidades a un lote `WRITTEN_OFF` no lo reactiva.** Definir adónde van y testearlo
>    (sección 5 bis).
>
> Estado anterior: **propuesto, esperando el ok de Agus.** Carril normal. Rama `tp2/f2-3-stock-lotes`, desde `main` (`9ee43dd`,
> después del PR chico de recepción #29). Revisan `revisor` y `seguridad`: toca stock, el dato con el que se concilia la
> convivencia.

## Qué cubre
**Requisitos:**
- **RF-VTO-08:** al vender se descuenta del lote que vence primero (FEFO), sin elegir lote. Los lotes sin fecha salen primero. Si no alcanza, el faltante queda sin lote.
- **RF-VTO-09:** si el lote descontado está vencido o vence pronto, la venta muestra una advertencia, sin bloquear.
- **RN-VTO-01:** un lote sin fecha nunca da vencido.
- **RN-VTO-03:** vender un lote vencido no se bloquea, pero queda registrado.
- **RF-VTO-11:** el stock sin fecha queda como "desconocido".
- **RF-VEN-05:** el stock negativo se permite, con advertencia.
- **CA-VTO-08:** el criterio de aceptación de FEFO.

**Diseño:**
- `04` M-03 (FEFO) y M-01 (estados por fecha, de F2.1);
- `05` `LOTE.estado_accion` y `MOVIMIENTO_STOCK`;
- `05` F-2 (venta con FEFO) y F-3 (migración Loguisoft).

**Decisiones:** D-8, D-16, D-17, D-60 a D-65, D-77, D-94, y F2.1 y F2.2.

**Fuera de alcance:**
- **Ajuste por conteo (RF-VTO-15, D-17), baja por merma (RF-VTO-10) y el informe de faltantes:** van en F2.6.
- **Recorrida guiada (RF-VTO-11):** tanda 2, D-027.
- **Freezer y tolerancia (RF-VTO-13 y 14):** tanda 2.
- **Bloqueo configurable del stock negativo:** F3.6.
- **El script MIG-11:** tiene su propio plan. Acá solo se define cómo usa FEFO.
- **Cargar el conteo de la dueña como apertura:** es F3.7. Acá se define el mecanismo que va a usar.

## Lo que hay hoy (el código)
- **Stock de un SKU** = `Sku.sourceStock` (lo importado de Loguisoft) + la suma de `StockMovement`.
  - Lo calculan igual `commerce/store.ts` (quoteData) y `products.ts`.
  - `sourceStock` nulo sin `StockOpening` da `STOCK_NOT_INITIALIZED`.
- **La venta** crea un `StockMovement` negativo por renglón, **sin lote**.
- **La recepción (F2.2)** crea un lote y su movimiento positivo **con lote**.
- **La anulación de una venta** ya copia el `lotId` del movimiento original al compensar (`commerce/corrections.ts:85`). Cuando la venta descuente por lote, la anulación **devuelve al mismo lote** sin tocar ese código.
- **Bloqueos de hoy:**
  - **venta:** `User` → cuentas → `Shift` → `Person`/`Customer` → `Sku` (por id, ascendente);
  - **recepción:** `User` → `Person`/`Supplier` → `Sku` → documentos;
  - **anulación de venta:** también bloquea los `Sku`.

  **Todo lo que mueve stock de un SKU ya pasa con ese SKU bloqueado.**
- **`StockOpening`** (apertura con `cutoff` y `sourceKey` único) y **`StockAdjustment`** existen en el modelo, pero no hay código de negocio que los use.
- **Datos de origen** (PLAN, INV-01): de Loguisoft vienen 221 saldos negativos, 177 productos por unidad con saldo fraccionado y 245 cantidades con más de 3 decimales. `StockMovement.quantity` es `DECIMAL(18,3)`.

## 1. Stock de apertura sin lote ni fecha (negativos, granel y el conteo de la dueña)
**Propuesta: el stock de apertura sale del conteo de la dueña, no de `sourceStock`.**
- **`sourceStock` queda como evidencia de origen** y no se convierte en stock por lote.
  - Con 221 negativos, unidades fraccionadas y más de 3 decimales, convertirlo exigiría reglas de redondeo que nadie aprobó (INV-01).
  - D-65: la dueña cuenta y aprueba antes de la convivencia.
- **Cómo queda la apertura** (INV-02; F3.7 la carga, F2.3 deja el mecanismo):
  - **una función de dominio `openStock(sku, quantity, cutoff, sourceKey)`**, en la misma transacción, crea:
    - un `StockOpening`;
    - un **lote de apertura** (`origin 'OPENING'`, sin fecha, sin código de proveedor y con `receivedOn` = fecha del corte), con estado desconocido (RN-VTO-01);
    - su movimiento positivo.
  - **es idempotente por `sourceKey`:** el mismo renglón del conteo no se carga dos veces.
  - **cantidad 0:** igual se crea la `StockOpening`, sin lote, para que el SKU quede "inicializado" con stock 0.
  - **granel:** la cantidad del conteo, en kg con 3 decimales. **Unidad:** entera. Si no cumple, se rechaza; no se redondea.
  - **negativos:** el conteo físico nunca es negativo. Si llega uno, se rechaza.
- **Desde la apertura, el stock del SKU** = la suma de sus movimientos. **`sourceStock` deja de sumarse** para ese SKU: la apertura conciliada reemplaza esa base y nunca se suma dos veces (INV-02).
  - Esto cambia `quoteData` y `products.ts` con una sola función compartida, `stockOf`.
- **Un SKU sin apertura,** que tiene `sourceStock` y no fue contado: ver la pregunta 2.
- **Cruce con el conteo (INV-01/02):**
  - el conteo reemplaza el saldo de Loguisoft;
  - la diferencia entre `sourceStock` y lo contado queda como **informe**, sin movimiento, para que la dueña y Agus lo vean al aprobar (el acta de D-23);
  - el informe y la carga son de F3.7. F2.3 deja `openStock` y sus tests.
- **Ensayo:** en `*_dev`, con un conteo ficticio.
  - **Conciliación antes y después (D-8):** la suma por SKU de lo contado = la suma de los movimientos de apertura = el stock nuevo.
  - **Reversión de una apertura:** un movimiento compensatorio con motivo (RNF-05), nunca un borrado.

## 2. Dónde van los lotes sin fecha en el orden FEFO
**Primero, como dice M-03 (decisión de Agus, I-22).** El orden completo:
1. los lotes **sin fecha**, del más viejo al más nuevo según `receivedOn` y, a igual fecha, según el id. Así se van limpiando;
2. después, los lotes con fecha, por **fecha de vencimiento ascendente**;
3. a igual vencimiento, por **fecha de recepción** ascendente;
4. y por último, por id del lote.

**Detalles:**
- **Qué lotes entran:** los que tienen saldo mayor que 0 y estado `ACTIVE`. El saldo de un lote es la suma de sus movimientos.
- **Los vencidos también entran,** en su lugar por fecha, con advertencia (RN-VTO-03, riesgo aceptado RT-07). Los dados de baja (F2.6) no entran.
- **Advertencia por lote descontado (RF-VTO-09):**
  - con el estado por fecha de F2.1 (`dateStatus` con la fecha del comprobante y el umbral que vale): `EXPIRED` o `NEAR`;
  - `UNKNOWN` no advierte (RN-VTO-01);
  - se guarda en el movimiento (`warning`) y se muestra en el detalle de la venta.
- **Vista previa:** también muestra las advertencias que se esperan antes de confirmar. Es solo informativa: la confirmación recalcula con el stock bloqueado.

## 3. Faltante: cuando el stock de los lotes no alcanza
- Lo que falta se registra como **movimiento sin lote** (`lotId` nulo), con la advertencia `NO_STOCK` (RF-VEN-05). **No se inventa un lote** (M-03).
- **La venta se confirma igual,** porque el stock negativo está permitido hasta F3.6.
- **El total del SKU sigue siendo exacto:** lotes más movimientos sin lote. El saldo negativo "sin lote" queda **pendiente de conciliar** en un control de stock (F2.6), con motivo y autor.
- **Una recepción posterior no cubre el faltante sola:** ingresa a su lote. El total se corrige solo, porque los movimientos se suman, pero el saldo por lote queda alto hasta el conteo.
  - La alternativa es que la recepción "pague" primero el faltante sin lote: ver la pregunta 3.

## 4. Ventas importadas por el script (MIG-11) consumiendo por FEFO
- **El script pasa por la misma función** (`allocateFefo`) dentro de la transacción de cada venta importada, como pide D-63 ("misma lógica de dominio, sin inserciones directas").
- **El estado por fecha** de cada lote se evalúa contra la **fecha del comprobante de Loguisoft**, no contra el día de la importación. Así la advertencia dice si el lote estaba vencido el día de la venta.
- **Orden:**
  - las ventas del día se importan por número de comprobante ascendente;
  - las recepciones de ese día ya están cargadas en Indecia, porque la vendedora las registra en el momento (D-94).
  - Puede pasar que el script descuente de un lote recibido más tarde ese mismo día. El total da igual; solo puede cambiar qué lote. Se acepta y se ve en la comparación semanal.
- **Si no alcanza el stock de los lotes:** igual que en una venta normal, con un faltante sin lote y la advertencia `NO_STOCK`. **El script no se frena.**
  - El informe diario del script lista los faltantes por producto. Son la primera pista de diferencias para la comparación semanal (D-64).
  - Causas probables: una recepción no cargada, una apertura mal contada o un producto mal mapeado (D-72).
- **Reimportar desde cero** (supuesto 4, solo antes del corte y con un respaldo justo antes): las ventas importadas se anulan con compensación, que devuelve a cada lote, y se vuelven a importar. No se borra nada.

## 5. Concurrencia sobre el mismo lote y orden de bloqueo
- **Regla: el lote no se bloquea por separado.** Todo lo que lee o mueve el saldo de un lote lo hace con su **SKU bloqueado** (`SELECT … FROM Sku … FOR UPDATE`, por id ascendente):
  - venta y su anulación;
  - recepción y su anulación;
  - apertura y ajuste (F2.6);
  - venta importada.

  Como el lote pertenece a un solo SKU, el bloqueo del SKU serializa todo lo que lo toca. Dos ventas del mismo producto se ordenan y la segunda ve el saldo que dejó la primera.
- **El orden de bloqueo no cambia y queda escrito** en un comentario de `allocateFefo` y en `review.md`:
  - **venta:** `User` → cuentas → `Shift` → `Person`/`Customer` → `Sku` (ascendente). Los lotes se leen después, sin bloquearlos.
  - **recepción:** `User` → `Person`/`Supplier` → `Sku` → documentos.
  - **Apertura, ajuste y venta importada:** `User` → `Sku`.

  Nadie bloquea `Sku` y después cuentas o turnos, así que no se agrega ningún ciclo.
- **El estado del lote** (`ACTIVE` y `EXHAUSTED`, `05` `estado_accion`) se actualiza **en la misma transacción** que el movimiento que lo provoca.
  - Pasa a agotado cuando el saldo llega a 0.
  - Vuelve a activo si una anulación le devuelve unidades.
- **Rendimiento:**
  - el saldo por lote se calcula con `groupBy` sobre `StockMovement(lotId)`, que ya tiene índice, y solo para los lotes activos del SKU;
  - con 15 a 20 ventas por día no hace falta una tabla de saldos. Si aparece, es otro cambio.
- **Prueba de concurrencia:** 20 ventas simultáneas del mismo SKU con dos lotes, como `verify-shared-shift`.
  - Ningún lote queda negativo.
  - La suma de lo descontado es igual a lo vendido.
  - No hay 1213 ni 1205.

## 5 bis. Anulación que devuelve unidades a un lote dado de baja (agregado de Agus, 16/11)
- **El lote dado de baja no se reactiva** y no vuelve a entrar en FEFO.
- **Adónde van las unidades:**
  - la compensación de la anulación se registra **sin lote** (`lotId` nulo), con la advertencia `RETURNED_TO_WRITTEN_OFF`;
  - guarda el lote de origen en `sourceLotId`, para poder seguirla;
  - queda en el informe de pendientes del control de stock de F2.6, que decide con motivo y autor si van a un lote nuevo, a otra baja o a un ajuste.

  Así el total del SKU es exacto (las unidades vuelven al stock) y nadie vende de un lote que se dio de baja.
- **Mientras no exista F2.6,** que es la que crea `WRITTEN_OFF`, la situación se prueba con un dato preparado a mano en el test.
- **Por qué no quedan en el lote:** un lote dado de baja que vuelve a tener saldo contradice el control de consistencia (`ACTIVE` ⇒ saldo > 0) y mezcla una baja ya contabilizada (D-16, costo de la merma) con stock vendible.

## Cambio
**Migración aditiva `2026111x0001_stock_lots`:**
- `Lot.actionState VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'`, con CHECK (`ACTIVE`, `EXHAUSTED`, `WRITTEN_OFF`). Es texto con CHECK, como D-91. `WRITTEN_OFF` lo usa F2.6.
- `StockMovement.warning VARCHAR(30) NULL`, con CHECK (`NEAR`, `EXPIRED`, `NO_STOCK`, `RETURNED_TO_WRITTEN_OFF`).
- `StockMovement.sourceLotId` (FK `Lot`, nulo): solo en la compensación que no puede volver a su lote (5 bis).
- Un índice `Lot(skuId, actionState)`.
- **No mueve stock:** las columnas son nuevas y los lotes de recepción que ya existen quedan `ACTIVE`, o `EXHAUSTED` si su saldo es 0.
- Va con `rollback.sql`.

**Dominio (`apps/api/src/inventory/stock.ts`):**
- `stockOf(tx, skuIds)`: el stock por SKU, con apertura o sin ella (ver la pregunta 2). Lo usan la venta y los productos.
- `allocateFefo(tx, sku, quantity, saleDate)`: el orden de la sección 2, los movimientos por lote, el faltante sin lote y las advertencias.
- `openStock(…)`: la sección 1.
- **La venta** (`commerce/store.ts`) usa `allocateFefo` en lugar del movimiento sin lote. La vista previa muestra las advertencias que se esperan.
- **La anulación** no cambia en lo que devuelve, pero reactiva el lote si estaba agotado.

**API y pantallas:**
- **Detalle de la venta** (`GET /sales/:id` y el ticket): por renglón, los lotes descontados y sus advertencias.
  - **A y S** ven el código del lote.
  - **La vendedora** ve la advertencia ("vencido", "vence pronto", "sin stock"), sin datos de costo. El lote no es un dato sensible.
- **Venta:** el aviso de la vista previa ("Se descuenta de un lote vencido: avisale al cliente o revisá la góndola").
- **Producto:** el stock por lote (lote, vencimiento, saldo y estado), para todos, sin costo. Sirve para F2.5 y F2.7.

**Tests (desde los criterios de aceptación):**
- **CA-VTO-08:** lote A (5, vence 10/11) y lote B (8, vence 30/11), se venden 7: 5 del A y 2 del B. Con un lote sin fecha de 3: 3 de ese y 4 del A.
- **Sin fecha primero,** y entre los sin fecha, el más viejo.
- **El mismo vencimiento** se desempata por la fecha de recepción.
- **Faltante:** se vende más que el stock de los lotes, el resto sale sin lote con `NO_STOCK` y el total queda negativo.
- **RF-VTO-09:** las advertencias `NEAR` y `EXPIRED` con la fecha del comprobante, también la de una venta importada con fecha anterior.
- **La anulación devuelve al mismo lote** y lo reactiva.
- **Un lote dado de baja** no entra (con un dato preparado a mano para el test).
- **`openStock`:**
  - es idempotente;
  - rechaza granel con más de 3 decimales, unidades fraccionadas y negativos;
  - con 0 deja el SKU inicializado;
  - desde la apertura, `sourceStock` no se suma.
- **Concurrencia:** 20 ventas en paralelo, con MySQL de prueba.
- **Migración:** ensayo con conciliación de totales antes y después.
- **5 bis:** se anula una venta cuyo lote está `WRITTEN_OFF`. El lote sigue en `WRITTEN_OFF` y su saldo no cambia; la compensación queda sin lote, con `RETURNED_TO_WRITTEN_OFF` y `sourceLotId`; el total del SKU vuelve a ser el de antes de la venta.
- **Control de consistencia en los `verify`:** ningún lote `EXHAUSTED` con saldo distinto de 0, ningún `ACTIVE` con saldo menor o igual a 0, y ningún lote con saldo negativo.
- **`verify-cash-commerce` y `verify-shared-shift`:** ampliados con lotes.

## Flujo (carril normal)
1. **Contrato primero:** `06` §4 queda anotado en `dudas.md` para Mati (la venta devuelve los lotes y las advertencias, el stock por lote en el producto).
2. **Orden de implementación:** migración → dominio y tests → venta y anulación → API → pantallas.
3. **Revisión:** `revisor` y `seguridad`.
4. **Verificación completa:** una sola vez, con navegador.
5. **Docs:** `review.md`, F2.3 en `PLAN_IMPLEMENTACION.md` e INV-02, INV-03 e INV-08 al día.
6. **PR:** con la primera instalación (migración, control y reversión). No hay despliegue por PR.

**Estimación:** de 8 a 12 h mías y 1 a 1,5 h de Agus (el ok, ver la conciliación del ensayo y las preguntas).

## Preguntas para Agus (con lo que recomiendo)
1. **La apertura sale solo del conteo de la dueña, y `sourceStock` nunca se convierte en lote.**
   - **Recomiendo que sí.** Los saldos de Loguisoft tienen negativos y decimales que no cierran (INV-01).
   - La alternativa es convertir `sourceStock` en lote de apertura, con reglas de redondeo que hay que aprobar.
2. **Un SKU que tiene `sourceStock` pero no fue contado, al empezar la convivencia.**
   - **Recomiendo:** se puede vender, pero su stock arranca en 0 y cada venta queda como faltante sin lote con advertencia.
   - El motivo: MIG-11 no se puede frenar por un producto no contado, y el faltante aparece en el informe diario.
   - Las alternativas son bloquear la venta (`STOCK_NOT_INITIALIZED`), que frena la importación, o seguir sumando `sourceStock` mientras no haya apertura, que mezcla dos bases.
3. **¿Una recepción posterior "paga" primero el faltante sin lote?**
   - **Recomiendo que no** (M-03: "pendiente de conciliar en un control de stock"). El conteo de F2.6 lo resuelve con motivo y autor.
4. **¿La vendedora ve el código del lote en el detalle de la venta?**
   - **Recomiendo que sí.** Es un dato de góndola, no sensible, y le sirve para buscar el producto.
5. **¿El estado `EXHAUSTED` se guarda, como dice `05`, o se calcula del saldo?**
   - **Recomiendo guardarlo como dice `05`,** actualizado en la misma transacción. Calcularlo sería un cambio de diseño.
