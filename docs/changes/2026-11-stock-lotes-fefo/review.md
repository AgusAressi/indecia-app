# F2.3 · Stock por lote y FEFO · Review

> Rama `tp2/f2-3-stock-lotes`. El plan lo aprobó Agus el 16/11/2026 (`plan.md`). Las decisiones son D-102 a D-106 de
> `changes/2026-11-tp2-fase-0/dudas.md`; D-106 sigue pendiente de ok.

## Qué se hizo
**Migración aditiva `202611160001_stock_lots`:**
- `Lot.actionState` (`ACTIVE`, `EXHAUSTED` o `WRITTEN_OFF`), texto con CHECK;
- `StockMovement.warning` (`NEAR`, `EXPIRED`, `NO_STOCK` o `RETURNED_TO_WRITTEN_OFF`) y `StockMovement.sourceLotId`;
- índices;
- los lotes que ya existen sin saldo quedan `EXHAUSTED`.

No mueve stock.

**Dominio (`apps/api/src/inventory/stock.ts`):**
- **FEFO puro** (`fefoCompare`, `planFefo`): primero los lotes sin fecha (los más viejos antes), después por vencimiento, después por recepción y al final por id.
- **Faltante:** lo que no alcanza sale sin lote, con `NO_STOCK`.
- **Advertencias:** se calculan con la fecha del comprobante.
- **`allocateFefo`:** descuenta dentro de la transacción, con el SKU bloqueado, y deja al día el estado de cada lote.
- **`compensateMovements`:** la anulación devuelve las unidades a su lote. Si el lote está dado de baja, la compensación sale sin lote, con `RETURNED_TO_WRITTEN_OFF` y el lote de origen (D-105).
- **`stockOf` y `stockBase`:** antes de la apertura, el stock es `sourceStock` más los movimientos; desde la apertura, solo los movimientos (D-103).
- **`openStock`:** la apertura sale del conteo. Es idempotente, rechaza negativos, unidades fraccionadas y granel con más de 3 decimales, y con 0 deja el SKU inicializado sin lote (D-102). La usará F3.7.
- **El orden de bloqueo** está escrito en el encabezado del archivo.

**Venta:**
- confirma con FEFO;
- la vista previa avisa por renglón (`lotWarnings`), sin entrar en el `quoteHash`;
- el detalle trae los lotes de cada renglón, con `hasLot` y `origin`.

**Anulación de recepción (D-106):** si el lote ya se vendió en parte, la compensación sale del lote solo hasta su saldo y el resto va sin lote. Ningún lote queda negativo.

**Producto:** `GET /products/:id/lots` para todos los roles, sin costos.

**Web:**
- los avisos en la venta y en la revisión;
- los lotes en el detalle de la venta;
- el modal "Lotes" en Productos.

## Desvíos y por qué
- **D-106 (pendiente de ok):** sin esto, anular una recepción ya vendida dejaba el lote negativo y rompía el control de consistencia pedido.
- **`hasLot` y `origin` en los lotes del detalle de la venta:** sin eso, un lote de apertura no se distinguía de una venta anterior a F2.3. Lo marcó el agente `frontend`.
- **La recepción anulada y los lotes de prueba** se arman con un origen de movimiento, porque la base exige uno (`stock_origin_exactly_one`).
- **El ticket no muestra los lotes;** el detalle de la venta sí.
- **El aviso de stock negativo** ahora lleva ícono (DESIGN §7).

## Verificación (Node 24, MySQL de prueba `indecia-test-db`)
- **typecheck:** OK.
- **Tests:** la API 155 pasan y la web 117 de 117. Con todos los `*_DB_TEST` activados, 161 de 161.
- **build:** OK.
- **Los 5 `verify-*.mjs`:** pasan. Ahora incluyen:
  - el control de consistencia (`EXHAUSTED` ⇒ saldo 0, `ACTIVE` ⇒ saldo > 0, ningún lote negativo) en `verify-cash-commerce`, `verify-shared-shift` y `verify-procurement`;
  - en `verify-shared-shift`, 20 ventas simultáneas sobre dos lotes: el lote sin fecha se agota primero, salen 15 del otro, lo descontado es igual a lo vendido y no hay faltantes.
- **`STOCK_DB_TEST`** cubre:
  - CA-VTO-08 con la base;
  - la vista previa con aviso;
  - el faltante;
  - la anulación que devuelve al lote y lo reactiva;
  - el lote dado de baja (D-105);
  - la recepción anulada ya vendida (D-106);
  - la apertura idempotente y que desde la apertura `sourceStock` deja de sumarse;
  - la consistencia.
- **Ensayo de la migración (D-8):** el total por SKU es igual antes y después, y el lote sin saldo queda `EXHAUSTED`. `prisma migrate diff` da vacío.
- **Navegador, con datos ficticios** (`capturas/`):
  - una venta de 16 con un lote que vence pronto (12 unidades), otro (3) y 1 de faltante;
  - los avisos en la vista previa y en la revisión;
  - el detalle de la venta con los lotes y las etiquetas;
  - la anulación devuelve a los lotes y los reactiva;
  - el modal de lotes del producto.

## Pendientes que no son de este PR
- **F2.6:** el control de stock de los faltantes sin lote y de `RETURNED_TO_WRITTEN_OFF`, y la baja (`WRITTEN_OFF`).
- **F3.7:** cargar el conteo con `openStock` y listar los productos con `sourceStock` que no se contaron (D-103).
- **MIG-11:** usar `allocateFefo` en la venta importada.
- **Para Mati:**
  - `05`: `LOTE.estado_accion` como texto con CHECK, y `MOVIMIENTO_STOCK.advertencia` y `lote_origen`;
  - `06` §4: los lotes en la venta y `GET /products/{id}/lots`.

## Revisión
**`seguridad`: aprobado con observaciones, sin bloqueantes.**
- **Corregido:**
  - **M-2:** test HTTP de `GET /products/:id/lots`: 401, 404, id fuera de rango y sin costos. La ruta además arma la respuesta con lista blanca;
  - **B-1:** la vendedora no ve los lotes de un producto deshabilitado;
  - **B-2:** una anulación de venta no devuelve unidades a un lote cuya recepción se anuló. Va sin lote, como D-105, y tiene test;
  - **B-4:** un id fuera de rango da 400;
  - **B-5:** el control de consistencia usa Decimal.
- **Anotado para F3.7:**
  - **M-1 (D-107):** la primera apertura cambia la base de todos los productos;
  - **B-3:** falta una prueba de concurrencia entre la anulación de una recepción y una venta. El código está serializado por el SKU.

**`revisor`: código aprobado, pero el merge queda frenado por D-106,** que necesita el ok de Agus.
- **Corregido:**
  - el contrato para Mati quedó en `dudas.md`, en "Pendiente de llevar al diseño";
  - **M1:** el comentario de `sourceLotId`;
  - **M5:** `openStock` bloquea el SKU ella misma;
  - **M6:** Decimal en `verify-shared-shift`.
- **P1:** es el mismo caso que B-2, ya corregido.
- **Preguntas para Agus:** P2 a P6 quedaron como D-108 a D-111 (P3 es D-107).
- **Quedan como mejoras:**
  - **M2:** que MIG-11 use el prefijo `sale:` para que el detalle muestre los lotes;
  - **M3:** el mismo patrón de id en las demás rutas;
  - **M4:** más de 200 lotes por producto;
  - **M7:** un test de la vista previa con dos renglones del mismo producto que cambian de lote.
