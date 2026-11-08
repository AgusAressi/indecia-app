# D-44 · Búsqueda por número, "Dejar a cuenta corriente" y mensaje de D-42

> 08/11/2026. Rama `tp2/d44-busqueda-cuenta-corriente`. Plan v2 aprobado por Agus.

## 1. Búsqueda por número de comprobante
- **Formatos confirmados en el código:**
  - ventas del sistema: `0002-NNNNNNNN` (`ticketNumber`, D-34);
  - histórico de Loguisoft: `PPPP-NNNNNNNN`, con cualquier punto de venta de 4 dígitos (`sales-history.ts`).
  - Como todas las ventas de un origen empiezan igual, la búsqueda por prefijo no acota: se usa la coincidencia exacta.
- **Normalización** (`normalizeSaleNumber`): `1234`, `2-1234` y `0002-00001234` dan `0002-00001234`. Completa con ceros; si no viene el punto de venta, usa el actual.
- **Administración, sin período:** coincidencia exacta sobre el índice único de `Sale.number`. Un texto que no es un número de comprobante sigue pidiendo período (`SALES_PERIOD_REQUIRED`).
- **Sin cambios:** con período, la búsqueda parcial sigue como hoy; la vendedora sigue viendo solo su día.
- **Histórico:** queda pendiente hasta que Agus confirme en el local los puntos de venta de `HistoricalSale`. Si hay uno solo (0001), número exacto con ese punto; si hay más, número exacto en cada punto existente. Hasta entonces sigue pidiendo período.

## 2. Botón "Dejar a cuenta corriente"
- **Cuándo aparece:** cliente con cuenta corriente y un único efectivo.
- **Qué hace:** muestra "Importe a aplicar", y lo que no se aplica queda a cuenta corriente.
  - Con 0 o vacío no se manda ningún cobro: la venta va entera a cuenta corriente.
  - "Cobrar todo" vuelve al modo normal.
- **Descuento por medio de pago (D-5):** si lo aplicado no cubre el total, no corresponde (lo decide el servidor). La vista previa se recalcula al cambiar el importe y avisa: "Al dejar saldo a cuenta corriente se pierde el descuento por medio de pago (…). Para conservarlo, cobrá todo."
- **Defensa en la API:** una venta sin cobro, a un cliente sin cuenta corriente o a consumidor final, se rechaza y no registra nada. Lo prueba un test.

## 3. Mensaje de D-42
`PAYMENT_SHARED_WITH_OTHER_SALES` dice "otras ventas o saldos iniciales", en la API y la web, porque también se dispara si el cobro pagó un saldo inicial.
