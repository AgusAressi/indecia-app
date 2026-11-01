# Modelo conceptual propuesto

No es un esquema definitivo ni una migración ejecutable.

| Área | Entidades y relaciones |
|---|---|
| Acceso | usuarios, roles, permisos, sesiones, eventos de auditoría |
| Personas | personas y roles comerciales múltiples; perfiles cliente/proveedor/empleado; cliente con cuenta corriente habilitable y lista de precios |
| Catálogo | productos, variantes vendibles/SKU, códigos de barras, categorías/subcategorías, unidades y conversiones, listas y precios |
| Inventario | depósito, lotes con vencimiento, movimientos de stock y asignaciones de lotes a líneas de venta |
| Ventas | ventas, líneas con descripción/precio/descuento históricos, aplicaciones de cobros, descuentos |
| Tesorería | cuentas de efectivo/bancos/procesadores, cobros, medios de pago, transferencias, comisiones, liquidaciones y conciliaciones |
| Compras | documentos de proveedor, vencimientos de pago, recepciones y líneas; recepción y deuda vinculables sin duplicar stock ni obligaciones |
| Gastos | rubros/subrubros, gastos, obligaciones y aplicaciones de pagos |
| Turnos | apertura, movimientos asociados, saldo esperado, efectivo contado, diferencias y confirmación |
| Gestión futura | promociones, metas mensuales, asistencias, liquidaciones de sueldo y pagos |
| Migración | ejecuciones, archivos/checksums, filas de origen, correspondencias de claves, incidencias y conciliaciones |

Una persona puede ser cliente y proveedor. Un cobro puede aplicarse parcialmente a una venta; puede cubrir varias ventas; queda pendiente decidir anticipos o sobrantes a cuenta. La venta no implica que el dinero esté acreditado. Separar pendiente de cliente y pendiente del procesador de tarjetas. Una transferencia entre cuentas no es una venta ni un gasto.

Las recepciones alimentan stock; una factura o deuda por sí sola no debe volver a ingresarlo. Guardar vencimiento por lote, pues un producto puede tener varias fechas. Propuesta FEFO para sugerir lote; reglas de selección física y mercadería sin fecha pendientes. No inventar lotes ni vencimientos en la migración.

Códigos internos únicos, generados con verificación de colisiones. No presentarlos como códigos oficiales GS1. Peso manual confirmado: kg con tres decimales y etiquetas con precio por 100 g. Confirmar compatibilidad del lector antes de implementar etiquetas.

Mantener movimientos auditables y correcciones con contramovimientos; evitar borrado de operaciones confirmadas. Decidir reglas de corrección con los responsables.
