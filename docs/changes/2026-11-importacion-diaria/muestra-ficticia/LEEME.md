# Muestra ficticia de la exportación diaria de Loguisoft

Armada por la IA de Cowork el 13/11/2026 a partir de la estructura del listado real "Listado de Detalles de
Comprobantes de Ventas entre Fechas" del 12/11/2026. **Todos los datos son inventados**; el archivo real no se copia
al repo (CLAUDE.md, regla de datos reales).

## Cómo llega el archivo
- Loguisoft (o Excel al guardarlo) genera un `.xls` que en realidad es una página HTML "de marcos" y una carpeta
  `<nombre>_archivos/` con `sheet001.htm` (los datos), `tabstrip.htm`, `stylesheet.css` y `filelist.xml`.
- `sheet001.htm`: `charset=us-ascii`; acentos y "…" como entidades HTML (`&Eacute;`, `&Ntilde;`, `&#8230;`);
  celdas vacías como `&nbsp;`; textos largos con saltos de línea dentro de la celda (normalizar espacios).
- Separador decimal coma; en los datos no aparece separador de miles (el estilo declara punto). Fecha `dd/mm/aaaa`.
- Una fila de encabezados y después **una fila por renglón**; el comprobante se repite en cada renglón; **no hay
  subtotales ni totales**; las filas **no vienen ordenadas** por número de comprobante. Al final hay una fila oculta
  vacía (`display:none`) que hay que ignorar.

## Columnas
| Columna | Formato | Notas |
|---|---|---|
| Fecha | `dd/mm/aaaa` | Sin hora |
| TipoComprobante | texto | En la muestra real solo "COMPROBANTE DE VENTA". Falta saber qué otros tipos aparecen (notas de crédito, anulaciones) |
| NroComprobante | `PPPP-NNNNNNNN` | Punto de venta 0001. Clave para la idempotencia junto con el origen |
| Cliente | texto (nombre) | "CONSUMIDOR FINAL" o el nombre. **No trae código ni DNI**: emparejar por nombre es frágil |
| Vendedor | texto (nombre) | Hay que mapearlo a un usuario de Indecia |
| FormaPago | `CONTADO` o `CTA. CTE.` | **No distingue efectivo, débito, QR ni transferencia, ni pagos mixtos** |
| Codigo | entero | Código de producto de Loguisoft |
| ProductoServicio | texto | Descripción |
| Cantidad | decimal con coma | Fraccionada en los productos a granel (kg) |
| Total | decimal con coma | Total del renglón, **ya con descuentos**; no trae precio unitario ni descuento aparte |
| Observacion, ObservacionInterna | texto | Normalmente vacías |
