# Circuito de venta, cobro y cierre — propuesta v1

Diseño para revisar con la dueña y Agustín; no implementado. Las reglas indicadas como propuestas o pendientes no son decisiones del negocio. Se apoya en [alcance](01-alcance.md) y [reglas actualizadas](09-precios-cajas-reglas.md).

## Venta en el mostrador

1. El usuario abre o recupera su turno de caja menor. Se registra el fondo de efectivo inicial real. No se usa el saldo de caja mayor como saldo de apertura del turno.
2. Busca o escanea una variante vendible; el sistema muestra precio y existencias sin exponer costos ni márgenes al vendedor. Selecciona cliente o consumidor final. Solo un cliente registrado y habilitado puede quedar con deuda en cuenta corriente.
3. Para unidades, ingresa cantidad entera según unidad definida. Para granel, escribe kg con tres decimales, por ejemplo `0,125`. La etiqueta muestra precio por 100 g, pero el cálculo usa precio por kg.
4. El servidor determina reglas elegibles según cliente, productos/categorías, vigencia y día comercial. Entre lista, promoción y descuento por efectivo/transferencia aplica solamente el mayor descuento elegible. No acumula porcentajes. Las promociones concretas se crearán luego desde la aplicación.
5. Presenta renglones, descuento elegido y total final a pesos enteros. Propuesta pendiente: conservar precisión intermedia y redondear una vez el total, guardando ajuste separado. Falta decidir desempate cuando la fracción sea exactamente medio peso. No aplicar todavía una regla no aprobada para pagos mixtos o descuentos manuales.
6. Elige cobro inmediato por uno o varios medios, o saldo a cuenta corriente si el cliente está habilitado. Se muestran importe cobrado y saldo restante. No aceptar aplicaciones superiores al saldo pendiente; el tratamiento de anticipos o sobrantes está pendiente.
7. Al confirmar, el servidor vuelve a validar precio, permisos, elegibilidad, turno y cuenta corriente. Propuesta: si cambió la cotización desde la vista previa, solicitar nueva revisión del total en vez de confirmar silenciosamente otro importe.
8. Una transacción confirma venta, renglones, ajustes, movimientos de stock y los cobros inmediatos con sus aplicaciones y movimientos de cuentas. Si alguna validación falla, no deja una venta parcialmente confirmada. La confirmación local del cobro no demuestra por sí sola que el proveedor externo haya procesado el pago; registrar referencia y estado de verificación cuando corresponda.

Cada renglón conserva una instantánea de producto, código, unidad, cantidad, precio y ajustes aplicados. Cambiar mañana la lista o el nombre del producto no debe modificar una venta histórica.

## Stock y lotes

La venta confirmada descuenta stock una sola vez. Inicialmente se permiten existencias negativas, con advertencia visible y evento auditable. El bloqueo se habilitará después de conciliar inventario, por decisión operativa; no es una condición actual para vender.

Las nuevas recepciones registran lote y vencimiento. El stock existente sin información conserva estado de vencimiento desconocido. No inventar una fecha. Propuesta: sugerir primero el lote conocido de vencimiento más próximo, permitiendo identificar el lote realmente entregado; el procedimiento físico y las reglas para stock negativo o sin lote deben validarse antes de automatizar asignaciones. No bloquear la venta solo porque falta el vencimiento histórico.

## Cobros y aplicaciones

Un cobro identifica cliente, fecha, usuario, turno si corresponde y uno o varios componentes de medio de pago. Cada componente tiene importe, destino y referencia. Las aplicaciones distribuyen el total del cobro entre una o varias ventas del mismo cliente; una venta puede recibir varios cobros.

El backend controla que la suma aplicada no exceda lo efectivamente registrado ni los saldos de las ventas. Propuesta de primera versión: exigir aplicación completa, sin anticipos ni crédito sin asignar, hasta acordar el circuito de sobrantes. Una transferencia a MP aumenta MP; efectivo recibido aumenta caja menor; débito/crédito/QR Payway aumenta fondos pendientes de Payway. No implica acreditación inmediata en BICA.

Para recuperar una venta histórica y cobrarla, el vendedor ve únicamente datos necesarios del cliente, comprobante, importe pendiente y aplicación. Esto no habilita acceso general al histórico, costos, deuda de proveedores, saldos bancarios, caja mayor ni pendientes globales de tarjetas.

## Ejemplo reproducible de mostrador

Valores ilustrativos, no datos reales ni promociones precargadas. **Supuesto de cálculo pendiente de aprobación: comparar descuentos elegibles por renglón.** Este ejemplo muestra esa propuesta; no establece que el usuario ya haya elegido comparación por línea frente a total. Usa una promoción por producto y ningún descuento condicionado al medio de pago.

| Renglón | Cantidad | Precio base | Bruto | Descuentos elegibles | Elegido | Neto |
|---|---:|---:|---:|---|---:|---:|
| Producto a granel | 0,125 kg | $14.470/kg | $1.808,75 | Lista 5%; promoción 10% | 10% | $1.627,875 |
| Producto por unidad | 2 unidades | $2.350/unidad | $4.700 | Lista 5% | 5% | $4.465 |

Etiqueta del granel: $1.447 por 100 g. Subtotal neto: $6.092,875. Con la propuesta de redondear solo el total al peso más cercano, total final: $6.093; ajuste: +$0,125. Este caso no decide qué hacer con exactamente $0,50.

Cobro combinado: $2.500 en efectivo y $3.593 por débito Payway. Aplicación a la venta: $6.093; saldo pendiente: $0. Caja menor aumenta $2.500 y pendientes Payway aumenta $3.593. Stock disminuye 0,125 kg y 2 unidades. La comisión Payway no se inventa ni cambia el total que canceló el cliente.

Ejemplo separado de cuenta corriente: el mismo cliente tiene dos ventas con saldos pendientes de $3.200 y $2.700. Registra un cobro por transferencia a MP de $5.400, aplicado $3.200 a la primera y $2.200 a la segunda. MP aumenta una sola vez $5.400; saldos finales $0 y $500. Registrar aplicaciones no crea ingresos adicionales.

## Payway y acreditación

Al liquidar, relacionar cobros pendientes con operaciones/lotes cuando exista detalle suficiente. Guardar bruto, deducciones desglosadas y neto real. Cancelar el pendiente bruto con una contrapartida de acreditación neta en BICA y deducciones, conservando centavos bancarios. No registrar una nueva venta ni un nuevo cobro del cliente. No universalizar las tasas observadas en una muestra.

**Migración de pendientes heredados:** el usuario decidió realizarla el día anterior a empezar en el local; con lanzamiento previsto para el 1/12, el corte propuesto es 30/11/2026, coordinando el horario final de operaciones. No pedir este archivo como requisito actual del diseño. Preparar antes el formato y la conciliación; en el corte importar únicamente pendientes abiertos, sin duplicar acreditaciones ni volver a crear ventas históricas.

## Cierre de turno de efectivo

1. Mostrar al responsable los movimientos de su turno y efectivo esperado: fondo inicial + ingresos de efectivo − egresos de efectivo. Excluir transferencias bancarias, tarjetas y QR del efectivo a contar.
2. Registrar recuento físico y diferencia contra esperado. Una diferencia genera un ajuste con motivo y autor; no modificar cobros para ocultarla. La autorización para confirmar diferencias y su clasificación contable queda por definir.
3. Elegir fondo variable a conservar y registrar manualmente el excedente a trasladar a caja mayor. Una transferencia tiene dos movimientos vinculados: salida de caja menor y entrada de caja mayor. No es gasto ni modifica ventas.
4. Confirmar el turno con saldos esperado, contado, ajustes, transferencia y fondo retenido. Después el vendedor no puede editar sus movimientos; correcciones de administrador/superadmin requieren circuito auditable aún por acordar.

Ejemplo ilustrativo sin otros movimientos: fondo inicial $8.000 + cobro efectivo del ejemplo $2.500 = esperado $10.500. Se cuentan $10.500; diferencia $0. Se retienen $3.500 y se transfieren manualmente $7.000 a caja mayor. Caja menor termina con $3.500 y caja mayor aumenta $7.000. El vendedor puede registrar el traslado autorizado sin consultar el saldo global de caja mayor.

Pendiente de decidir si los dos turnos comparten una caja física y si el fondo retenido se transfiere al siguiente turno automáticamente o requiere aceptación. No permitir dos aperturas concurrentes sobre la misma caja sin una política explícita.

## Reintentos, concurrencia y auditoría

Propuesta técnica: cada confirmación lleva clave de idempotencia única y huella de solicitud. Repetir la misma solicitud devuelve el resultado original; reutilizar su clave con otro contenido se rechaza. Un doble toque o reintento de red no duplica venta, cobro ni stock.

Bloquear o versionar saldos de ventas al aplicar cobros para impedir que dos usuarios cancelen el mismo saldo por encima de lo adeudado. Actualizar stock de forma atómica aun permitiendo negativos; bloquear turno al confirmar su cierre para no aceptar movimientos tardíos. Definir orden consistente de bloqueos y reintentos de transacciones para evitar pérdidas y manejar interbloqueos.

Auditar autor, instante, turno, motivo y referencia de origen. Permisos se comprueban en backend y en exportaciones, no solo ocultando pantallas. Usuarios separados; sin operaciones financieras anónimas. No guardar datos completos de tarjetas.

## Decisiones pendientes antes de implementar las reglas afectadas

- Redondeo por total o línea y desempate en medio peso; propuesta de total todavía no aprobada.
- Descuento condicionado al medio en pago mixto y coexistencia con recargos/descuento manual.
- Desempate entre reglas iguales y comparación cuando una regla afecta toda la venta y otra solo algunos productos.
- Cuenta corriente: límite, anticipos/sobrantes y clientes bloqueados para nuevas ventas pero con cobros pendientes.
- Correcciones de errores, diferencias de efectivo, fondo compartido y facultades del vendedor para traslados.

Estas decisiones no impiden diseñar el modelo base; impiden presentar como terminado el comportamiento específico que todavía no se acordó.
