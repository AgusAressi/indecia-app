# F2.6 · Baja por merma, informe y ajuste por conteo · Plan

> Estado: **aprobado por Agus el 16/11/2026, con las 5 recomendaciones (D-122).** Incluye D-121 al principio. Carril normal. Rama `tp2/f2-6-bajas-ajustes`, desde `main` (`d3cd558`,
> después del PR chico de D-118 a D-120). Revisan `revisor` y `seguridad`, porque toca stock, costos y permisos.

## Qué cubre
- **RF-VTO-10:** la baja por merma, con motivo (vencido o roto) y costo. La registran la administración y la vendedora; la vendedora no ve el costo. Lleva un informe mensual de pérdida por vencimiento.
- **RF-VTO-15:** el ajuste de stock por conteo, **solo administración**, con motivo obligatorio y auditoría. Concilia los faltantes sin lote y las diferencias de granel.
- **CA-VTO-10, CA-VTO-15, CU-06 y CP-SEG-01:** los criterios de aceptación y el caso de prueba de seguridad.
- **Diseño:** `05` `BAJA_MERMA` y `AJUSTE_STOCK`; `08` §4.2, las filas "Registrar baja por merma: ◐ V, ✔ A S" y "Ajuste por conteo: A S".
- **Decisiones:** D-16 (de dónde sale el costo de la baja), D-17 (el ajuste con varios lotes), D-102 a D-106 y D-113 (F2.3).

**Al principio, D-121:** un producto "no vence" tampoco avisa "vencido" al vender (coherente con D-119).

**Fuera de alcance:**
- en el inicio de A y S, "N bajas registradas hoy" con acceso a la lista (D-123, pendiente aparte);
- el freezer y la baja automática por fin de tolerancia (tanda 2);
- la tarea automática "dar de baja N lotes" (M-02, tanda 2);
- corregir un costo ya cargado (D-92, cambio chico aparte).

## 1. Los faltantes sin lote: de dónde vienen y cómo se encuentran (D-113)
**Lo que dejó F2.3 sin lote.** Son los movimientos con `lotId` nulo, y se buscan así, por el lote nulo, no por la advertencia (D-113):

| Origen | Signo | Advertencia | Ejemplo |
|---|---|---|---|
| Venta que no alcanzó el stock de los lotes (M-03) | − | `NO_STOCK`, o ninguna si el producto no tiene base de stock (D-109 y D-112) | Se vendieron 5 y había 3 en lotes |
| Anulación de una recepción ya vendida (D-106) | − | `NO_STOCK`, con `sourceLotId` | Se anuló una recepción de 10 de la que se habían vendido 4 |
| Anulación de una venta sobre un lote dado de baja o de una recepción anulada (D-105, B-2) | + | `RETURNED_TO_WRITTEN_OFF`, con `sourceLotId` | Volvieron 2 unidades que no pueden ir a su lote |

- **El "balde sin lote" de un producto** es la suma de esos movimientos. Si es negativo, los lotes muestran más de lo que hay. Si es positivo, hay unidades que no están en ningún lote.
- **Pantalla nueva "Control de stock"** (A y S): los productos con el balde distinto de 0, con cuánto suma y de qué viene (cuántas ventas, anulaciones y devoluciones). Para cada uno, el botón "Contar", que abre el ajuste por conteo (sección 3).
- **El total de stock del producto ya es exacto** (lotes más balde). Lo que corrige el conteo es **dónde** está: qué lote y cuánto tiene cada uno.

## 2. Baja por merma (RF-VTO-10)
**Qué se carga:** el lote; la cantidad (mayor que 0 y como máximo el saldo del lote); el motivo (`EXPIRED` o `BROKEN`); una observación opcional; y la fecha, que es hoy en la fecha del local.

**Qué hace, en una sola operación** con `runOperation`, el SKU bloqueado e idempotencia:
- registra una `StockWriteOff` y su movimiento negativo **en el lote**;
- **si el lote queda en 0, pasa a `WRITTEN_OFF`:**
  - sale del FEFO para siempre;
  - si después se anula una venta de ese lote, las unidades no vuelven a él (D-105, ya implementado);
- **si queda saldo,** el lote sigue `ACTIVE` (por ejemplo, 2 rotos de 10).

**Costo (D-16), lo pone siempre el servidor:**
- **lote de una recepción:** el `unitCost` de su renglón;
- **lote de apertura:** el `sourceCost` del SKU;
- **costo pendiente:** la baja queda "costo pendiente" (`unitCost` nulo). Cuando administración carga el costo de ese renglón (`PATCH …/cost`, F2.2), se completan las bajas de ese lote en la misma transacción.

**La vendedora:**
- **no manda costo:** si lo intenta, da 400;
- **no recibe costo:** la respuesta se arma con lista blanca (CP-SEG-01, RN-COM-04).

**Baja sin lote** (`05` lo permite para el stock sin lote): **la recomiendo fuera** (pregunta 2). Lo que está sin lote se resuelve con el conteo.

**Efecto en el FEFO:**
- la baja saca unidades del lote elegido, no por FEFO, porque se da de baja lo que se tiene en la mano;
- después, el FEFO sigue con lo que queda;
- un lote `WRITTEN_OFF` no entra nunca más.

**Informe mensual de pérdida** (CA-VTO-10, solo A y S, porque tiene costos):
- el total del mes por motivo;
- la lista de bajas, con producto, lote, cantidad, costo y autor;
- las bajas con costo pendiente, aparte y sin sumar, con un aviso.

## 3. Ajuste por conteo (RF-VTO-15, D-17), solo A y S
**Qué se carga:** el producto, la cantidad contada (unidades enteras, o granel con 3 decimales) y el motivo obligatorio. El lote es opcional, si se contó un lote concreto.

**Con lote** (se contó un lote): ajusta solo ese lote a lo contado, con un movimiento por la diferencia.

**Sin lote** (se contó el producto entero; D-17):
1. **El balde sin lote vuelve a 0,** con un movimiento sin lote por el contrario de su saldo.
2. **Los lotes pasan a sumar lo contado:**
   - si sobran unidades en los lotes (hay menos de lo que dicen), se descuentan en orden FEFO;
   - si faltan (hay más), el sobrante va a un **lote nuevo desconocido**, sin fecha, con `origin 'COUNT'`.
3. **El resultado:** el total del producto pasa a ser lo contado, el balde queda en 0 y los lotes explican todo.

**Ejemplo, CA-VTO-15 con la base:**
- el sistema dice 12: 14 en lotes y −2 sin lote;
- administración cuenta 10, con motivo "faltante sin lote";
- el balde vuelve a 0 (+2);
- los lotes bajan de 14 a 10 por FEFO (−4);
- el ajuste neto es −2, con autor y motivo;
- **si lo intenta la vendedora, el servidor lo rechaza (403).**

**Datos:**
- **`StockAdjustment`** suma `lotId`, `systemQuantity` y `countedQuantity`. Las tres columnas aceptan vacío para los registros que ya existen; `quantity` es la diferencia neta.
- **Cada movimiento** lleva `adjustmentId` y su `originKey` (`adjustment:{id}:lot:{x}` o `:nolot`).

**Varios productos en una operación** (para el conteo semanal de la convivencia, sección 5):
- hasta 100 renglones, todos en una sola transacción, con los SKU bloqueados en orden;
- un solo motivo general, y cada renglón puede tener el suyo.

**Auditoría:** `stock.adjusted`, con el antes, lo contado y la diferencia por renglón.

## 4. Qué puede hacer cada rol
| Acción | Vendedora | Administración y superadmin |
|---|---|---|
| Registrar una baja por merma | **Sí, sin ver ni mandar costo** (`08` §4.2, S-ARQ-03, RF-VTO-10). Ver la pregunta 1 | Sí, ve el costo |
| Ver el informe de pérdida (con costos) | No | Sí |
| Ver "Control de stock" (balde sin lote) | No (pregunta 3) | Sí |
| Ajuste por conteo | **No** (RF-VTO-15, CA-VTO-15: 403) | Sí, con motivo |
| Anular una baja | No | Sí, con un movimiento compensatorio y motivo, sin borrar (RNF-05). El lote vuelve a `ACTIVE` si recupera saldo |

## 5. Cómo se usa en la convivencia (comparación semanal, D-64)
1. **Una vez por semana,** Agus compara el stock de Loguisoft y el de Indecia por producto, con una exportación o un informe.
2. **Por cada diferencia, primero se busca la causa,** sin ajustar todavía:
   - una venta importada mal mapeada (D-72 y D-73);
   - una recepción que no se cargó en Indecia (D-94);
   - una baja hecha en un solo sistema: **en la convivencia, las bajas por merma se registran en los dos sistemas** (Loguisoft e Indecia), igual que las recepciones (D-94, D-122);
   - un faltante sin lote acumulado.
3. **Si la causa es de la importación,** se corrige ahí: se reimporta o se completa la recepción. No se ajusta.
4. **Si la diferencia es real** (merma no registrada, error de conteo), se hace **un conteo físico** del producto y se ajusta a **lo contado, no al número de Loguisoft** (pregunta 4). El motivo queda, por ejemplo, "Comparación semanal 23/11: rotura sin registrar".
5. **"Control de stock"** muestra antes de la comparación los productos con faltantes sin lote, para contarlos primero.
6. **El conteo de varios productos en una operación** (sección 3) es para esa tanda semanal.
7. **El criterio de corte (D-64)** es una semana completa sin diferencias. Los ajustes de esa semana se cuentan como diferencias: la semana "limpia" es una sin ajustes por diferencias de stock (pregunta 5).

## Cambio
**Migración `2026111x0001_write_offs_counts`:**
- **`StockWriteOff`:** `skuId`, `lotId`, `quantity` (mayor que 0), `reason` (`EXPIRED` o `BROKEN`, texto con CHECK), `unitCost` (vacío = pendiente), `totalCost`, `businessDate`, `authorId`, `note`, `cancelledAt`, `cancelReason` y `createdAt`.
- **`StockMovement.writeOffId`:** la FK nueva, con índice.
- **El CHECK `stock_origin_exactly_one`** se vuelve a crear sumando `writeOffId` (se borra y se agrega).
- **`StockAdjustment`:** las columnas `lotId`, `systemQuantity` y `countedQuantity`, que aceptan vacío.
- **El CHECK `lot_origin_known`** se vuelve a crear con `COUNT`.
- **No mueve stock.** Va con `rollback.sql`.

Rehacer los dos CHECK no es estrictamente aditivo, pero no toca datos: solo amplía lo permitido. Sale en el PR.

**Dominio (`apps/api/src/inventory/write-offs.ts` y `counts.ts`):**
- funciones puras para el costo de la baja (D-16) y el plan del ajuste (D-17), testeables sin base;
- todo con el SKU bloqueado, según el orden de bloqueo de F2.3;
- el estado del lote al día (`syncLotState`), con `WRITTEN_OFF` cuando la baja lo deja en 0.

**API:**

| Ruta | Quién | Qué hace |
|---|---|---|
| `POST /stock/write-offs` | V A S | `{ lotId, quantity, reason, note?, idempotencyKey }` |
| `POST /stock/write-offs/:id/cancel` | A S | Con motivo |
| `GET /stock/write-offs?month=` | A S | El informe de pérdida, con costos |
| `GET /stock/pending-control` | A S | El balde sin lote por producto |
| `POST /stock/counts` | A S | `{ lines: [{ skuId, lotId?, counted, reason? }], reason, idempotencyKey }` |

**Pantallas:**
- **"Dar de baja"** desde el modal de lotes de Productos (F2.3) y desde la tarea de vencimientos (F2.4). Para la vendedora, sin costo.
- **"Control de stock"** (A y S): el balde sin lote, "Contar" y el conteo de varios productos.
- **"Pérdida por vencimiento"** (A y S): el informe del mes.

**Tests:**
- **CA-VTO-10:** 3 budines a $1.000 dan $3.000 en el informe.
- **CA-VTO-15:** 12 → 10, −2 con autor y motivo; la vendedora recibe 403.
- **D-17:**
  - faltante con balde negativo y FEFO;
  - sobrante a un lote `COUNT`;
  - conteo de un lote concreto.
- **D-16:**
  - costo de la recepción;
  - `sourceCost` en un lote de apertura;
  - costo pendiente, que se completa al cargar el costo.
- **La vendedora:** recibe la baja sin costo, en ningún campo (CP-SEG-01), y recibe 403 en el informe, en "Control de stock" y en el conteo.
- **El lote dado de baja:**
  - `WRITTEN_OFF` sale del FEFO;
  - una anulación de venta posterior va sin lote (D-105, ahora con una baja real).
- **Anular una baja:** con compensación, y el lote se reactiva.
- **Concurrencia:** una baja y una venta del mismo lote a la vez; ningún lote queda negativo.
- **Los `verify`:** el control de consistencia y un bloque de bajas y conteo en `verify-procurement`.

## Flujo (carril normal)
1. Contrato (`06` §4, en `dudas.md` para Mati).
2. Migración.
3. Dominio y tests.
4. API.
5. Pantallas (agente `frontend`).
6. `qa-ux` (el conteo semanal es de uso del local).
7. `revisor` y `seguridad`.
8. Verificación completa con navegador.
9. Docs.

**Estimación:** de 8 a 12 h mías y 1 h de Agus.

## Preguntas para Agus (con lo que recomiendo)
> **Respondidas (Agus, 16/11, D-122):** las 5 recomendaciones, aprobadas.

1. **La vendedora: ¿da de baja o solo marca para baja?**
   - **Recomiendo que dé de baja,** como dice el diseño (RF-VTO-10, `08` §4.2): ve el producto vencido o roto en la mano, y la baja queda con su nombre, motivo y fecha. Administración la puede anular si fue un error.
   - La alternativa es que solo marque y administración confirme. Es más control, pero suma un paso y una lista más.
2. **¿Baja sin lote?** Recomiendo que **no:** lo que está sin lote se resuelve con el conteo, no con una baja.
3. **¿La vendedora ve "Control de stock"?** Recomiendo que **no:** es para quien ajusta, que es administración.
4. **En la convivencia, ¿se ajusta al conteo físico o al número de Loguisoft?** Recomiendo **al conteo físico,** y nunca "copiar" el número de Loguisoft: si no, una diferencia de la importación quedaría tapada.
5. **La semana sin diferencias del corte (D-64):** ¿una semana sin ajustes de stock por diferencias, además de que la comparación dé igual? Recomiendo que **sí**.
