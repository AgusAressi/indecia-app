# Vender · modal "Cambió un precio" (RN-VEN-04) · plan

> Carril normal (chico) · 26/11/2026 · Rama `tp2/vender-cambio-precio` · Orden de Agus (paso 5) · Origen:
> `../2026-11-interfaz-prototipo/c1/review.md` §2, pregunta 11 · Estado: **aprobado por Agus el 26/11/2026,** con sus precisiones y los desvíos de abajo

## Problema
- **Qué pasa hoy:** si entre la revisión y "Confirmar venta" cambió un precio, una regla o el día, el servidor responde
  **409 `QUOTE_CHANGED`** y no confirma (M-12, D-4). Eso está bien.
- **El problema es la pantalla:**
  - muestra el texto genérico "Los precios o condiciones cambiaron. Revisá la venta nuevamente." y vuelve al formulario
    del cobro;
  - no dice **qué** cambió ni **cuánto** queda el total.
- **Lo que pide RN-VEN-04:** "se muestra el total nuevo y se pide revisión; no se cobra otro importe en silencio".
- **El prototipo** (pantalla 3, Cobrar) lo resuelve con un modal: "Cambió un precio mientras armabas la venta". Muestra
  el producto con el precio anterior y el nuevo, el total anterior y el nuevo, y dos botones: "Revisar la venta" y
  "Confirmar con el total nuevo".

## Restricción del contrato
El 409 llega **sin el total nuevo**, a propósito (`06` §4.1 y §4.3, D-4). La pantalla tiene que **volver a pedir la
vista previa** (`POST /sales/quote`) con lo mismo que mandó y comparar las dos vistas previas en el navegador.
- **La API no cambia.**
- El servidor sigue siendo el único que calcula.

## Cambio propuesto (solo `apps/web`)
1. **Función pura nueva,** `quoteChanges(anterior, nueva)`, en `features/sales/`. Compara las dos vistas previas sin
   recalcular nada. Devuelve:
   - los renglones cuyo precio unitario cambió (producto, precio anterior y nuevo);
   - los renglones cuyo descuento cambió (por ejemplo, una regla que se apagó);
   - el total anterior y el nuevo;
   - si el cobro cargado **sigue cerrando**: sin saldo pendiente ni medios que quedaron cortos o con sobrante.
   Trabaja sobre el texto decimal de la API, sin `number` de punto flotante.
2. **En Vender, ante un 409 `QUOTE_CHANGED` al confirmar:**
   - se pide otra vez la vista previa con la misma entrada;
   - se abre el modal "Cambió un precio mientras armabas la venta", con una alerta amarilla:
     - cada producto con su precio anterior y el nuevo;
     - si no cambió un precio sino un descuento o la regla del día, lo dice así;
     - el total anterior y el nuevo;
     - la frase "No se cobra otro importe sin que lo revises".
   - Botones:
     - **"Revisar la venta":** cierra el modal y vuelve al panel de cobro, con el total nuevo ya cotizado.
     - **"Confirmar con el total nuevo":** solo si el cobro sigue cerrando (ver la pregunta 1). Confirma con la vista
       previa nueva.
   - Si la vista previa nueva también falla (sin stock, sin turno…), se muestra ese error como hoy y no se abre el
     modal.
3. **Idempotencia:** la confirmación con el total nuevo usa una **clave nueva**. La vieja ya quedó asociada al pedido
   que dio 409, y el mismo pedido con otro `quoteHash` daría `IDEMPOTENCY_CONFLICT`. No hay riesgo de duplicar: el 409
   no creó ninguna venta (una transacción por confirmación).
4. **Reintento pendiente** (`pendingOperation`): el 409 ya cuenta como "no reintentable" (`retryKeyAfter`), y no
   cambia.

## Preguntas de negocio (decide Agus)
1. **¿"Confirmar con el total nuevo" directo desde el modal?** El prototipo lo permite. Propongo permitirlo **solo
   cuando el cobro cargado sigue cerrando con el total nuevo**. Por ejemplo, efectivo que completa solo lo que falta y
   cuyo "Entregó" todavía alcanza.
   - Si hay tarjeta, QR o transferencia con un importe fijo, o si el efectivo entregado ya no alcanza, el modal solo
     ofrece "Revisar el cobro". Así nunca se cobra un importe distinto del cargado.
2. **¿Qué ve la vendedora en el detalle?** Propongo el nombre del producto y el precio de venta anterior y nuevo, que
   ya ve hoy en el detalle. Nada de costos ni márgenes (RN-COM-04).
3. **¿Hace falta registrar que pasó?** Propongo que no: el 409 no deja nada en la base y la venta que se confirma
   queda auditada como siempre (`sale.confirmed`). Si querés un rastro ("la vendedora vio un cambio de precio y
   confirmó"), es un evento de auditoría nuevo en la API y pasa a ser un cambio de API.

## Decisiones de Agus (26/11/2026)
- **Preguntas 1 a 3:** como se propusieron.
- **Precisiones a la pregunta 1:**
  - en efectivo, el modal muestra también el **vuelto nuevo**, que cambia aunque "Entregó" siga alcanzando;
  - el texto le pide a la vendedora que le **avise el total nuevo al cliente**;
  - si la venta deja **saldo a cuenta corriente** y ese saldo cambia, el modal solo ofrece "Revisar el cobro", aunque
    el cobro técnicamente cierre, porque cambia la deuda del cliente. Con su test.
- **Control:** el modal se abre **solo si `quoteChanges` encuentra diferencias**: un precio, un descuento, el total o el
  saldo.
  - Si la vendedora cargó menos efectivo del necesario sin que cambiara nada, no hay modal: va solo el mensaje de
    efectivo insuficiente. Con su test.
  - Lo mismo vale para un 409 sin diferencias visibles (por ejemplo, la fecha): va el mensaje de siempre.

## Desvíos durante la implementación (contados a Agus el 26/11)
1. **El 400 `TENDERED_INSUFFICIENT` al confirmar.**
   - **Qué pasa:** al confirmar, el servidor recalcula y controla lo entregado **antes** de comparar el `quoteHash`
     (`apps/api/src/commerce/store.ts`, `confirm`). Si un precio sube y el "Entregó" cargado ya no alcanza, la
     respuesta es 400 `TENDERED_INSUFFICIENT`, no 409.
   - **Qué hace la pantalla:** lo trata como el 409 y vuelve a pedir la vista previa. El modal se abre solo si hay
     diferencias.
2. **El "Entregó" de relleno.**
   - **Por qué hace falta:** en ese caso la vista previa también da 400 y no trae el total nuevo.
   - **Qué se hace:** se cotiza otra vez con un "Entregó" de relleno (`TENDERED_PROBE`) en el efectivo, solo para
     mostrar el total nuevo y cuánto falta.
   - **Por qué es seguro:**
     - la vista previa no escribe nada;
     - el resultado del sondeo **nunca queda como vista previa para confirmar**: no hay "siguiente" y el modal solo
       ofrece "Revisar el cobro";
     - la entrada que se guarda es la original, con lo que cargó la vendedora.
3. **Mensaje nuevo para `TENDERED_INSUFFICIENT`.** Antes decía "Revisá los datos ingresados y volvé a intentar.";
   ahora dice "Lo que entregó el cliente no alcanza para el total. Corregí "Entregó" o agregá otro medio de pago."

## Tests
- **Web, unitarios** (`apps/web/test`, a partir de RN-VEN-04):
  - `quoteChanges` con precio que sube, precio que baja, descuento que se apaga, el mismo total con otro hash (por
    ejemplo, la fecha), varios renglones y decimales de granel;
  - "sigue cerrando" con efectivo que alcanza, efectivo que no alcanza, tarjeta con importe fijo y cuenta corriente.
- **Que el cuerpo de la confirmación nueva** lleve el `quoteHash` nuevo y una clave distinta.
- **Navegador**, con datos ficticios en `indecia_flow_ui_dev`: la dueña cambia el precio de un producto entre la
  revisión y la confirmación de la vendedora.
  - Se ve el modal.
  - "Revisar la venta" vuelve al cobro con el total nuevo.
  - "Confirmar con el total nuevo" confirma una sola venta con ese total.
  - Se prueba en escritorio y en el celular, con capturas.
- **`verify-cash-commerce`:** ya cubre el 409 por API y no cambia.

## Revisiones
- **`revisor`.**
- **`seguridad`:** toca la confirmación de una venta, que es dinero.

## Flujo
1. El ok de Agus a este plan y a las preguntas 1 a 3.
2. Implementación en `apps/web`: función, modal y tests.
3. Verificación completa del carril normal, con navegador, y las revisiones.
4. `review.md`, la fila en `PLAN_IMPLEMENTACION.md`, el PR, el CI y el merge.
