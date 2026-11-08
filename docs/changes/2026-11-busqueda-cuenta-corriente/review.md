# D-44 · Revisión al cerrar

> 08/11/2026. Rama `tp2/d44-busqueda-cuenta-corriente`. Plan: [`plan.md`](plan.md).

## Qué quedó hecho
- **Búsqueda por número, ventas del sistema:**
  - sin período, administración busca la coincidencia exacta del número normalizado (`normalizeSaleNumber` en la API, `exactSaleNumber` en la web, con la misma regla);
  - con período, la búsqueda parcial sigue como antes;
  - la vendedora no cambia;
  - en la pantalla: botón "Cualquier fecha", aviso, y el resumen dice "cualquier fecha, comprobante …".
- **Botón "Dejar a cuenta corriente":**
  - el modo vale solo con un cliente con cuenta corriente y un único efectivo (`onAccountMode`);
  - con importe 0 o vacío no se manda ningún cobro, y "Entregó" se oculta y se vacía, así no se descarta plata sin aviso (obs. 1 del `revisor`);
  - el aviso del descuento perdido sale de la cotización del servidor, y "Cobrar todo" vuelve al modo normal;
  - cambiar el medio de pago quita el modo (obs. 3).
- **D-42:** el mensaje dice "otras ventas o saldos iniciales".

## Pendiente
**Búsqueda en el histórico de Loguisoft:** sigue pidiendo período hasta que Agus confirme en el local los puntos de venta de `HistoricalSale`:
- si hay uno solo (0001), número exacto con ese punto;
- si hay más, número exacto en cada punto existente.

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
- **Pregunta para Agus (obs. 7):** sin período, la búsqueda exacta respeta los filtros de cliente y vendedor que hayan quedado cargados. ¿Se ignoran en ese caso?
