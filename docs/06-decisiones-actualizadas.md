# Confirmaciones del 31/10/2026 y ajuste de alcance

Actualización posterior: ver [reglas vigentes de cajas, precios y capacidad](09-precios-cajas-reglas.md). Las 12 horas son estimativas; EFECTIVO es caja mayor y las cuentas activas son MP/BICA.
Este documento actualiza las preguntas abiertas y propuestas anteriores; prevalece donde haya contradicciones. No implica implementación ni aprobación de una tecnología todavía propuesta.

## Reglas confirmadas

- Granel: unidad del sistema kilogramo, etiquetas con precio por 100 g; precio de etiqueta = precio/kg dividido por 10. Peso ingresado manualmente. Pendientes precisión mínima, redondeo y formato de etiqueta.
- Se permite vender sin existencias actualmente. Conservar inicialmente ese comportamiento con advertencia y registro de stock negativo; preparar configuración para bloquearlo al completar el inventario. No activar el bloqueo sin conciliación y decisión operativa.
- Mercado Pago recibe únicamente transferencias. Payway procesa débito, crédito y QR, con comisiones distintas por medio. No equiparar cuenta bancaria con medio de pago. Obtener reglas de comisión, acreditación y exportaciones de liquidaciones antes de automatizar conciliación.
- Ventas con medios combinados. Un cobro puede cancelar varias ventas: modelar cobros y aplicaciones a ventas, sin duplicar el ingreso. Anticipos/sobrantes pendientes de definir.
- Cierre por turno solo cuenta efectivo. Fondo de cambio variable. Traspaso manual del excedente a caja mayor. Diferencias y retiros se registran como movimientos explícitos; un retiro no es automáticamente un gasto. Separar transferencia, ajuste y gasto con motivo, autor y auditoría. Traslado entre cajas genera dos movimientos vinculados.
- Cada recepción permite registrar lote y vencimiento. Existencias actuales sin estos datos: carga manual progresiva y estado desconocido explícito; no inventar fechas ni impedir ventas únicamente por datos históricos faltantes.
- Sueldos completos pospuestos. Promociones avanzadas solicitadas para primera versión; sus reglas exactas todavía deben cerrarse.
- Agustín dispone de 12 horas semanales. Presupuesto recurrente total máximo: tope mensual definido por la dueña. Dominio, alojamiento, respaldos e impuestos deben entrar en esa cifra; no hay cotización ni infraestructura contratada.
- Se pueden obtener respuestas JSON de Loguisoft para ampliar la migración. Pedir archivos de datos, sin cookies, tokens, contraseñas ni cabeceras de autenticación. No asumir IDs hasta inspeccionarlos.

## Promociones: propuesta para estimar

Reglas por días de semana, período de vigencia y selección de productos o categorías; descuento porcentual. Vista previa de precio final y registro de regla/precio aplicado en venta. Pendiente: acumulación con lista de cliente y descuento manual, prioridades entre reglas, topes, medios de pago, horarios y promociones tipo 2x1. No prometer todas las variantes sin definición y estimación.

## Capacidad y calendario

Entre el 31 de octubre y el 1 de diciembre hay aproximadamente 53 horas a 12 h/semana; usar 48 horas como capacidad de cuatro semanas y reservar margen para pruebas e incidentes. El plan anterior expresa un objetivo de alcance, no una estimación validada. Construir desde cero toda la lista, migrar, desplegar y probar con promociones avanzadas tiene riesgo alto con esta capacidad.

Orden de ejecución propuesto: (1) esquema/importación y autenticación; (2) catálogo/personas y stock; (3) venta/cobros/aplicaciones; (4) cajas, permisos y cierres; (5) promociones acordadas; (6) despliegue, ensayo de migración y restauración. Estimar cada bloque antes de comprometer fecha. Mantener pruebas y conciliación como condición de puesta en marcha. Si no cabe, elegir entre más horas, menor alcance o transición gradual conservando Loguisoft; ninguna alternativa fue aprobada aún.

## Archivo VENTAS 2023.xlsx

Se inspeccionó con lector de XLSX sin ejecutar fórmulas, macros ni enlaces externos. Tiene 49 hojas: meses desde 2023 hasta OCT26, estados de resultados económico/financiero y una hoja auxiliar. El nombre del archivo no limita su cobertura a 2023.

Estructura principal: fecha, cliente/concepto, método de pago, ingreso, egreso y saldo; resúmenes por cuenta y períodos. Algunas hojas antiguas también contienen bloques de cuentas a cobrar/a favor. No confundir esas tablas auxiliares con movimientos de tesorería.

OCT26 tiene 75 filas con fecha en columna B. Las etiquetas de cuenta observadas allí son EFECTIVO, BNA, MP y BICA. Los resúmenes calculan saldo como ingresos menos egresos e incluyen saldos arrastrados de otros meses. Hay ajustes incorporados directamente en fórmulas de apertura; requieren explicación y trazabilidad al migrar. Las 218 fórmulas de OCT26 tienen resultado cacheado y no se observaron errores de Excel en esos resultados; esto no demuestra que estén actualizados ni conciliados.

Se observaron fechas en algunas hojas que no coinciden con el mes/año de su título, y fechas futuras respecto de la entrega. No corregir automáticamente: revisar filas de apertura, pagos programados y posibles errores de copia. Preservar fecha original, hoja, fila y corrección aprobada.

Los saldos del archivo son candidatos para conciliación, no saldos de apertura aprobados de Indecia App. Falta identificar cuentas activas, separar efectivo menor/mayor, confirmar si incluye todos los movimientos y distinguir pendientes de Payway de acreditaciones bancarias. No publicar importes ni datos de clientes en Git.

## Próximas preguntas concretas

1. ¿BNA y BICA son las cuentas bancarias activas? ¿EFECTIVO representa caja mayor, menor o ambas? ¿Dónde quedan los pendientes de Payway?
2. ¿Qué promociones reales deben estar al lanzar? Dar dos ejemplos completos con días, productos/categorías, porcentaje y combinación con listas/descuento manual.
3. ¿Qué precisión de peso usan y cómo redondean importes? Ejemplo: 0,125 kg al precio de lista por kg.
4. ¿Cuáles son porcentajes, cargos adicionales y plazos de Payway por débito/crédito/QR? Una exportación de liquidación sin credenciales permite diseñar la conciliación.
5. ¿Se puede ampliar la dedicación si la estimación supera 48–53 horas? Si no, acordar el recorte o transición antes de comprometer el reemplazo total.
