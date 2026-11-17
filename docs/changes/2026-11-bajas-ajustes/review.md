# F2.6 · Baja por merma, informe y ajuste por conteo · Review

> Rama `tp2/f2-6-bajas-ajustes`. Plan aprobado por Agus el 16/11/2026 con las 5 recomendaciones (`plan.md`, D-122).
> Incluye D-121. Decisiones en `changes/2026-11-tp2-fase-0/dudas.md`.

## Qué se hizo
- **D-121 (primero):** al vender, un producto "no vence" ya no avisa "vencido", aunque el lote tenga fecha pasada (`lotWarning`).
- **Migración `202611160003_write_offs_counts`, con `rollback.sql`:**
  - **La tabla `StockWriteOff`:**
    - el motivo (`EXPIRED`/`BROKEN`), la cantidad mayor que 0 y el costo unitario y total;
    - el costo vacío significa pendiente;
    - la anulación con quién, cuándo y por qué;
    - todo con CHECK.
  - **`StockMovement.writeOffId`.**
  - **`StockAdjustment`** suma `lotId`, `systemQuantity` y `countedQuantity`, que aceptan vacío.
  - **Los CHECK `stock_origin_exactly_one` (suma la baja) y `lot_origin_known` (suma `COUNT`)** se rehacen en un solo `ALTER` cada uno, solo para ampliar lo permitido.
  - **No mueve stock.**
- **Faltantes sin lote (D-113):**
  - **Qué muestra "Control de stock":** los productos cuya suma de movimientos sin lote (`lotId` nulo) es distinta de 0. Los busca por el lote vacío, no por la advertencia.
  - **De dónde viene:** ventas sin lote (incluidas las de D-109), anulaciones de recepciones con unidades ya descontadas (D-106), devoluciones a lotes dados de baja (D-105) y ajustes.
  - **Quién la ve:** solo A y S.
- **Baja por merma (RF-VTO-10, D-16, D-122), `POST /stock/write-offs`:**
  - **Quién:** los tres roles.
  - **Qué saca:** sale del lote elegido, no por FEFO.
  - **Validaciones:** la cantidad va hasta el saldo del lote; un lote dado de baja, uno de una recepción anulada o un producto borrado o sin stock dan 409.
  - **Efecto en el FEFO:** si el lote queda en 0, pasa a `WRITTEN_OFF` y sale del FEFO para siempre. Si queda saldo, sigue activo.
  - **Costo:** lo pone el servidor. Es el del renglón de la recepción, o el `sourceCost` si el lote es de apertura o de conteo. Si no hay, queda pendiente.
  - **Costo pendiente:** al cargar el costo del renglón (`setLineCost`), las bajas pendientes de ese lote se completan en la misma transacción.
  - **La vendedora:** si manda un costo, recibe 400. La respuesta para ella se arma con lista blanca y no trae ningún campo de costo (CP-SEG-01).
- **Anular una baja (A y S):**
  - un movimiento compensatorio con motivo; la baja no se borra;
  - las unidades vuelven al lote y lo reactivan; si la recepción del lote está anulada, vuelven sin lote.
- **Informe mensual de pérdida (`GET /stock/write-offs?month=`, A y S):**
  - los totales por motivo, calculados en la base;
  - la lista, con producto, lote, cantidad, unidad, costo y autor;
  - las de costo pendiente aparte y sin sumar;
  - las anuladas tachadas.
- **Ajuste por conteo (RF-VTO-15, D-17), `POST /stock/counts`, A y S, con motivo obligatorio:**
  - **Un lote concreto:** ese lote pasa a lo contado.
  - **El producto entero:** lo sin lote vuelve a 0, los lotes se descuentan por FEFO hasta lo contado, y el sobrante va a un lote nuevo `COUNT`, sin fecha.
  - **Varios productos (para la comparación semanal):** hasta 100 renglones en una sola transacción, con los SKU bloqueados en orden.
  - **Registro:** cada renglón guarda el antes, lo contado y la diferencia, con autor, y queda auditado `stock.adjusted`. Si un renglón falla, el mensaje dice de qué producto es.
  - **Antes de la apertura de stock:** da 409 `STOCK_NOT_OPENED` (D-125).
- **Web:**
  - "Dar de baja" desde el modal de lotes de Productos y desde la tarea de vencimientos;
  - "Control de stock", con "Contar" y el conteo de varios productos;
  - "Pérdida por mermas", con el mes, los totales, las pendientes aparte y "Anular";
  - la unidad en Tareas y en el informe;
  - el aviso "No anotes datos de clientes" en todos los motivos.
- **Convivencia (plan §5, D-122):**
  - las bajas se registran en los dos sistemas;
  - las diferencias se ajustan al conteo físico;
  - la semana limpia del corte es además una semana sin ajustes.

  MIG-11 y el manual se actualizan en el próximo PR de docs.

## Desvíos y por qué
- **La ruta es `GET /stock/control`, no `/stock/pending-control`, y la pantalla se llama "Pérdida por mermas", no "Pérdida por vencimiento":** incluye las roturas y está en Administración. Lo dejé para que decidas en D-130.
- **El conteo exige la apertura de stock (D-125):** antes de la apertura, los lotes no explican el stock.
- **`setLineCost` bloquea el SKU antes que la recepción:** es el mismo orden que la anulación de la recepción, así no hay deadlock con una baja del mismo lote.
- **En celular, la tabla de "Control de stock" se desplaza a lo ancho:** "Contar" queda a la derecha. Es igual que en las otras tablas de la app.
- **Los tests de MySQL de stock y tareas corren de a uno (`--test-concurrency=1`):** cada archivo usa una transacción larga sobre la misma base y, en paralelo, se traban entre ellos. El CI no los corre.

## Verificación (Node 24, MySQL de prueba `indecia-test-db`, datos ficticios)
- **typecheck y build:** pasan.
- **`npm test`:** la API da 169 pasan y 8 omitidos (los de MySQL); la web, 141 de 141.
- **Los 5 `verify-*.mjs`:** pasan. `verify-procurement` suma dos bloques:
  - **dos bajas simultáneas sobre el mismo lote:** entra una y la otra da 409;
  - **un conteo y una baja del mismo producto a la vez,** y además:
    - la vendedora sin costos, con 400 si manda uno y 403 en el informe, el control y el conteo;
    - `STOCK_NOT_OPENED` antes de la apertura;
    - el control de consistencia de los lotes.
- **Tests de MySQL (`STOCK_DB_TEST`, `TASKS_DB_TEST`, 22 de 22):**
  - **CA-VTO-10:** 3 a $1.000 da $3.000.
  - **CP-SEG-01.**
  - **D-16:** recepción, apertura y pendiente que se completa al cargar el costo.
  - **D-105 con una baja real,** y una venta posterior que sale sin lote.
  - **La anulación:** con permisos, el lote reactivado y que deja de sumar.
  - **CA-VTO-15:** 12 → 10, neto −2, con autor y motivo; la vendedora recibe 403.
  - **El sobrante a un lote `COUNT`, el conteo de un lote y un lote dado de baja que da 409.**
  - **La consistencia de los lotes.**
- **Migración:** ida, `rollback.sql` y vuelta, probadas en una base desechable.
- **Navegador, con datos ficticios** (`capturas/`):
  - administración contó la leche (12 → 10) y lo sin lote quedó en 0;
  - la vendedora dio de baja 2 yogures desde la tarea: la respuesta no trae costos, el informe y el control le dan 403, y no ve esas pantallas;
  - administración vio la baja a $1.600 en el informe y la anuló: quedó tachada y el total volvió a $0;
  - sin errores de consola, salvo el 401 antes de iniciar sesión y los 403 provocados.

## Revisión
**`seguridad` (API y web): aprobado, sin bloqueantes.**
- **Corregido:**
  - el control previo del `rollback.sql`, que ahora también mira los conteos;
  - el DROP y el ADD de cada CHECK en un solo `ALTER`;
  - los totales del informe, calculados en la base;
  - un producto borrado o sin stock da 409;
  - `bodyLimit` de 64 KB para 100 renglones;
  - el control de CP-SEG-01 en `verify` ahora prueba de verdad la respuesta de la vendedora;
  - el aviso de datos de clientes en todos los motivos;
  - el aviso al cerrar con la respuesta en duda;
  - "Dar de baja" en Tareas ya no toma el lote por índice.
- **Límites conocidos:**
  - Si alguien pasa de A a vendedora y repite la misma clave, recibe la respuesta guardada, con costos.
  - Algunas bajas no se completan nunca: las de una recepción anulada, y las de un lote de apertura o de conteo sin `sourceCost`. El informe las cuenta aparte (D-126).

**`revisor`: aprobado, sin bloqueantes.**
- **Corregido:**
  - el contrato y los cambios de `05`, `06` y `08` quedaron en "Pendiente de llevar al diseño" de `dudas.md`;
  - el texto del origen pasa a "con unidades ya descontadas";
  - el mensaje neutro de `PRODUCT_UNAVAILABLE`;
  - el renglón que falla en el conteo dice su producto;
  - los tests de M-4 y M-5;
  - la unidad en Tareas y en el informe.
- **El borrador de la puesta en marcha** no va en este PR.
- **Límite conocido:** un producto borrado con algo sin lote sigue en "Control de stock" y "Contar" le da 409.

**Preguntas para Agus:** de D-124 a D-130, en `dudas.md`.
