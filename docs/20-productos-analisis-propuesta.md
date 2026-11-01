# Productos: análisis y modelo propuesto para aprobación

**Estado: propuesta aprobada con todos los productos separados y barras compartidas vacías. Ver [implementación y uso local](21-productos-importacion-aprobada.md).** Registro del análisis previo, cuando todavía no se había importado ni cambiado el esquema. El usuario confirma que Loguisoft no distingue unidad y granel: la modalidad se resolverá más adelante. No se infiere por descripción, precio, cantidad fraccionaria ni flags constantes de la fuente.

Original y vista identificable con precios/costos quedan fuera del repositorio. Esta documentación contiene estadísticas y estructura; no filas del catálogo ni importes individuales.

## Cobertura del archivo recibido

Archivo JSON de 6.661.590 bytes, con 17 arrays concatenados: 500 + quince bloques de100 +44. Total **2.044 registros**, cada uno con91 campos; ProductoID y Codigo son únicos en los2.044. SHA-256: 7d814895027250c217a2ba65aad92bfb34bb6858a1f05216eb85e560d184b8bf.

Contiene los500 IDs del archivo anterior. Los939 nombres del PDF coinciden exactamente con las descripciones de los939 registros con stock positivo; además, PrecioVenta1 coincide con los939 precios impresos al comparar centavos. Esto explica la diferencia de alcance entre fuentes y respalda ese precio principal, sin demostrar por sí solo que no falten productos del sistema.

Cubre745 de los751 códigos del reporte de ventas julio–octubre. Faltan0,1933,1935,1936,1938,2102: aparecen en55 líneas de51 comprobantes. No inventar productos ni descartar ventas; conservar esas referencias como pendientes al importar histórico. Todos los registros traen Eliminado=false: no demuestra cobertura de eliminados/inactivos.

## Hallazgos

| Área | Resultado | Tratamiento propuesto |
|---|---|---|
| Identidad | 2.044 IDs y códigos únicos | Una correspondencia por ID; código comercial como texto |
| Descripción | Cinco pares repetidos,10 registros | Conservar todos separados; no aplicar la deduplicación de Personas |
| Barras | 1.425 informados,1.420 distintos;619 vacíos | Texto con ceros iniciales; no generar ni reemplazar automáticamente |
| Barras compartidas | Cinco pares de productos con nombres distintos | Resolver propiedad del código antes de habilitar búsqueda inequívoca por escáner; no eliminar productos |
| Espacios en barras | Un valor con espacios externos | Conservar original; normalización propuesta marcada para revisión |
| Simbología | Tras recortar espacios:3 no numéricos y9 de longitudes fuera8/12/13/14 | No confundir con inválido: pueden ser códigos internos u otra simbología |
| GTIN candidato | 1.416 numéricos de longitud estándar,7 no cumplen dígito de control | Incidencia solo si se interpreta como GTIN; no borrar ni cambiar código sin revisar |
| Stock | 939 positivos,884 cero,221 negativos | Conservar signos, sin ajustar negativos a cero |
| Precisión stock | 342 fraccionarios;245 requieren más de3 decimales | Preservar precisión de origen. Diferencia máxima al redondear a3 decimales:0,0005 en cantidad de origen; no redondear sin acuerdo |
| Depósito | SaldoDeposito=0 y listado por depósito nulo en todos | No usar ese cero como existencia inicial; Saldo es candidato, pendiente de conciliación |
| Precio principal | PrecioVenta1 positivo en2.037 y cero en7 | Candidato a precio principal. Los siete ceros requieren revisión antes de habilitar precio operativo |
| Costo final | PrecioCostoFinal positivo en2.033 y cero en11 | Conservar con sus demás campos de costo/impuestos; no validar márgenes desde un nombre de campo |
| Otros precios | Venta2=Venta3 en todos;1.944 ceros y100 positivos | No mapear automáticamente a mayorista/promoción ni interpretar cero como venta gratuita |
| PrecioLista/Final | Cero en todos | No elegirlos como precio base |
| Rubros |14 rubros,67 nombres de subrubro,75 rutas rubro/subrubro | Mantener jerarquía por ruta, no por nombre de subrubro global |
| Subrubros homónimos | Siete nombres pertenecen a más de un rubro | No fusionar categorías de padres distintos |
| Marca |266 valores de nombre distintos | Conservar etiqueta heredada; revisar valores genéricos antes de crear catálogo de marcas |
| Proveedor | ProveedorNombre vacío | No asociar proveedor por similitud de nombre/código sin una referencia verificable |
| Variantes | Sin listas estructuradas de talle/color o variantes utilizables | No agrupar por palabras de descripción ni inventar variantes |
| Lotes/vencimientos | Ausentes | Fecha desconocida; carga manual futura, sin fechas ficticias |
| Actualización | Fechas día/mes/año,28/08/2025–29/10/2026 | Parsear explícitamente y conservar fuente; no inventar instante/hora |

La fracción de stock no prueba que un artículo sea granel. PrecioPorKilos=false y Kilos=0 en todos carecen de capacidad para clasificar; se descartan como criterio operativo conforme a la aclaración del usuario. Tampoco se toma código de barras como prueba de modalidad.

## Modelo conceptual propuesto

1. **Producto/SKU independiente por ID de origen:** conservar2.044 registros. Permitir familias/variantes posteriormente, manteniendo referencias estables. Descripciones iguales no son prueba de misma mercadería.
2. **Modalidad PENDIENTE en todos:** información explícita, separada de los valores unidad/kg. No asignar UNIT por defecto ni convertir automáticamente a KG. El esquema actual exige UNIT/KG: antes de importar habrá que aprobar y crear representación de pendiente (por ejemplo unidad nullable + estado de clasificación). Este documento no cambia ese esquema.
3. **Precio de origen:** PrecioVenta1 como candidato a precio base, con moneda ARS confirmada por negocio, sin rotular por unidad/kg/100g mientras no se clasifique. Conservar el resto de precios/costos como evidencia; no recalcular precios con margen ni duplicar ajustes impositivos.
4. **Stock de origen separado de existencia operacional validada:** conservar Saldo exacto, su signo y fecha/corte de importación. No convertir, redondear ni crear una cantidad en kg/unidades asignada arbitrariamente. La representación precisa del saldo heredado se definirá en la migración de esquema aprobada. Las reglas de venta/descuento de stock para modalidad pendiente se diseñan después; no se activan conversiones o etiquetas por100g por suposición.
5. **Rubros/subrubros por ruta completa** y marca heredada independiente. No usar SubRubroCajaID como categoría de producto solo por el parecido del nombre: puede corresponder a clasificación contable.
6. **Barras con estado de revisión:** preservar todos los valores originales. Códigos únicos pueden prepararse como identificadores candidatos; compartidos o dudosos permanecen como datos heredados/incidencias sin forzar unicidad ni borrar productos. Definir simbología de etiqueta después.
7. **Lotes y vencimientos desconocidos:** no generar fechas ni códigos de lote de proveedor. Al ingresar nueva mercadería se registrarán sus datos reales según circuito acordado.
8. **Trazabilidad privada:** archivo/checksum, fila/bloque, ID/código, correspondencias e incidencias. No copiar campos de usuario actualizador o datos de autenticación a la interfaz del vendedor. Precios de costo y detalles financieros solo para administrador/superadmin.

### Ejemplo ficticio de vista previa

No es un producto real ni un payload ejecutable. No presupone aprobación de unidades, precios o movimientos.

```json
{
  "origen": { "sistema": "Loguisoft", "id": "ID_ORIGEN", "codigo": "CODIGO_ORIGEN" },
  "producto": { "descripcion": "Producto de ejemplo", "rubro": "Rubro origen", "subrubro": "Subrubro origen", "marca": "Marca origen" },
  "modalidadVenta": "PENDIENTE",
  "precioBaseOrigen": { "campo": "PrecioVenta1", "moneda": "ARS", "baseUnidad": "PENDIENTE" },
  "stockOrigen": { "cantidad": "VALOR_EXACTO_ORIGEN", "unidad": "PENDIENTE" },
  "barras": { "valorOriginal": "CODIGO_SI_EXISTE", "estado": "POR_REVISAR" },
  "lotes": [],
  "vencimientoConocido": false
}
```

## Qué revisar antes de aprobar

- Conservar los2.044 IDs separados, incluidos los cinco pares de nombres iguales; decidir excepciones por ID si se quieren fusionar. No heredar la regla «quedarse con el último» de Personas.
- Usar PrecioVenta1 como precio base candidato y mantener otros precios/costos como origen, sin asignar listas especiales automáticamente.
- Mantener modalidad pendiente y todas las cantidades sin conversión/redondeo; resolver unidad/granel después, como indicó el usuario.
- Revisar los cinco códigos compartidos y precios cero en la vista privada. Se pueden conservar como incidencias pendientes sin perder el resto del catálogo; acordar cómo quedarán las búsquedas/ventas antes de habilitarlas.
- Conservar referencias de los seis códigos históricos faltantes para revisarlas al migrar ventas; este archivo no aporta sus maestros.

**No se ejecutó migración ni se alteró base de datos, esquema o código de negocio.** Tras aprobar la propuesta se preparará el cambio de esquema y un dry-run antes de aplicar la importación autorizada. Productos no está operativo todavía.
