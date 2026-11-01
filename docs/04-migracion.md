# Análisis preliminar de exportaciones

Archivos recibidos el 31/10/2026, tratados como datos. Los XLS contienen tablas HTML, no libros binarios de Excel; se analizaron sin ejecutar contenido. Originales conservados fuera del repositorio.

## Personas

290 filas: 149 CLIENTE, 53 PROVEEDOR y 88 CLIENTE Y PROVEEDOR. Once columnas: nombre completo, fantasía, tipo contribuyente, documento, ingresos brutos, dirección, localidad, zona, teléfono, tipo persona y correo. Cinco repeticiones adicionales de nombres normalizados; no prueban identidad ni autorizan fusionar registros. No hay ID de origen explícito. Documentos vacíos o cero no son claves válidas. Conservar cada fila y resolver correspondencias revisadas.

## Productos

PDF de 20 páginas con 939 renglones que contienen descripción y precio de venta con IVA. Conteo de renglones extraídos, no de SKU únicos confirmados. No alcanza para migrar stock, costos, unidades, códigos de barras, categorías, listas alternativas ni vencimientos. Preferir exportación tabular completa. No inferir unidad por el nombre ni interpretar precio de granel como precio por kilogramo sin confirmación.

## Ventas

3.913 líneas, 1.516 combinaciones de tipo y número de comprobante y 751 códigos de producto distintos. Fechas del 01/07/2026 al 31/10/2026: cuatro meses. Todos los tipos observados son COMPROBANTE DE VENTA. FormaPago: CONTADO en 3.423 líneas y CTA. CTE. en 490; son líneas, no cantidades de cobros ni de ventas.

| Mes | Líneas | Suma de columna Total (ARS) |
|---|---:|---:|
| Julio 2026 | 1.131 | 7.437.376,05 |
| Agosto 2026 | 947 | 7.232.610,05 |
| Septiembre 2026 | 938 | 7.135.564,67 |
| Octubre 2026 | 897 | 6.996.688,22 |

Estas sumas son controles del archivo, todavía no ventas netas conciliadas: confirmar significado de Total, descuentos, cobertura y comprobantes excluidos. El reporte tiene fecha, tipo/número, cliente, vendedor, forma de pago, código/producto, cantidad, total y observaciones. No trae un identificador de línea ni cobros detallados. CONTADO no identifica medio real. No deduplicar líneas iguales automáticamente: pueden ser legítimas. Identificar archivo y número de fila para reproducir cada importación.

## Fuentes pendientes

Exportación maestra de productos y existencias; listas/precios asignados; saldos de clientes y proveedores con detalle abierto; cuentas y saldos; pendientes de tarjetas/QR y sus liquidaciones; historial restante hasta completar casi dos años; hoja de ingresos/egresos y artefacto de etiquetas. Google Drive/Sheets no está conectado mediante herramientas disponibles en esta sesión. Exportación temporal de la hoja permite continuar el análisis.

## Procedimiento propuesto

1. Inventariar archivos con fechas de cobertura y checksum, preservando originales en almacenamiento privado fuera de Git.
2. Cargar staging sin alterar datos fuente; normalizar fechas, decimales y claves con trazabilidad de fila.
3. Resolver duplicados y correspondencias con revisión; medir filas aceptadas, rechazadas y pendientes.
4. Migrar maestros y ensayar operaciones en ambiente de pruebas.
5. Conciliar cantidades, precios, ventas mensuales, cuentas corrientes y saldos por cuenta con la dueña.
6. Fijar fecha de corte. Historial anterior y saldos de apertura deben evitar contabilizar dos veces cobros, deudas y stock.
7. Importación final con corte de escrituras, respaldo, validación y plan de vuelta a Loguisoft. Evitar doble escritura sin conciliación.

El histórico puede migrarse por etapas después del lanzamiento, siempre preservando archivos y relaciones. Confirmar antes cómo conservar el acceso a Loguisoft y las exportaciones al cancelar el servicio.
