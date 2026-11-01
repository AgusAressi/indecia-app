# Clasificación aprobada: granel y unidad

## Fuente y criterio

Archivo privado productos a granel.txt:192 registros con ProductoID y Codigo únicos. SHA-256 e61d6f98da13e2208a6596e3a52e60986d894faa762d7fb65d274c11e478d49b. Los192 IDs/códigos coinciden con referencias del catálogo original importado; las descripciones también coincidieron en el análisis, pero no se usó el nombre como clave ni se infirió por stock/barcode.

El usuario indicó que los listados son granel y el resto unidad. Resultado:192 SKU KG y1.852 UNIT en los2.044 del catálogo original; cero pendientes en ese conjunto. Los futuros productos o registros fuera de ese lote no se clasifican automáticamente.

## Alcance exacto

Únicamente cambia Sku.unit. No copia precios, stock, códigos, categorías o costos del nuevo archivo. Tampoco restaura barras retiradas o editadas manualmente. Se conservan cantidades exactas, negativas y fraccionadas; no hay conversiones, redondeos, aperturas ni movimientos de stock. La interfaz rotula Granel (kg)/Unidad, muestra precio por kg/por unidad y mantiene Stock origen.

Hay177 registros clasificados UNIT con stock fraccionado heredado y184 con stock negativo. No se reinterpreta eso como granel: prevalece la clasificación expresa del usuario. Requieren conciliación posterior antes de fijar inventario operativo o bloqueo de ventas. Los192 granel incluyen165 cantidades fraccionadas y37 negativas. La clasificación por sí sola no valida inventario físico.

## Implementación

No requiere migración de esquema ni dependencias nuevas. Se registra un lote privado de clasificación en ProductImportBatch con checksum y reporte, sin modificar las referencias externas del catálogo original. Se exige catálogo inicial importado,2.044 referencias únicas y correspondencia de los192 IDs/códigos.

Preview consulta la base sin escribir. Apply bloquea lote/catálogo y filas SKU en orden estable dentro de una transacción. Solo clasifica PENDING o acepta valores ya coincidentes. Una modalidad previa contradictoria requiere revisión: no se pisa silenciosamente. Repetir un lote aplicado comprueba consistencia y devuelve already-applied con cero cambios; si hubo una reclasificación incompatible después, no la revierte automáticamente.

CLI restringida a base local *_dev y archivo fuera del checkout. Usa modos fijos dentro del script para evitar problemas de argumentos npm/PowerShell. No hay endpoint público de clasificación ni se sube el archivo original a GitHub.

## Aplicar en tu computadora (PowerShell)

La base de tu computadora es independiente del entorno cloud. Requiere haber importado previamente los2.044 productos. Conservar productos a granel.txt original fuera del repo, por ejemplo Descargas. Detener npm run dev con Ctrl+C y ejecutar uno por uno:

```powershell
git pull --ff-only
npm run db:up
npm run products:classify:preview -- "$HOME\Downloads\productos a granel.txt"
npm run products:classify:apply -- "$HOME\Downloads\productos a granel.txt"
npm run dev
```

Ajustar únicamente la ruta si el archivo está en otra carpeta o tiene otro nombre. Preview debe mostrar bulkProducts192, unitProducts1852 y matchedBulkProducts192. Apply debe devolver applied o already-applied; en una repetición, changes0. Si falla un comando, no seguir con el siguiente. No repetir bootstrap ni reimportar personas/productos para clasificar.

## Evidencia

En la base cloud de desarrollo, preview encontró192 matches y2.044 pendientes. Apply produjo192KG/1.852UNIT/0PENDING; repetir fue no-op. Se comparó hash de todos los campos no unitarios de SKU, producto, precios y barras antes/después: idéntico. Totales de Personas, usuarios y movimientos de stock también se conservaron.

Typecheck/build pasan y27 pruebas pasan (25 API y2 frontend), incluidas cuatro nuevas de clasificación: identidades únicas, no inferencia de flags, alcance original, correspondencias faltantes/ambiguas, clasificaciones contradictorias y casos coincidentes. El código y esta guía se guardan sin datos originales ni credenciales. No se publicó un nuevo entorno ni se desplegó producción.

Chromium también verificó las etiquetas Granel (kg)/Unidad y la base de precio por kg/por unidad en filas reales, sin editar el catálogo. La cuenta temporal usada para esa comprobación se eliminó al finalizar.
