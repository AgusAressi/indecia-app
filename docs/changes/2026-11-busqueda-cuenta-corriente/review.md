# D-44 · Revisión al cerrar

> 08/11/2026. Rama `tp2/d44-busqueda-cuenta-corriente`. Plan: [`plan.md`](plan.md).

## Qué quedó hecho
- **Búsqueda por número, ventas del sistema:**
  - sin período, administración busca la coincidencia exacta del número normalizado (`normalizeSaleNumber` en la API, `exactSaleNumber` en la web, con la misma regla);
  - con período, la búsqueda parcial sigue como antes;
  - la vendedora no cambia;
  - en la pantalla: botón "Cualquier fecha", aviso, y el resumen dice "cualquier fecha, comprobante …";
  - sin período, ignora los demás filtros y avisa cuáles (D-52).
- **Botón "Dejar a cuenta corriente":**
  - el modo vale solo con un cliente con cuenta corriente y un único efectivo (`onAccountMode`);
  - con importe 0 o vacío no se manda ningún cobro, y "Entregó" se oculta y se vacía, así no se descarta plata sin aviso (obs. 1 del `revisor`);
  - el aviso del descuento perdido sale de la cotización del servidor, y "Cobrar todo" vuelve al modo normal;
  - cambiar el medio de pago quita el modo (obs. 3).
- **D-42:** el mensaje dice "otras ventas o saldos iniciales".

## Búsqueda en el histórico de Loguisoft
- **Dato de Agus (09/11/2026, consulta en el local):** `HistoricalSale` tiene un solo punto de venta, `0001`, con 385 ventas. Se confirma el supuesto.
- **Qué hace:** sin período, administración busca el número exacto sobre el índice único `(source, number)`. Sin punto de venta, usa `0001` (`ARCHIVE_POINT_OF_SALE`).
  - `1234`, `1-1234` y `0001-00001234` dan el mismo comprobante.
  - Ignora los demás filtros y avisa cuáles (D-52).
  - La vendedora sigue sin acceso al histórico (403).
- **Tests:** `sales-query.test.ts` y `sales-history-db.test.ts` (MySQL, con datos ficticios en una transacción que se deshace):
  - las tres formas encuentran la misma venta;
  - con filtros que no coinciden, aparece igual;
  - un número inexistente no trae nada, y un número `2-…` (del sistema) no aparece en el histórico;
  - la vendedora recibe 403.
- **Ojo:** el CI no corre los tests de MySQL (`TICKET_DB_TEST` y `SALES_HISTORY_DB_TEST`). Se corren en la verificación local, contra `indecia-test-db`.

## Tests
- **API:**
  - `sales-query.test.ts`: normalización; búsqueda sin período; casos que siguen pidiendo período; histórico; vendedora.
  - `ticket-db.test.ts` (MySQL): las tres formas encuentran una venta del año 2000; un número inexistente da vacío.
- **`verify-cash-commerce` (MySQL):**
  - jueves con un cliente con cuenta corriente: deja saldo → sin 5 %; cobra todo → con 5 %; importe 0 → sin cobro;
  - una venta sin cobro, a un cliente sin cuenta corriente o a consumidor final, da 400 para los dos roles y no registra nada en seis tablas;
  - un cobro que pagó una venta y un saldo inicial: 409 con el mensaje nuevo, sin revertir ni anular.
- **Web:**
  - `payment-rows.test.ts`: el modo, el cuerpo y el importe en cero;
  - `sale-rules.test.ts`: el texto del descuento perdido;
  - `sales-api.test.ts`: número completo y sin fechas vacías;
  - `api.test.ts`: el mensaje de D-42.
- **Navegador** (datos ficticios, `indecia_flow_ui_dev`; administración, fecha del jueves 05/11 con motivo):
  - **Cobra todo:** $1.900 con "Descuento por medio de pago: jueves 5 %".
  - **Dejar a cuenta corriente con $1.000:** $2.000 con el aviso "se pierde el descuento"; confirmada como 0002-00000001 ($1.000 en efectivo y $1.000 a cuenta).
  - **Importe 0:** "Entregó" se oculta; confirmada como 0002-00000002, sin cobro y con $2.000 a cuenta.
  - **Búsqueda:** "2-1" sin fechas encuentra 0002-00000001.
  - **Cliente sin cuenta corriente:** el botón no aparece.
  - **Celular (375 px):** sin desplazamiento horizontal.
  - **Log de la API:** sin errores.

## Revisión (`revisor`: aprobado, sin bloqueantes)
- **Aplicadas:**
  - obs. 1: "Entregó" con importe 0;
  - obs. 2: resumen sin fechas;
  - obs. 3: el modo se quita al cambiar el medio;
  - obs. 4: `aria-describedby` solo con el aviso;
  - obs. 6: comentario cruzado entre las dos normalizaciones.
- **Sin cambios:** obs. 5. Con un solo extremo del período, el servidor responde `SALES_PERIOD_REQUIRED` con un mensaje que lo explica.
- **Obs. 7 → D-52 (Agus, 08/11):** la búsqueda exacta sin período ignora los filtros de cliente, vendedor y estado. La respuesta trae `ignoredFilters` y la pantalla avisa cuáles se ignoraron. El alcance por rol no cambia.
  - **Tests:** `sales-query.test.ts` y `ticket-db.test.ts` (MySQL). Con filtros que no coinciden, administración igual encuentra el número. La vendedora encuentra la venta que registró hoy, y deja de verla si la venta es de otro día.

## Agregado D-52 (revisión y verificación)
- **`revisor`:** aprobado, sin bloqueantes.
  - Confirmó que la vendedora no puede salir de su alcance: ni con `source`, ni con período parcial, ni con un rol leído del cliente.
  - Aplicadas: la obs. 6 (el aviso se calcula una vez) y la obs. 7 (`ignoredFilters` tipado igual en la API y la web).
  - **Obs. 8, decisión de Agus (09/11):** mientras la búsqueda sea exacta (número completo, sin Desde ni Hasta), cliente, vendedor y estado se ven desactivados, sin borrar lo cargado. Al volver a una búsqueda parcial, se reactivan con sus valores. El aviso se mantiene (`exactSalesSearch`, con test).
- **Verificación:** typecheck; `npm test` (API 124, web 47); build; los 5 `verify-*.mjs` y los 2 tests de MySQL.
- **Navegador:** "1" con cliente y vendedor que no coinciden encuentra 0002-00000001, con el aviso "no se aplicaron los filtros de cliente y vendedor".

## Agregado del histórico y filtros desactivados (09/11/2026)
- **`revisor`:** aprobado, sin bloqueantes.
  - Aplicadas las mejoras 1 (comentario cruzado de los puntos de venta) y 2 (`aria-describedby` en los filtros desactivados).
  - **Mejora 3, decisión de Agus (09/11):** con un número completo y una sola fecha cargada, la pantalla pide la otra en lugar de mandar el pedido. Muestra el aviso "Completá Hasta (o Desde), o dejá las dos fechas vacías…" (`salesDateRequired`, solo en la web).
    - **Test:** `sales-api.test.ts`.
    - **Navegador:** con "1" y solo Desde, el formulario no es válido y no sale ningún pedido; con las dos fechas, sí.
- **Verificación:**
  - typecheck; `npm test` (API 124 y 3 omitidos, web 47); build;
  - 3 tests de MySQL, `verify-cash-commerce`, `verify-abm`, `verify-procurement` y `verify-auth`;
  - navegador: filtros desactivados con número completo y sin fechas; reactivados con "1a"; aviso de 0001 en el histórico.
- **`verify-shared-shift` falla a veces en local (no es de este PR):**
  - Una de las 20 ventas concurrentes devuelve 503. El código que registró el script (D-45) es Prisma P2039 / `45028` "pool timeout": las 5 conexiones del pool estaban ocupadas más de 10 s.
  - No es un deadlock (1213) ni una espera de bloqueo (1205).
  - Falló 3 de 6 veces en esta rama y 1 de 3 en `main` (57f5efb), sin este cambio. El 08/11 había pasado 80 de 80.
  - En el CI de GitHub pasa.
  - **Decisión de Agus (09/11):** se mergea este PR, porque la falla también está en `main`. El pool se analiza en un PR aparte.
