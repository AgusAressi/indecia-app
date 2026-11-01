# Reglas actualizadas: cajas, precios y trabajo paralelo

Confirmaciones del usuario posteriores al documento 06; prevalecen donde lo actualizan.

## Tesorería

EFECTIVO en la hoja representa caja mayor. MP y BICA son las cuentas activas; BNA debe conservarse en el histórico, no asumirse como cuenta activa. Mercado Pago recibe transferencias. Payway acredita en BICA y los pendientes a acreditar están registrados en Loguisoft. Caja menor y cierres por turno deben modelarse por separado de caja mayor. No usar saldo de EFECTIVO como apertura de caja menor.

Un cobro por Payway genera un pendiente del procesador; su acreditación cancela ese pendiente y aumenta BICA, registrando deducciones con su concepto. La acreditación no crea una nueva venta ni vuelve a cobrar al cliente. Distinguir comisiones, impuestos, retenciones, ajustes y devoluciones según evidencia; no agrupar todas las deducciones bajo una tasa fija.

## Peso y redondeo

Peso en kg con tres decimales: 0,125 kg representa 125 gramos. Precio en etiquetas por 100 g; precio base del sistema por kg. El importe final se redondea a pesos enteros. Falta acordar criterio en medio peso y si el redondeo se hace por renglón o solo sobre el total de venta. Propuesta: conservar precisión intermedia y registrar un ajuste explícito al redondear total; no redondear cada paso silenciosamente. Comisiones y liquidaciones bancarias pueden contener centavos y deben preservarlos: el redondeo de venta no autoriza truncar datos financieros importados.

## Listas visibles en captura

Transcripción de la captura proporcionada; porcentajes observados, no configuración aplicada. El estado se infiere por filas tachadas/resaltadas y debe confirmarse mediante exportación o usuario.

| Lista | Recargo | Descuento | Apariencia en captura |
|---|---:|---:|---|
| BARRITA INTEGRA | 0% | 0% | Tachada, posible inactiva |
| BREN | 0% | 20% | Sin tachar |
| DESC FLIA Y AMIGOS | 0% | 5% | Sin tachar |
| DESC JUBILADOS | 0% | 10% | Sin tachar |
| DESCUENTO BIANCA | 0% | 10% | Tachada, posible inactiva |
| MACRO CREDITO 3 CUOTAS | 10% | 0% | Sin tachar |
| MACRO CREDITO 6 CUOTAS | 15% | 0% | Sin tachar |
| MARTI Y AGU | 0% | 50% | Sin tachar |
| MAYORISTA | 0% | 25% | Sin tachar |
| PAGO EFECTIVO O TRANSFERENCIA | 0% | 5% | Sin tachar |
| ROCK AND ROUGE | 0% | 15% | Sin tachar |
| SIN LISTA | 0% | 0% | Sin tachar |
| TARJETA BNA | 3% | 0% | Tachada, posible inactiva |

La captura no establece días, categorías elegibles ni reglas de acumulación. Separar lista de cliente, regla promocional, recargo por plan/medio y descuento manual. Un recargo al cliente no equivale a la comisión que cobra Payway. Debe quedar una instantánea de cada ajuste aplicado, autor y motivo en la venta.

Acumulación resuelta más abajo: solo el mayor descuento elegible. Pendientes: si descuento por efectivo/transferencia alcanza solo esa parte en pago mixto; combinaciones de tarjetas y cuenta corriente; condiciones de los planes MACRO; quién puede asignar listas especiales o aplicar descuentos y con qué límites. No activar listas aparentemente inactivas automáticamente.

## Capacidad y coordinación

Las 12 horas semanales son estimativas, no un límite fijo. Estimar trabajo restante y disponibilidad real antes de comprometer el alcance del 1 de diciembre. Presupuesto operativo confirmado: máximo tope mensual definido por la dueña, sin cotización validada todavía.

El usuario pidió trabajo multiagente. Dividir tareas independientes con responsables y archivos asignados: análisis de productos, análisis Payway y coordinación/modelo. Integrar hallazgos y revisar consistencia desde el agente principal. El trabajo paralelo acelera tareas independientes; conserva revisión integrada y pruebas de circuitos completos como condición de salida. No se han implementado módulos ni importado datos a producción.

## Decisión confirmada: descuentos y promociones

Cuando coinciden lista del cliente, promoción y descuento por efectivo/transferencia, aplicar únicamente el mayor descuento elegible, sin acumularlos. Conservar registro de la regla elegida y el descuento aplicado. La elegibilidad de cada regla debe evaluarse antes de comparar porcentajes; no extender una promoción de productos/categorías a artículos fuera de su alcance.

Las campañas concretas se organizarán posteriormente desde la aplicación. No se requieren ejemplos ni promociones iniciales como condición para continuar el diseño. Preparar gestión de reglas con días de semana, vigencia y alcance por producto/categoría, como propuesta de funcionalidad; todavía faltan detalles de comportamiento para pagos mixtos y reglas sobre distintos alcances.

Pendientes que esta respuesta no resuelve: descuento manual frente a los automáticos; tratamiento de recargos; desempate entre reglas equivalentes; aplicación por línea o total cuando difieren los productos elegibles; elegibilidad por medio de pago en pagos mixtos. No interpretar «mayor descuento» como autorización para combinar reglas ni para eliminar recargos.

## Momento de migración de pendientes Payway

Confirmado: migrar los pendientes el día anterior a empezar a usar Indecia App en el local. Para el objetivo del 01/12/2026, corresponde al 30/11/2026 (hora de Córdoba). Si cambia la puesta en marcha, desplazar el corte. No pedir ni migrar esos saldos ahora; el diseño admite saldos de apertura externos y no depende de esa exportación. Ver protocolo en el documento 13.
