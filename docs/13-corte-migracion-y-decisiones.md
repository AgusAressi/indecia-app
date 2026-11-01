# Corte de migración y decisiones para implementación

## Pendientes Payway: decisión confirmada

La exportación e importación final de pendientes se hará el día anterior al uso en el local. Objetivo vigente: 30/11/2026 para apertura el 01/12/2026, zona America/Argentina/Cordoba. Esta fecha se mueve si cambia la puesta en marcha. No se requiere entregar ese archivo ahora para avanzar.

## Protocolo propuesto para ese día

1. Definir hora exacta de corte con la dueña y última operación incluida. Conservar exportación privada y checksum.
2. Capturar pendientes de Loguisoft, diferenciando procesador, medio, bruto pendiente, deducciones conocidas/estimadas y fechas previstas si existen. No inventar cupones o ventas para completar campos ausentes.
3. Cargar en staging y registrar correspondencias de origen. Usar entidad de apertura de pendientes legados para no generar nuevas ventas ni nuevos cobros a clientes. Si el detalle falta, registrar saldo identificado como agregado; no fabricar correspondencias individuales.
4. Conciliar pendientes por procesador y moneda, cuentas MP/BICA, caja mayor y caja menor por separado. Evitar sumar saldos de apertura y reproducir los mismos movimientos históricos.
5. La dueña aprueba importes y diferencias antes de habilitar producción; guardar reporte privado de conciliación y respaldo recuperable.
6. Toda operación posterior al corte debe incorporarse como delta o registrarse exclusivamente en el nuevo sistema según hora acordada. No asumir que la exportación de la víspera cubre todo el día siguiente.
7. Al acreditarse pendientes legados, cancelar el saldo pendiente y registrar neto/comisiones/deducciones en BICA sin crear ventas nuevas. Conciliar contra banco.

No se ha hecho ninguna migración. Diseñar y ensayar importador con datos sintéticos permite avanzar sin el archivo real. La capacidad de importar y conciliar debe estar probada antes del día de corte, aunque los saldos reales se entreguen en la víspera.

## Decisiones abiertas y propuesta de avance

| Tema | Estado | Propuesta revisable |
|---|---|---|
| Lenguaje/arquitectura | Node, React y MySQL son tecnologías conocidas; TypeScript y herramientas son propuestas | Monolito modular, frontend y API separados en un repositorio; cerrar ADR antes de generar proyectos |
| Total de venta | Pesos enteros confirmado | Conservar precisión intermedia, redondear solo total y guardar ajuste explícito |
| Total exactamente a medio peso | No definido | Redondeo comercial HALF_UP para importes positivos, pendiente de aceptación |
| Descuento sobre categorías distintas | Solo mayor elegible confirmado; granularidad pendiente | Elegir máximo por línea según alcance; conservar explicación de elegibilidad |
| Pagos mixtos y descuento por medio | No definido | No activar condición ambigua hasta acordar elegibilidad; permitir pagos mixtos con lista/promoción independiente del medio |
| Anticipos y excedentes | No definido | No aceptar cobro superior a saldo aplicable en primera versión hasta definir saldo a favor |
| Anulaciones/correcciones | Anulación general fuera del alcance inicial; administradores pueden corregir | Corrección auditable mediante operación compensatoria; concretar interfaz antes de operar |
| Stock por lote desconocido/negativo | Stock negativo inicial permitido; lotes iniciales desconocidos | Separar movimiento sin lote de asignación a lotes, no fabricar lote negativo |
| Promociones iniciales | Usuario las creará desde la aplicación | Catálogo de promociones inicialmente vacío; no bloquear diseño por campañas concretas |

Estas propuestas permiten revisar diseño sin presentarlas como reglas ya aceptadas ni codificarlas silenciosamente. La primera implementación debe documentar qué propuestas se aceptaron.

## Orden de construcción posterior a revisión del modelo

1. Bootstrap reproducible, esquema/migraciones, autenticación y autorización de servidor.
2. Maestros e importación ensayada de personas/productos, cuentas y stock.
3. Venta/cobro/stock transaccionales e idempotentes, con pruebas de cálculos y concurrencia.
4. Turnos, transferencias y permisos; luego interfaz de promociones y recepciones/lotes.
5. Despliegue, restauración y pruebas con la dueña; corte real y conciliación final.

Trabajo multiagente por contratos compartidos y áreas de archivos separadas. Integrar una sola definición de importes, identidades y estados antes de desarrollar API e interfaz en paralelo. No es un cronograma estimado: medir cada bloque frente a la disponibilidad real y fecha objetivo.
