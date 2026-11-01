# Productos: importación aprobada y códigos de barras manuales

Actualización posterior: [clasificación de granel/unidad](22-clasificacion-unidad-granel.md). La modalidad pendiente de este documento describe el estado inicial de la importación.

## Resultado acordado

Se conservan los2.044 productos y códigos internos, incluidos los cinco pares de descripciones repetidas. Los diez productos que comparten código de barras quedan **sin código**, en ambos miembros de cada par, para completarlo manualmente. No se conserva el código en un supuesto ganador ni se generan reemplazos aleatorios. El original se conserva únicamente en evidencia privada.

Resultado esperado:2.044 productos/SKU,1.415 códigos únicos conservados y629 productos sin barras (619 vacíos de origen más10 eliminados por conflicto). Todos quedan con modalidad PENDING. No se infiere unidad/granel por nombre, stock, precio o barcode.

Stock de origen conservado exactamente en Decimal(30,12), incluidos221 negativos y245 valores con más de tres decimales. No se convierte ni redondea. No se crearon movimientos ni aperturas de inventario operacional: la clasificación y el circuito de stock se resolverán después. PrecioVenta1 se conserva como base y PrecioCostoFinal como costo de origen, con el resto en evidencia privada. No se modifica precio por listas o promociones.

Categorías:14 rubros raíz y75 subrubros asociados a su padre, sin fusionar subrubros de rubros distintos. Se conservan marcas heredadas y fuentes. No se inventan variantes, lotes o vencimientos. Se mantienen pendientes los seis códigos del histórico de ventas ausentes del catálogo.

## Implementación

Migración aditiva 202611010003_products_import. Unit incorpora PENDING preservando UNIT/KG existentes. SaleLine tiene CHECK que impide PENDING como instantánea de una línea de venta. El catálogo almacena sourceStock/sourceCost por separado; no presume stock operativo validado ni venta habilitada.

Trazabilidad en lote,2.044 filas y2.044 correspondencias externas. El archivo debe coincidir con el checksum aprobado y mantenerse fuera del repo. Importación transaccional, bloqueada e idempotente: repetir devuelve already-applied y no pisa códigos manuales posteriores. Sin importación pública por HTTP. No se tocan Personas, cuentas de acceso ni saldos financieros.

## Consulta y edición

Productos y stock permite buscar por nombre, código, barras, marca o categoría. Se muestra modalidad pendiente y Stock origen sin rótulos por unidad/kg. Los valores decimales se devuelven como texto para conservar precisión.

Administrador y superadmin pueden consultar costos y editar código de barras. Vendedor consulta catálogo sin costos ni edición. La API excluye el costo incluso del SELECT de vendedor. Cambios de barras exigen sesión vigente, permiso, Origin, CSRF y auditoría; el código se guarda como texto con ceros iniciales. Reemplazar por vacío lo quita. Un código asignado a otro producto devuelve409 y no se apropia del ajeno. Otras propiedades como unidad o costo no se pueden cambiar mediante este endpoint.

## En tu computadora (PowerShell)

Tu base es independiente de la base cloud de desarrollo. Guardar el **archivo nuevo completo** fuera del repositorio, sin editarlo. No usar el archivo anterior de500 productos. Si el navegador agregó (1) u otro sufijo al nombre, cambiar la ruta del comando.

Con Docker abierto, detener npm run dev con Ctrl+C, entrar en Indecia y ejecutar uno por uno:

```powershell
git pull --ff-only
npm ci
npm run db:up
npm run db:generate
npm run db:migrate
npm run products:preview -- "$HOME\Downloads\json productos logui.txt"
npm run products:apply -- "$HOME\Downloads\json productos logui.txt"
npm run dev
```

Preview debe mostrar products2044, pendingUnits2044, barcodes1415 y clearedBarcodes10. Apply debe informar mode=applied o already-applied. Dry-run no inserta datos. Si falla un comando, no continuar con el siguiente. Los modos están fijados en los scripts para evitar que PowerShell/npm consuma --apply, como ocurrió en Personas.

Ingresar y abrir Productos y stock. Revisar2.044 productos y modalidad pendiente. Los códigos compartidos se cargan manualmente desde Editar barras con Agustín o la dueña. No repetir bootstrap ni importar Personas de nuevo.

## Verificación

Prisma generate/validate, typecheck, compilación y23 pruebas pasan (21 API,2 cliente). MySQL de desarrollo recibió2.044 productos y1.415 barras; los diez afectados quedaron vacíos. Se verificaron las2.044 cantidades exactas, sin movimientos de inventario, y una segunda ejecución sin duplicados. La edición manual y su persistencia ante reimportación se comprobaron con datos de prueba, junto con conflicto409 y exclusión de costos del vendedor. Chromium confirmó navegación al catálogo, búsqueda y borrado manual de barras con administrador, y la vista móvil de vendedor sin costos ni controles de edición. Las cuentas y cambios de prueba se eliminaron; el catálogo aprobado permanece.

Los archivos originales y las vistas privadas no se suben a GitHub. Los datos reales se cargan en cada base local mediante CLI, no mediante git pull. Esta entrega no clasifica unidad/granel ni implementa ventas todavía.
