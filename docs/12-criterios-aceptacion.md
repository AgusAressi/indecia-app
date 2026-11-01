# Criterios de aceptación de la primera versión

Documento de diseño, no resultados de pruebas ejecutadas. Los ejemplos usan datos ficticios. **Confirmado** describe comportamiento solicitado; **propuesta técnica** define garantías recomendadas; **pendiente** requiere decisión antes de automatizar el caso. Validar en backend además de interfaz. Agustín verifica implementación y la dueña aprueba operación.

## Catálogo, peso y precio

| ID | Estado | Dado / cuando | Resultado esperado |
|---|---|---|---|
| CAT-01 | Confirmado | Producto granel de $14.400/kg; se ingresa 0,125 kg | Cantidad registrada 0,125 kg; importe previo a descuentos $1.800; etiqueta expresa $1.440 por 100 g. No convertir 0,125 en 125 kg. |
| CAT-02 | Propuesta técnica | Se ingresa peso con más de tres decimales, cero o negativo | Validación explícita; no truncar ni corregir silenciosamente. Definir tratamiento de entradas con coma decimal y mensaje de error. |
| CAT-03 | Confirmado / pendiente | La venta genera un total no entero | Total cobrado en pesos enteros. Pendientes: criterio ante $x,50 y etapa de redondeo. Hasta decidirlos, no fijar expectativa numérica definitiva para esos casos. |
| CAT-04 | Propuesta técnica | Cambia el precio del catálogo después de una venta | La venta conserva cantidad, unidad, descripción, precio y ajustes históricos; el cambio no modifica su saldo. |

## Descuentos y promociones

| ID | Estado | Dado / cuando | Resultado esperado |
|---|---|---|---|
| DES-01 | Confirmado | Mismo alcance elegible de $1.200, lista 10%, promoción 15% y descuento por efectivo 5% | Aplicar solo 15%: $1.020, sin descuento manual ni recargo en este ejemplo. No sumar porcentajes ni aplicar descuentos sucesivos. |
| DES-02 | Confirmado | Una promoción no incluye el producto vendido o está fuera de sus días/vigencia | No participa entre los descuentos elegibles; el porcentaje mayor por sí solo no la habilita. |
| DES-03 | Propuesta técnica | Se publica una regla nueva o modifica una existente | Vista previa del efecto y registro de vigencia/autor; operaciones previas conservan su regla aplicada. |
| DES-04 | Pendiente | Pago mixto, descuento manual, recargo, empate o promoción que abarca solo parte del carrito | No asumir acumulación, alcance ni precedencia. Acordar casos y resultados antes de habilitar estas combinaciones. |
| DES-05 | Confirmado | Primera puesta en marcha sin campañas cargadas | Permitir operar sin campañas. Las promociones se configuran posteriormente desde la aplicación; no exigir ejemplos iniciales para continuar desarrollo. |

## Stock, lotes y consistencia

| ID | Estado | Dado / cuando | Resultado esperado |
|---|---|---|---|
| INV-01 | Confirmado | Stock 0,100 kg; venta de 0,125 kg con política inicial permisiva | Venta permitida y existencia -0,025 kg. Advertencia y trazabilidad propuestas; no transformar el faltante en stock ficticio. |
| INV-02 | Confirmado objetivo futuro / propuesta técnica | Se activa bloqueo tras inventario conciliado y se intenta superar existencia | Rechazo íntegro, sin venta, cobro ni movimiento parcial. La activación requiere decisión operativa; no es política inicial. |
| INV-03 | Propuesta técnica | Dos sesiones confirman ventas simultáneas sobre el mismo producto | No perder decrementos: existencia final = inicial menos ambas cantidades. Con bloqueo futuro, la verificación y el descuento son atómicos y solo se aceptan ventas cubiertas. |
| INV-04 | Confirmado | Se importa stock existente sin lote/vencimiento conocido | Mantener estado desconocido, sin inventar fechas; permitir carga manual progresiva y no confundir desconocido con vencido. |
| INV-05 | Confirmado / propuesta técnica | Se reciben lotes del mismo SKU con distintas fechas | Conservar lotes separados y permitir consultar cantidades/vencimientos. Asignación automática FEFO y bloqueo por vencimiento pendientes de acordar. |
| TX-01 | Propuesta técnica | Falla escritura de stock, aplicación de cobro o movimiento de cuenta durante una confirmación conjunta | Revertir toda la transacción del caso; no dejar venta confirmada con efectos incompletos. |
| TX-02 | Propuesta técnica | Tras timeout se reenvía la misma solicitud con misma clave de idempotencia | Devolver el mismo resultado sin duplicar venta, cobro ni stock. Misma clave con contenido distinto debe rechazarse. |

## Cobros, cuentas y Payway

| ID | Estado | Dado / cuando | Resultado esperado |
|---|---|---|---|
| COB-01 | Confirmado | Venta $12.000; cobro $5.000 efectivo y $7.000 transferencia | Saldo de venta cero; ingresos en cuentas correctas por $5.000 y $7.000. Ejemplo sin descuentos condicionados al pago. |
| COB-02 | Confirmado | Ventas pendientes de un mismo cliente por $3.500 y $6.000; cobro $7.500 aplicado $3.500 y $4.000 | Primera venta saldada, segunda con $2.000 pendiente; un solo ingreso total de $7.500. |
| COB-03 | Propuesta técnica | Se intenta aplicar más que el importe del cobro o más que saldo de venta | Rechazo coherente, sin modificaciones parciales. Anticipos y sobrantes tienen tratamiento pendiente; no descartarlos ni crearlos implícitamente. |
| COB-04 | Confirmado | Cliente sin cuenta corriente habilitada intenta dejar deuda | No permitir usar cuenta corriente. Definir recuperación de borrador si falta completar pago. |
| PAY-01 | Propuesta técnica | Cobro Payway $12.000; liquidación ficticia con deducciones $318,40 y neto $11.681,60 | Cancelar pendiente bruto una vez: BICA aumenta $11.681,60 y se registran deducciones $318,40. No crear nueva venta/cobro ni redondear banco a pesos. Tasas ficticias, no parámetros contractuales. |
| PAY-02 | Propuesta técnica | Misma liquidación reimportada o acreditación no vinculada | No duplicar movimientos; identificar duplicado o dejar incidencia sin conciliar. No vincular solo por coincidencia de importe. |
| PAY-03 | Confirmado / propuesta técnica | Inicio del desarrollo sin archivo de pendientes de Payway | No bloquea diseño ni implementación. Migración de pendientes el día anterior al uso en local; ensayar previamente el mecanismo con datos de prueba y validar saldo de corte, sin afirmar migración realizada. |

## Permisos, turnos y caja

| ID | Estado | Dado / cuando | Resultado esperado |
|---|---|---|---|
| SEG-01 | Confirmado | Vendedor consulta interfaz, API, exportación o dashboard | No recibe costos, márgenes, sueldos, saldos bancarios/caja mayor, deuda proveedor ni pendientes Payway, incluso modificando IDs o URL. |
| SEG-02 | Confirmado / pendiente | Vendedor lista ventas | Acceso a sus ventas del día; puede recuperar una venta para cobrar. Definir campos mínimos y búsqueda permitida para venta histórica; ese permiso no habilita historial general. |
| SEG-03 | Confirmado | Vendedor intenta editar movimientos tras confirmar su turno | Rechazo en servidor; no basta deshabilitar controles de interfaz. Corrección por administrador requiere flujo auditado por acordar. |
| SEG-04 | Confirmado | Administrador intenta cambiar configuración global | Rechazo; ese permiso corresponde al superadmin. |
| CAJ-01 | Confirmado / propuesta técnica | Apertura ficticia $6.000, cobros efectivo $15.000 y ningún otro movimiento | Efectivo esperado $21.000. Fondo variable de $8.000 y traslado manual de $13.000 dejan caja menor $8.000 y aumentan caja mayor $13.000, sin ingreso comercial nuevo. Secuencia del traslado respecto de confirmación pendiente de precisar. |
| CAJ-02 | Confirmado | Hay cobros por transferencia y tarjeta en el turno | No aumentan efectivo esperado; el cierre cuenta solo efectivo. EFECTIVO de la hoja es caja mayor, no apertura de menor. |
| CAJ-03 | Confirmado / propuesta técnica | Efectivo contado difiere del esperado | Registrar diferencia identificable, motivo/autor y auditoría, sin ocultarla cambiando ventas anteriores. Permisos de aprobación pendientes. |
| CAJ-04 | Propuesta técnica | Se traslada efectivo entre cajas o entre caja y banco | Dos efectos vinculados por igual importe; no clasificar automáticamente como gasto o venta. Reintentos no duplican el traslado. |

## Migración y puesta en marcha

| ID | Estado | Dado / cuando | Resultado esperado |
|---|---|---|---|
| MIG-01 | Propuesta técnica | Se importa dos veces el mismo archivo/registro de origen | Sin duplicados; conservar correspondencias, checksum, fila y reporte de incidencias. Nombres repetidos no se fusionan automáticamente. |
| MIG-02 | Confirmado / propuesta técnica | Catálogo JSON de 500 productos frente a otras fuentes más amplias | Reportar cobertura incompleta hasta conciliar total/paginación, sin descartar productos históricos ni ventas sin correspondencia. |
| MIG-03 | Confirmado / propuesta técnica | Se combinan históricos con stock y saldos de apertura | Conciliar por cuenta/persona/producto y fecha de corte, sin contabilizar otra vez deudas, ingresos o existencias. La dueña aprueba saldos antes de operar. |
| MIG-04 | Propuesta técnica | Se restaura un respaldo en pruebas antes del lanzamiento | Recuperar datos y verificar circuitos representativos; documentar tiempo y responsables. Un archivo de copia sin prueba de restauración no cumple este criterio. |

## Cómo registrar la validación

Para cada escenario: versión/commit probado, ambiente, datos ficticios o anonimizados, responsable, fecha, resultado observado y evidencia. Separar aprobado, fallido, bloqueado por decisión y no ejecutado. Probar recorridos completos en computadora y celular y con tres sesiones concurrentes. Este documento no declara ningún escenario aprobado ni sustituye la revisión de la dueña.
