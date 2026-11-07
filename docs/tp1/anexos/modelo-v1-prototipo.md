# Anexo · Modelo relacional v1 del prototipo (antecedente)

> **Antecedente declarado (D-003).** Documento de Agus del 31/10/2026, tomado del repositorio privado del prototipo
> y copiado al TP1 el 2026-11-05 a pedido de Mati, con el acuerdo de Agus (bitácora `2026-11-05_mati.md`, I-8).
> **Cambios respecto del original:** los nombres reales de cuentas y bancos se reemplazaron por nombres genéricos
> (regla de datos ficticios); se quitó un enlace a un documento del repo que no está en el TP1. El resto es textual.
> **Prevalencia:** donde este modelo y el TP1 difieren, **prevalece el TP1** (D-016). Ver `05-datos.md`,
> sección "Del modelo v1, modificado por el TP1".

---

# Modelo relacional v1 — propuesta para revisión

Diseño del 31/10/2026 para una aplicación React/Node.js con MySQL. No es DDL ejecutable ni una importación realizada. Implementar una sola empresa, sucursal y depósito, conservando referencias explícitas donde importan; no construir una plataforma multiempresa ahora. Las reglas confirmadas están en el documento 09 del prototipo (precios, cajas y reglas). La migración de pendientes Payway se realizará el día anterior al uso en el local, según indicación del usuario; el diseño puede avanzar sin recibirlos ahora.

## Convenciones y decisiones

- Propuesta: claves internas `BIGINT UNSIGNED`, claves foráneas y tablas InnoDB; códigos externos en texto, nunca IDs internos inferidos de nombres. Fechas comerciales `DATE`, instantes UTC `DATETIME(6)` y zona de negocio `America/Argentina/Cordoba`.
- Importes contabilizados `DECIMAL(18,2)`, precios unitarios `DECIMAL(18,6)` y resultados intermedios de importe `DECIMAL(30,15)`, porcentajes `DECIMAL(9,6)` y cantidades `DECIMAL(18,3)`. No usar float en API o cálculos. Serializar decimales como texto y usar aritmética decimal; con cantidad de tres decimales, precio de seis y tasa de seis, conservar hasta quince decimales intermedios. El ajuste de redondeo usa esa misma precisión; los importes finales de cuentas conservan dos. Límites máximos deben validarse también en API.
- Confirmado: granel en kg con tres decimales, precio en etiqueta por 100 g y peso manual. Artículos por unidad exigen cantidad entera; kg exige incrementos de 0,001. No deducir unidad de campos del JSON que resultaron constantes.
- Confirmado: total final de venta en pesos enteros; conservar centavos bancarios. Propuesta pendiente de aprobar: redondear solo el total, con mitad hacia arriba, y guardar ajuste explícito. No borrar precisión de precios ni redondear cada paso.
- Confirmado: mayor descuento elegible entre lista, promoción y medio; sin acumulación. Prioridad en empates, descuentos manuales, recargos y pagos mixtos pendientes: no elegir reglas silenciosamente en implementación.
- Saldos derivados de movimientos; cachés de saldo son auxiliares reconstruibles. Movimientos confirmados no se eliminan. Correcciones privilegiadas mediante operación vinculada y auditada, cuyo alcance operativo debe aprobarse.

## Vista de relaciones principales

```mermaid
erDiagram
    PERSONA ||--o| CLIENTE : tiene
    PERSONA ||--o| PROVEEDOR : tiene
    PERSONA ||--o| EMPLEADO : tiene
    CLIENTE o|--o{ VENTA : compra
    USUARIO ||--o{ VENTA : registra
    LISTA_PRECIO o|--o{ CLIENTE : asignada
    PRODUCTO ||--|{ SKU : ofrece
    SKU ||--o{ CODIGO_BARRAS : identifica
    SKU ||--o{ LOTE : agrupa
    VENTA ||--|{ LINEA_VENTA : contiene
    SKU ||--o{ LINEA_VENTA : vendido
    LINEA_VENTA ||--o{ AJUSTE_PRECIO : explica
    SKU ||--o{ MOVIMIENTO_STOCK : mueve
    LOTE o|--o{ MOVIMIENTO_STOCK : precisa
    LINEA_VENTA o|--o{ MOVIMIENTO_STOCK : origina
    COBRO ||--|{ COMPONENTE_COBRO : compone
    COBRO ||--o{ APLICACION_COBRO : distribuye
    VENTA o|--o| PARTIDA_COBRAR_CLIENTE : origina
    APERTURA_CLIENTE o|--o| PARTIDA_COBRAR_CLIENTE : origina
    PARTIDA_COBRAR_CLIENTE ||--o{ APLICACION_COBRO : cancela
    CUENTA ||--o{ MOVIMIENTO_CUENTA : recibe
    COMPONENTE_COBRO o|--o{ MOVIMIENTO_CUENTA : origina
    LIQUIDACION_PAYWAY ||--o{ ASIGNACION_LIQUIDACION : incluye
    COMPONENTE_COBRO o|--o| PARTIDA_PENDIENTE_PROCESADOR : origina
    APERTURA_PENDIENTE_PAYWAY o|--o| PARTIDA_PENDIENTE_PROCESADOR : origina
    PARTIDA_PENDIENTE_PROCESADOR ||--o{ ASIGNACION_LIQUIDACION : acredita
    LIQUIDACION_PAYWAY ||--o{ DEDUCCION_LIQUIDACION : desglosa
    TURNO o|--o{ MOVIMIENTO_CUENTA : agrupa
    PROVEEDOR ||--o{ DOCUMENTO_PROVEEDOR : emite
    RECEPCION ||--|{ LINEA_RECEPCION : contiene
    LINEA_RECEPCION ||--o{ MOVIMIENTO_STOCK : ingresa
    DOCUMENTO_PROVEEDOR ||--o{ VINCULO_RECEPCION : vincula
    RECEPCION ||--o{ VINCULO_RECEPCION : vincula
```

El diagrama muestra el núcleo, no todas las tablas auxiliares. Una persona puede tener perfiles cliente y proveedor simultáneamente; tener perfil cliente no crea una cuenta de acceso. Las ventas sin cliente identificado representan consumidor final; saldo impago requiere cliente con cuenta corriente habilitada.

## Diccionario del núcleo

Todas las tablas operativas incluyen `id`, `created_at` y autor cuando corresponde. Índices por fecha, FK y búsquedas del mostrador deben añadirse según consultas verificadas; no indexar todo indiscriminadamente.

| Tabla | Campos relevantes y restricciones propuestas |
|---|---|
| `persona` | Nombre/razón social, fantasía, documento/tipo, contacto, activo. Documento nullable: cero/vacío no identifica personas y nombre no es único. |
| `cliente` | `persona_id UNIQUE`, cuenta corriente habilitada, `lista_precio_id NULL`. Límite de crédito/anticipos pendientes de decisión. |
| `proveedor`, `empleado` | `persona_id UNIQUE` por perfil; datos mínimos operativos. Liquidación salarial completa fuera del primer alcance. |
| `usuario`, `rol`, `permiso`, `rol_permiso` | Usuario individual, login normalizado único, hash de contraseña, activo, rol. Sesiones revocables. Asociación opcional con persona. No publicar hashes ni costes en respuestas del vendedor. |
| `categoria` | Nombre, padre nullable; evitar ciclos y profundidad incoherente. Rubro/subrubro pueden usar dos niveles iniciales. |
| `producto` | Nombre, categoría, estado; familia comercial. |
| `sku` | `producto_id`, código comercial único, atributos/variante, unidad `UNIDAD/KG`, maneja stock, activo. Cada artículo tiene al menos un SKU; productos simples no requieren variantes artificiales adicionales. |
| `codigo_barras` | `sku_id`, código de texto único, simbología/origen; preservar ceros iniciales. Generación interna con control de colisión, sin afirmar certificación GS1. |
| `precio_base` | `sku_id`, importe, vigencia desde/hasta. Prohibir vigencias superpuestas por SKU. Mantener precio heredado en staging hasta confirmar campo correcto. |
| `lista_precio`, `promocion` | Nombre, estado, porcentaje, vigencias, días, prioridades propuestas. Tablas de alcance por SKU/categoría y elegibilidad por medio. Una lista no implica precio secundario del JSON. |
| `venta` | Número interno único, fecha negocio/instante, vendedor, cliente nullable, turno, estado borrador/confirmada, subtotal preciso, descuentos, recargos, ajuste redondeo, total, moneda, clave idempotencia única. Saldo de cliente calculado por aplicaciones. |
| `linea_venta` | Venta, SKU, cantidad, instantánea de nombre/unidad/precio, subtotal antes/después de ajustes. Posición única por venta. Precio y descuento históricos no cambian al modificar catálogo. |
| `ajuste_precio` | Línea o venta según alcance, tipo descuento/recargo, regla/versionada opcional, porcentaje, importe, base, autor/motivo. Evitar sumar de nuevo un ajuste global en cada línea; definir reparto antes de implementar pagos mixtos. |
| `cobro` | Cliente nullable, fecha, autor, estado, total, moneda, idempotencia única. No confundir con venta ni con acreditación bancaria. |
| `componente_cobro` | Cobro, medio, cuenta destino o pendiente, importe bruto, referencia externa privada, cuotas/modalidad cuando corresponda. Una combinación efectivo + tarjeta produce dos componentes. |
| `aplicacion_cobro` | Cobro, partida cobrable (venta o apertura), importe positivo; UNIQUE(cobro, partida) o líneas identificadas si se requiere más detalle. Relación muchos a muchos. Cliente y moneda compatibles. |
| `cuenta` | Nombre, tipo caja menor/caja mayor/banco/procesador pendiente, moneda, activa. Iniciales: caja menor, caja mayor, billetera virtual, banco principal y pendiente Payway; un banco anterior conservado histórico/inactivo. *(Nombres genéricos en esta copia.)* |
| `movimiento_cuenta` | Cuenta, importe con signo, fecha, clase, autor, turno nullable y FK de origen explícita. UNIQUE por origen/parte para impedir doble registro. No usar solo `tipo_origen/id` sin integridad verificable. |
| `transferencia` | Cuenta origen/destino distintas, importe positivo, fecha, autor. Dos movimientos vinculados con signos opuestos, una transacción; no ingreso/gasto comercial. |
| `liquidacion_payway` | Identidad externa privada validada, presentación, fecha prevista/efectiva, bruto, neto, moneda, estado de conciliación. Importe recibido informado separado de estimaciones. |
| `asignacion_liquidacion` | Liquidación, partida pendiente de procesador (componente o apertura), bruto aplicado. Permite agrupaciones y ajustes parciales; reglas de unicidad definitivas después de inspeccionar operaciones individuales. |
| `deduccion_liquidacion` | Liquidación, concepto arancel/IVA/retención/otro, importe, tasa/base opcional, origen. No forzar una tasa universal con dos PDF. |
| `turno` | Usuario responsable, caja menor, apertura, efectivo inicial, cierre, esperado, contado, fondo retenido, estado abierto/confirmado y autor de confirmación. Separar diferencia observada del movimiento que la regulariza. |
| `evento_auditoria` | Actor, operación, entidad/ID, instante, motivo y cambios autorizados depurados de secretos. Acceso restringido y retención por definir. |

## Inventario, compras, gastos y apertura

| Tabla | Campos y comportamiento |
|---|---|
| `deposito` | Una fila operativa inicial; referencia explícita para inventario. |
| `lote` | SKU, código declarado nullable, vencimiento nullable, condición conocida/desconocida, origen recepción/apertura. No fabricar fecha o código de lote del proveedor. |
| `movimiento_stock` | SKU, depósito, lote nullable, cantidad con signo, clase apertura/recepción/venta/ajuste/corrección, fecha, autor y FK de origen. Una línea de venta puede consumir varios lotes. |
| `stock_saldo` | Proyección por SKU/depósito y por lote cuando exista; reconstruible desde movimientos. Bloquear filas de inventario en orden estable para concurrencia. |
| `recepcion`, `linea_recepcion` | Proveedor, fecha, referencia, SKU, cantidades y lotes/vencimientos. Confirmación genera movimientos una sola vez. |
| `documento_proveedor` | Proveedor, referencia, importe, fecha, estado; no aumenta stock. |
| `obligacion_proveedor` | Documento, importe y vencimiento; admite pagos parciales y programación. |
| `vinculo_recepcion` | Documento/recepción; permite vincular ingreso físico y deuda sin duplicar ninguno. |
| `gasto`, `rubro_gasto` | Concepto, clasificación, fecha devengamiento, importe, contraparte opcional y obligación. No convertir transferencias o compras en gastos duplicados. |
| `pago`, `componente_pago`, `aplicacion_pago` | Espejo operativo de cobro para obligaciones de proveedor/gasto; fuente de los movimientos de salida de cuentas. Definir FK explícitas para cada tipo de obligación. |
| `ejecucion_importacion`, `fila_origen`, `correspondencia_origen` | Archivo/checksum, alcance, fecha de corte, fila/claves externas, estado/incidencia y entidad interna. UNIQUE(sistema, entidad, id externo) cuando exista ID fiable. Conservar fuera de Git los datos crudos y referencias sensibles. |
| `apertura_cuenta`, `apertura_cliente`, `apertura_proveedor` | Origen de movimientos/obligaciones de saldo inicial con fecha de corte y aprobación. No crear ventas ficticias para saldos heredados. Pendientes Payway se cargan como pendientes de apertura identificados, sin volver a cobrar al cliente. |

El histórico importado debe distinguirse del libro operativo que parte de saldos de apertura. Definir explícitamente qué movimientos alimentan saldos y stock; importar una venta histórica para reportes no vuelve a descontar existencias ni generar efectivo. Lo mismo aplica a datos de Google Sheets.

## Invariantes y transacciones

1. Confirmar venta exige cantidades positivas, unidad/precisión válidas, precio calculado por servidor y total verificable. Una transacción confirma venta, instantáneas, movimientos de stock y cobro inicial si se registra junto con ella. Un reintento con la misma clave devuelve el mismo resultado.
2. Stock negativo permitido inicialmente con advertencia y auditoría. No inventar lote negativo: agotar asignaciones conocidas y registrar parte faltante sin lote. Una configuración futura bloquea la operación cuando stock disponible es insuficiente, después de conciliación. FEFO es sugerencia propuesta; confirmar cómo el local elige físicamente el lote.
3. Total del cobro = suma de componentes. Suma de aplicaciones no supera total del cobro ni saldo pendiente de ventas; bloquear filas de ventas en orden estable antes de aplicar. Hasta acordar anticipos, no permitir sobrante no aplicado en UI; no descartarlo silenciosamente. Cobrar ventas de clientes diferentes en el mismo cobro queda fuera del flujo inicial propuesto.
4. Venta sin cliente no puede quedar impaga. Cliente sin cuenta corriente habilitada debe terminar con saldo cero; no afecta registrar posteriormente el pago de una deuda heredada autorizada.
5. Aplicar un cobro reduce deuda del cliente una vez. Un componente Payway incrementa pendiente del procesador; su liquidación reduce el bruto pendiente, registra deducciones y acredita neto al banco principal. Debe cumplirse bruto = neto + deducciones, con ajustes explícitos y conservación del dato fuente.
6. Esperado del turno = efectivo inicial + movimientos firmados de caja menor asociados al turno. Cierre cuenta físico, registra diferencia explícita si se aprueba, transfiere excedente y conserva fondo; no registrar fondo como ingreso nuevo. Antes de permitir nuevo turno, exigir cierre o una política explícita de relevo. Propuesta: un turno abierto por caja menor, con tres usuarios concurrentes permitidos en la aplicación.
7. Confirmar turno congela las operaciones del vendedor asociadas. Cobrar una venta histórica crea un cobro nuevo en el turno actual sin editar el anterior. Usuario privilegiado corrige mediante operación auditada, no reescribiendo historial.
8. Integridad de sumas entre filas no se garantiza con CHECK de una fila: validarla con bloqueos/transacciones y restricciones únicas en el servicio. Cantidades/porcentajes/estados locales sí deben tener CHECK/FK. Prohibir eliminación en cascada de operaciones confirmadas.

## Permisos y exposición de datos

Vendedor: consultar precios/stock, editar clientes según permisos, vender, cobrar y ver ventas propias del día; acceso mínimo a venta histórica para cobrar. No puede obtener costos, márgenes, deuda proveedores, caja mayor, saldos bancarios o pendientes Payway mediante API, búsquedas, exportaciones o dashboards. Usar DTO y consultas específicas; ocultar un campo en frontend no lo protege.

Administrador: acceso financiero y correcciones auditadas aprobadas; sin configuración global. Superadmin: configuración y control total. Asignación de listas privilegiadas, topes de descuento, quién abre/cierra turnos ajenos y segregación de auditoría requieren definición fina antes de habilitarlos. La tabla de permisos es autoritativa en servidor.

## Decisiones aún abiertas que no impiden el diagrama

- Redondeo en exactamente medio peso y por línea/total; diseño guarda precisión y ajuste para permitir decisión sin perder datos.
- Descuento por medio en cobro mixto, manual vs. automático, recargos y reglas con alcances diferentes.
- Anticipos, saldos a favor y límites de cuenta corriente.
- Política de lotes desconocidos, lectura física y fecha vencida; no bloquear por defecto sin regla aprobada.
- Cuadre de turno, autorización de diferencias y mecanismo mínimo de corrección de operaciones erróneas.
- Alcance exacto de promociones y tecnología final; no se implementan reglas ambiguas hasta resolverlas.

## Integración: deudas y pendientes legados

Para cobrar deudas iniciales sin fabricar ventas, agregar `partida_cobrar_cliente` como obligación con exactamente uno de dos orígenes: venta confirmada o apertura de cliente. `aplicacion_cobro` referencia esa partida mediante FK, no una relación polimórfica sin integridad. Cada venta confirmada con saldo genera su partida única; la UI sigue mostrando sus aplicaciones a ventas y puede mostrar aparte deuda de apertura. El diagrama refleja este recorrido mediante la partida cobrable. Prohibir cobrar dos veces por apertura y venta histórica del mismo saldo.

Asimismo, `partida_pendiente_procesador` nace de exactamente un componente Payway o una apertura de pendientes legados, con FK y validación de origen exclusivo. `asignacion_liquidacion` referencia esa partida para admitir liquidación tanto de cobros nuevos como de pendientes heredados. El diagrama refleja ambas fuentes mediante la partida pendiente. No crear un componente de cobro ficticio para liquidar saldos importados.

Las aperturas de proveedor también producen obligaciones pagables; mantener FK y exclusividad de origen. Antes de generar DDL, reflejar estas entidades intermedias en el diagrama físico y comprobar unicidad, sumas y corte temporal junto con las aplicaciones normales.
