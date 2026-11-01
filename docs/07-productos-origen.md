# Productos: análisis del JSON de Loguisoft

Inspección del archivo recibido `json productos logui.txt` el 31/10/2026. Se interpretó como datos mediante un parser JSON, sin ejecutar contenido. Datos originales y precios/costos individuales permanecen fuera del repositorio.

## Cobertura y estructura

El archivo es una lista JSON con exactamente **500 objetos**, cada uno con 91 campos. Hay 500 `ProductoID` y 500 `Codigo` distintos, sin duplicados de descripción normalizada en este archivo. Todos tienen `Eliminado=false`; esto no demuestra la existencia ni ausencia de productos inactivos fuera del archivo.

La completitud del catálogo **no está demostrada**. El conteo exacto de 500, frente a los 939 renglones con precio extraídos del PDF, justifica revisar límite de resultados, paginación y filtros del origen. La diferencia no prueba por sí sola una causa: los archivos pueden tener criterios o fechas distintos. Obtener el total informado por Loguisoft y todas las páginas antes de importar un maestro definitivo.

No se recibió información de paginación ni total del servidor dentro de esta lista. No se deben inventar parámetros o ejecutar solicitudes autenticadas al sistema viejo a partir del archivo.

## Calidad de los campos relevantes

| Campo/área | Hallazgo agregado | Consecuencia |
|---|---|---|
| Identidad | `ProductoID` y `Codigo` únicos en las 500 filas | Conservar ambos como claves externas; no sustituir la identidad del nuevo sistema por la descripción |
| Código de barras | 334 informados, únicos en este archivo; 166 vacíos | Guardar como texto, conservando ceros iniciales; no generar reemplazos para los existentes |
| Formatos de código | 285 de 13 dígitos, 43 de 12 y 6 de 8; todos los informados son numéricos | Longitud válida no prueba checksum o simbología; validarlos y probar el lector antes de imprimir |
| `CodigoPLU` | Cero en todos | No aporta identificación útil en esta exportación |
| Existencias `Saldo` | 16 negativos, 255 cero, 229 positivos; 53 cantidades no enteras | Conservar signo y precisión; revisar conciliación física antes de bloquear ventas sin stock |
| `SaldoDeposito` | Cero en todos | No usarlo como existencia inicial sin aclarar su semántica |
| Control de stock | `NoManejaStock=false` en todos | No demuestra reglas activas de bloqueo ni exactitud del inventario |
| Granel/unidades | `PrecioPorKilos=false` y `Kilos=0` en todos; `CantidadPorUnidad` nulo y cantidad proveedor cero en todos | No permite clasificar unidad/kg de forma fiable; requiere catálogo de unidades u otra respuesta del origen y revisión |
| Precio principal | `PrecioVenta1` informado, un precio cero y ninguno negativo | Candidato a precio principal, pendiente de conciliación con pantalla/PDF |
| Precios secundarios | `PrecioVenta2` y `PrecioVenta3` coinciden en todos; 471 ceros en cada campo | Cero puede representar precio no configurado; no importarlo como oferta gratuita ni asociarlo a listas de la captura sin validación |
| Otros precios | `PrecioFinal` y `PrecioLista` son cero en todos | No elegir esos campos para precio de venta |
| Costo | `PrecioCostoFinal` informado, tres ceros y ninguno negativo | Existen múltiples campos de costo con/sin IVA y descuentos; confirmar cuál usa el negocio antes de calcular márgenes |
| Rubros | 11 nombres de rubro y 45 nombres de subrubro, sin blancos | No se informan IDs de rubro claros; resolver identidad y jerarquía antes de crear categorías |
| Moneda | Nombre y símbolo nulos en todas las filas | ARS se conoce por confirmación de negocio; no por estos campos |
| Variantes | `ProductoTalleColorID=0` en todos; listas de variantes nulas | Esta respuesta no demuestra cómo se representan las variantes reales |
| Detalle por depósito | `ListadoProductoStockDeposito` nulo en todos | No hay desglose de existencias para validar contra `Saldo` |
| Fechas | `UltimaActualizacion` tiene formato textual día/mes/año | Conservar valor original y parsear explícitamente; no inventar hora ni zona |

El archivo contiene campos adicionales de proveedor, observaciones y usuario de actualización. No publicarlos en documentación ni logs. Revisar permisos para que costos/proveedores y metadatos sensibles no se expongan al vendedor.

## Mapeo propuesto, pendiente de validación

- `ProductoID` → correspondencia externa `(sistema=Loguisoft, entidad=producto, id_origen)`; ID interno independiente.
- `Codigo` → código comercial/SKU heredado como texto; `CodigoAlfa` y códigos de proveedor se conservan separadamente, sin inferir unicidad.
- `Descripcion` → descripción original y nombre de catálogo revisado; conservar texto fuente.
- `CodigoBarra` → códigos de barras de la variante vendible, validando unicidad global y checksum cuando corresponda.
- `RubroNombre` / `SubRubroNombre` → categorías con correspondencia explícita; no usar `SubRubroCajaID` como categoría de producto sin aclaración, porque su nombre indica posible clasificación contable.
- `PrecioVenta1` → precio base candidato con vigencia e historial. Mantener precisión de origen. El redondeo de venta final a pesos enteros se aplica según regla comercial, no destruyendo los precios de origen.
- Campos de IVA y costos → conservar en staging; definir costo operativo y tratamiento de impuestos con la dueña/contador. No recalcular precios a partir del margen hasta conciliar.
- `Saldo` → movimiento de apertura de inventario en fecha de corte únicamente tras conciliar; no importar históricos de stock que vuelvan a contabilizar esa apertura.
- `Eliminado` → estado heredado conservado, pendiente de obtener inactivos.
- Lotes/vencimientos → sin correspondencia disponible; marcar existencia inicial de origen sin vencimiento conocido y completar manualmente. No fabricar lotes o fechas.

Para granel, el negocio confirma kg en sistema, peso manual con tres decimales y precio por 100 g en etiquetas. No convertir automáticamente todos los productos a kg ni decidir por palabras en la descripción: el origen no identifica correctamente esa condición en este archivo.

## Validación necesaria antes de migrar

1. Obtener total del catálogo y todas las páginas, incluidos criterios de activos/inactivos y fecha de exportación.
2. Exportar unidades, variantes y existencias detalladas o identificar la respuesta JSON que las contiene.
3. Conciliar una muestra por unidad y granel contra Loguisoft, incluyendo precio de venta, IVA, costo, saldo y código de barras.
4. Revisar el precio principal cero, costos cero y stock negativo, manteniendo incidencias y resolución aprobada.
5. Unir con las ventas por código validado y mantener productos históricos que ya no estén activos, sin borrar su referencia.
6. Ensayar importación idempotente con archivo/checksum/fila, rechazos y correspondencias; no se ejecutó ninguna importación en esta revisión.

## Cruce preliminar con ventas recibidas

Comparación textual de `Codigo` con el reporte julio–octubre de 2026: 199 de los 751 códigos vendidos están en el JSON; 552 no están. Hay 301 códigos del JSON sin ventas en ese reporte. Es un control de cobertura, no identidad confirmada. Obtener catálogo completo y productos históricos; no descartar ventas sin correspondencia.
