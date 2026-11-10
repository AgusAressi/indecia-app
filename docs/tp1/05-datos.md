# 05 · Datos, movimiento y persistencia

> Estado: **v1.8** · Responsable: Mati (D-011) · Versión: v1.8 (2026-11-10)
> Cambios v1.7 → v1.8 (10/11/2026, TP2, editado por la IA de Agus con el ok de Agus): lo implementado en la Fase 1 del TP2. `TURNO` con el estado en cierre, quién lo empezó y quién lo confirmó, y la diferencia de apertura como ajuste sin turno (F1.2, D-27 (dudas)); efectivo entregado en el componente de cobro (F1.3, D-7 y D-39 (dudas)); `PARAMETRO` implementado y tablas nuevas `REGLA_DESCUENTO_MEDIO` y `EXPORTACION_CONTADOR` (F1.4, D-5, D-30, D-40 y D-43 (dudas)); "vegano" sensible (D-25 (dudas)); `VENTA` con el punto de venta 0002 y la fecha por rol (D-34 y D-30 (dudas)); F-2 con la anulación de una venta pagada en un paso (F1.5, D-6 (dudas)). "(dudas)" = `docs/changes/2026-11-tp2-fase-0/dudas.md`, no las D-0xx del TP1.
> Cambios v1.6 → v1.7 (07/11, errores encontrados en la Fase 0 del TP2; editado por la IA de Agus con el ok de Mati): el lote queda opcional en todo el documento (RF-VTO-02, RT-26); `ajuste_redondeo` con la precisión del subtotal.
> Cambios v1.5 → v1.6 (Día 10, auditoría C, sesión conjunta): la fila de datos de cliente de 6.4 remite a lo verificado en `08` 2.2 (antes decía "a definir en `08`").
> Cambios v1.4 → v1.5 (red-team, sesión conjunta, con Mati presente): `AJUSTE_STOCK` (RF-VTO-15, RT-10); `BAJA_MERMA` sin "vendido bajo costo" (RT-11); código de lote opcional con lote interno (RT-26); `EJECUCION_PROGRAMADA` aceptada (RT-20).
> Cambios v1.3 → v1.4: auditoría de etiquetas sin el valor y anonimizada junto con el cliente (H-SEG-03 de `08`); retención de la auditoría fijada en `08` (H-SEG-04); `EJECUCION_PROGRAMADA` también registra el respaldo (H-SEG-02).
> Cambios v1.2 → v1.3: etiquetas de preferencia del cliente según **D-022** (`08`, H-SEG-01): consentimiento propio, etiquetas marcadas como sensibles sin sugerencia automática, nunca salen del sistema; S-DAT-02 y S-DAT-03 verificados en `08` (2.1 y 2.2); `BAJA_MERMA`: costo puesto por el servidor (S-ARQ-03 confirmado).
> Cambios v1.1 → v1.2: tabla `EJECUCION_PROGRAMADA` (de `06`, 2.2).
> Cambios v1 → v1.1: F-1 bloquea la fecha de vencimiento pasada (decisión de Agus, `03` v1.12); S-DAT-01 con el dato de Agus (15 a 20 ventas por día); D-017 decidida.
> Cambios v0.3 → v1: persistencia (D-017, propuesta) y ciclo de vida (tanda 4); la advertencia por fecha anterior a hoy en la recepción, aceptada por Agus (revertida en v1.1: Agus decidió bloquear).
> Cambios v0.2 → v0.3: flujos de datos F-1 a F-5 (tanda 3); el modelo v1 queda como anexo (`anexos/modelo-v1-prototipo.md`).
> Cambios v0.1 → v0.2: diccionario (tanda 2); el lote guarda *agotado* como estado por acción, como dice M-01 (v0.1 lo calculaba del saldo); tareas con varios lotes (`TAREA_LOTE`).
> Bitácora: `cowork/bitacora/2026-11-05_mati.md` (I-5 en adelante).

## Qué tiene que responder (consigna)
Fuentes, entidades, relaciones, diccionario de datos, flujos (origen, validación, transformación, destino, ciclo de vida, fallos) y decisión de persistencia justificada. (Día 5)

## Plan de trabajo por tandas
| Tanda | Contenido | Estado |
|---|---|---|
| 1 | Antecedente, fuentes y modelo conceptual (base v1 + extensión TP1) | **hecha (v0.1)** |
| 2 | Diccionario: entidades centrales de prioridad 1 en detalle; el resto con atributos clave | **hecha (v0.2)** |
| 3 | Flujos de datos: recepción → lote, venta con FEFO, migración Loguisoft, conciliación Payway | **hecha (v0.3)** |
| 4 | Persistencia (comparación y decisión) y ciclo de vida / retención | **hecha (v1)** |

## Antecedente y criterio de prevalencia
- **Base:** el *modelo relacional v1* del prototipo de Agus (31/10/2026, MySQL), antecedente declarado (D-003).
  Copia en `anexos/modelo-v1-prototipo.md`.
  No se rediseña: se toma y se extiende.
- **Criterio (I-5):** las decisiones de Agus mandan. Si el modelo v1 y el TP1 (`03-requisitos`, `04-logica`)
  no coinciden, **prevalece el TP1**, que es la decisión más nueva de Agus. Las diferencias ya están listadas en
  `03-requisitos.md`, sección "Decisiones del prototipo modificadas en el TP1".
- Si algo de este documento roza una decisión de Agus, se le pregunta; no se cambia en silencio.
- Datos: los nombres de cuentas y bancos reales del modelo v1 no se copian; se usan nombres genéricos.

### Se hereda del modelo v1 sin cambios
- **Convenciones:** claves internas numéricas; importes `DECIMAL(18,2)`, precios unitarios `DECIMAL(18,6)`,
  cantidades `DECIMAL(18,3)` (granel en kg con 3 decimales), nunca punto flotante (RNF-09). Fechas comerciales
  como fecha; instantes en UTC con la zona horaria del negocio.
- **Saldos derivados de movimientos:** el stock y los saldos de cuentas salen de los movimientos; las tablas de
  saldo son auxiliares y se pueden reconstruir.
- **Nada confirmado se borra:** los movimientos confirmados no se eliminan; las correcciones son operaciones
  vinculadas y auditadas (RNF-05, RF-COM-12).
- **Precios con vigencia** (`precio_base` desde/hasta, sin superposición): queda el historial (RN-PRE-02).
- Persona con perfiles (cliente, proveedor, empleado); producto y SKU; código de barras; listas y promociones;
  venta, línea y ajuste de precio; cobro con componentes y aplicaciones; cuentas y movimientos; turno; Payway
  (liquidación, asignación, deducción); recepción, documento, obligación y pago a proveedor; gastos; auditoría;
  importación y saldos de apertura.

### Del modelo v1, modificado por el TP1 (prevalece el TP1)
| Tema | Modelo v1 | TP1 (vigente) |
|---|---|---|
| Redondeo | Total con medio peso hacia arriba; se guarda el ajuste | **Siempre hacia abajo**, una vez sobre el total (RN-VEN-01). Se sigue guardando el ajuste |
| Lote en la recepción | Lote y vencimiento opcionales | **Fecha obligatoria** salvo productos *no vence*; el código de lote es opcional y, si falta, se genera un lote interno (RF-VTO-02, RT-26) |
| Elección de lote al vender | FEFO como sugerencia | **FEFO automático**, lotes sin fecha primero (RF-VTO-08) |
| Límite de crédito / anticipos | Pendientes | **Límite opcional que advierte** (RF-CLI-09); **sin anticipos** (RF-CLI-08) |
| Documento de la persona | Opcional, no único | **DNI único cuando está cargado** (RN-CLI-04); sigue siendo opcional (decisión de Agus, I-6) |

## 1. Fuentes de datos
| Fuente | Qué entra | Frecuencia | Validación principal |
|---|---|---|---|
| Carga manual (PC y celular) | Ventas, cobros, recepciones, gastos, pagos, clientes, tareas | Diaria | Permisos por rol en el servidor (RNF-04); decimales y unidades |
| Lector de códigos de barras | Identifica el SKU en venta y recepción | Diaria | Código existente y activo |
| Migración desde Loguisoft | Clientes, productos, proveedores, saldos; ventas desde el 01/01/2025 | Una vez | Método del prototipo: analizar → mapear → aprobar → ensayar → importar → conciliar (RF-MIG-01) |
| Liquidaciones de Payway (archivo) | Bruto, deducciones y neto | Periódica | Bruto = neto + deducciones (RF-PAY-01) |
| Revisión diaria automática (6:00) | Tareas, promociones sugeridas, borradores de pedidos programados | Diaria | Idempotente: no duplica si se corre dos veces (M-02) |
| Cálculos sobre el historial | Punto de reposición, habituales, sugerencia de etiqueta, recompra | Al consultar o en la revisión diaria | Solo días con stock para el promedio (RF-COM-02) |

## 2. Modelo conceptual: extensión del TP1
Cada entidad nueva sale de un requisito de Agus. Los diagramas muestran entidades del v1 (por ejemplo `SKU`,
`RECEPCION`, `VENTA`) solo como punto de enganche. Diagramas probados con mmdc.

### Alineación producto / SKU (D-016)
En `03` y `04` todo se dice "producto"; el v1 separa **producto** (familia comercial) y **SKU** (lo que se vende
y se stockea). Regla:
- Van al **SKU**: stock, lote, proveedor y su código, costo, precio, margen por producto, código de barras.
- Van al **producto**: etiquetas de preferencia (sin TACC, etc.), tipo de vencimiento y plan de conservación
  (con herencia de la categoría).
- En la mayoría de los casos un producto tiene un solo SKU, así que para el usuario es lo mismo.

### 2.1 Catálogo, precios y etiquetas de preferencia
```mermaid
erDiagram
    CATEGORIA ||--o{ PRODUCTO : clasifica
    MARCA o|--o{ PRODUCTO : identifica
    PRODUCTO ||--|{ SKU : ofrece
    SKU ||--o{ CODIGO_BARRAS : identifica
    SKU ||--o{ PRECIO_BASE : "vigencias"
    REGLA_MARGEN }o--o| SKU : "nivel producto"
    REGLA_MARGEN }o--o| MARCA : "nivel marca"
    REGLA_MARGEN }o--o| CATEGORIA : "nivel categoría"
    SKU ||--o{ ETIQUETA_A_REIMPRIMIR : "cambió el precio"
    PRODUCTO ||--o{ PRODUCTO_ETIQUETA : tiene
    ETIQUETA_PREFERENCIA ||--o{ PRODUCTO_ETIQUETA : marca
```
| Nuevo | Qué guarda | Sale de |
|---|---|---|
| `MARCA` | Nombre (no existe en v1) | D-013 (nivel marca) |
| `REGLA_MARGEN` | Nivel (SKU / marca / categoría / general) y % de margen; gana la más específica | D-013, RN-PRE-04 |
| Campos en `SKU` | Precio manual sí/no, margen mínimo, mínimo manual de reposición, "por qué ofrecerlo" (P2) | RF-PRE-09, RN-COM-01, RF-NOV-01 |
| `ETIQUETA_A_REIMPRIMIR` | Cola de SKU con precio cambiado, hasta imprimir | RF-PRE-07 |
| `ETIQUETA_PREFERENCIA` y `PRODUCTO_ETIQUETA` | Etiquetas (sin TACC, keto…), compartidas con clientes | RF-CLI-02, D-006 |
| Parámetros generales | Colchón de seguridad (30 %), margen general, tolerancia de freezer (3 meses), valores de RN-CLI-05 | RF-PRE-05, RN-VTO-07 |

**Nombres:** "etiqueta de preferencia" (sin TACC) y "etiqueta impresa" (A4 con precio) son cosas distintas en el modelo.

### 2.2 Stock, lotes y vencimientos
```mermaid
erDiagram
    SKU ||--o{ LOTE : agrupa
    SKU ||--o{ MOVIMIENTO_STOCK : mueve
    LOTE o|--o{ MOVIMIENTO_STOCK : precisa
    LINEA_RECEPCION ||--o{ MOVIMIENTO_STOCK : ingresa
    LINEA_VENTA o|--o{ MOVIMIENTO_STOCK : "origina (FEFO)"
    BAJA_MERMA ||--|{ MOVIMIENTO_STOCK : origina
    LOTE ||--o{ PROMOCION_SUGERIDA : genera
    PROMOCION_SUGERIDA o|--o| PROMOCION : "al aprobarse crea"
    LOTE ||--o{ TAREA_LOTE : "en tarea"
    TAREA ||--o{ TAREA_LOTE : "agrupa lotes del día"
```
| Nuevo | Qué guarda | Sale de |
|---|---|---|
| Campos en `CATEGORIA` y `PRODUCTO` | Tipo de vencimiento (corto / normal / no vence), umbral de "próximo a vencer", días de heladera, % de promoción por defecto. El producto hereda de la categoría y puede tener excepción | RF-VTO-01/03/12, RN-VTO-02/08 |
| Campos en `LOTE` | Fecha de recepción, fecha de freezado (nula si no se freezó), estado por acción (activo / agotado / dado de baja) | RF-VTO-12/13, M-01 |
| `TAREA_LOTE` | Lotes agrupados en una tarea automática (una por día) | RF-VTO-06 |
| `BAJA_MERMA` | Motivo (vencido / roto), costo, autor; origina el movimiento de salida. Lo vendido bajo costo no es baja (RT-11) | RF-VTO-10 (mide O1) |
| `PROMOCION_SUGERIDA` | Lote, % propuesto y editado, estado (M-04), quién aprobó; al aprobarse crea la `PROMOCION` del v1 limitada al lote | RF-VTO-07, RF-PRE-03 |

### 2.3 Compras y proveedores
```mermaid
erDiagram
    PROVEEDOR ||--o{ PRODUCTO_PROVEEDOR : provee
    SKU ||--o{ PRODUCTO_PROVEEDOR : "se compra a"
    PROVEEDOR ||--o{ PEDIDO_PROGRAMADO : tiene
    PEDIDO_PROGRAMADO ||--|{ LINEA_PROGRAMADA : "productos base"
    PEDIDO_PROGRAMADO o|--o{ PEDIDO_PROVEEDOR : "genera borrador"
    PROVEEDOR ||--o{ PEDIDO_PROVEEDOR : recibe
    PEDIDO_PROVEEDOR ||--|{ LINEA_PEDIDO : contiene
    SKU ||--o{ LINEA_PEDIDO : pedido
    PEDIDO_PROVEEDOR o|--o{ RECEPCION : "vínculo opcional"
    RECEPCION ||--|{ LINEA_RECEPCION : contiene
    PEDIDO_PROVEEDOR o|--o{ TAREA : "origen: hacer pedido"
```
| Nuevo | Qué guarda | Sale de |
|---|---|---|
| `PRODUCTO_PROVEEDOR` | SKU, proveedor, preferido sí/no, código o descripción del proveedor, último costo y su fecha | RF-COM-01, RN-PRE-05/06 |
| Campos en `PROVEEDOR` | Monto mínimo, canal (web / WhatsApp / otro), web, días de cierre de pedido | RF-COM-04/05/17 |
| `PEDIDO_PROVEEDOR` y `LINEA_PEDIDO` | Estado (M-05), cantidades pedidas y recibidas, urgente sí/no | RF-COM-06/07 |
| `PEDIDO_PROGRAMADO` y `LINEA_PROGRAMADA` | Frecuencia, día de llegada, cantidad base; ocurrencias saltadas o movidas | RF-COM-16/18 |

### 2.4 Clientes, tareas y take away
```mermaid
erDiagram
    PERSONA ||--o| CLIENTE : tiene
    CLIENTE ||--o{ CLIENTE_ETIQUETA : tiene
    ETIQUETA_PREFERENCIA ||--o{ CLIENTE_ETIQUETA : marca
    CLIENTE ||--o{ SUGERENCIA_ETIQUETA : recibe
    ETIQUETA_PREFERENCIA ||--o{ SUGERENCIA_ETIQUETA : sugerida
    CLIENTE o|--o{ VENTA : compra
    CLIENTE ||--o{ PEDIDO_CLIENTE : "take away (P2)"
    PEDIDO_CLIENTE ||--|{ LINEA_PEDIDO_CLIENTE : contiene
    SKU ||--o{ LINEA_PEDIDO_CLIENTE : reservado
    PEDIDO_CLIENTE o|--o| VENTA : "al pagarse se convierte en"
    USUARIO o|--o{ TAREA : "asignada a (opcional)"
    USUARIO o|--o{ TAREA : "hecha por"
```
| Nuevo | Qué guarda | Sale de |
|---|---|---|
| `CLIENTE_ETIQUETA` | Etiqueta confirmada, quién la confirmó y cuándo (nunca automática); **opcional y solo con el consentimiento del cliente** para guardar etiquetas | RF-CLI-02, RN-CLI-01, D-022 |
| `SUGERENCIA_ETIQUETA` | Etiqueta sugerida, estado (confirmada / rechazada), fecha; evita re-sugerir antes de 30 días. **Nunca para etiquetas sensibles** | RF-CLI-04, D-022 |
| Campos en `CLIENTE` | Límite de deuda (opcional), cuenta corriente suspendida, consentimiento para mensajes con fecha de alta o baja | RF-CLI-09/10/11 |
| `TAREA` | Tipo (manual / automática), origen (lote, pedido, contador…), asignada a (opcional), hecha por y cuándo | D-005, RF-TAR-01 |
| `PEDIDO_CLIENTE` y líneas (P2) | Estado (M-17), venta generada al pagar | RF-TKA-01 a 04 |
| `OBJETIVO_MENSUAL` (P2) | Mes, total o categoría, ventas y margen objetivo, % de ajuste | RF-OBJ-01 |

## 3. Datos calculados (no se guardan)
| Dato | Cómo se obtiene | Motivo |
|---|---|---|
| Estado del lote por fecha (vigente, próximo, vencido, en tolerancia, para baja) | Fechas del lote + umbral + hoy | M-01 (Agus): si la revisión diaria falla, ningún lote queda con un estado viejo. Se guardan los estados por acción, como dice M-01: freezado, agotado y dado de baja (corregido en v0.2, I-7) |
| Punto de reposición | Ventas recientes (días con stock) × días de cobertura | RF-COM-02 |
| Productos habituales, sugerencia de etiqueta, recompra | Historial de ventas (incluye el migrado) | RF-CLI-03/04, RF-REC-01 |
| Novedad | Primera recepción del SKU hace menos de 30 días | RF-NOV-02 |
| Reserva de take away | Suma de líneas de pedidos en estado *armado* | RF-TKA-02, RN-TKA-02; evita un saldo de reserva que se desincronice |

## 4. Diccionario de datos
**Convenciones** (heredadas del v1): toda tabla tiene `id` (entero sin signo, clave interna), `created_at` y autor
cuando corresponde; las claves foráneas terminan en `_id`. Tipos lógicos: `DEC(18,2)` importe, `DEC(18,6)` precio
o costo unitario, `DEC(18,3)` cantidad, `DEC(9,6)` porcentaje, `ENUM(...)` lista cerrada. "Oblig." = no admite nulo.
Las restricciones entre filas (sumas, "uno solo activo") se validan en el servicio dentro de la transacción, como
indica el v1; las de una fila van como `CHECK`, `UNIQUE` o clave foránea.

### 4.1 Entidades centrales (prioridad 1)

#### `CATEGORIA`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| nombre | texto(80) | sí | único dentro del mismo padre | v1 |
| padre_id | FK `CATEGORIA` | no | sin ciclos; dos niveles iniciales (rubro / subrubro) | v1 |
| tipo_vencimiento | ENUM(CORTO, NORMAL, NO_VENCE) | sí | valor que heredan sus productos | RF-VTO-01 |
| umbral_proximo_dias | entero | no | > 0; si es nulo se usa el general | RF-VTO-03, RN-VTO-02 |
| dias_heladera | entero | no | > 0; solo frescos; nulo = no aplica | RF-VTO-12 |
| pct_promo_vencimiento | DEC(9,6) | no | 0 a 100; si es nulo se usa el general | RF-VTO-07, RN-VTO-08 |

#### `PRODUCTO`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| nombre | texto(120) | sí | — | v1 |
| categoria_id | FK `CATEGORIA` | sí | — | v1 |
| marca_id | FK `MARCA` | no | — | D-013 |
| tipo_vencimiento | ENUM | no | nulo = hereda de la categoría | RF-VTO-01 |
| umbral_proximo_dias | entero | no | excepción del producto (gana sobre la categoría) | RN-VTO-02 |
| dias_heladera | entero | no | excepción del producto | RF-VTO-12 |
| estado | ENUM(ACTIVO, INACTIVO) | sí | inactivo conserva historial | v1 |

#### `SKU`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| producto_id | FK `PRODUCTO` | sí | todo producto tiene al menos un SKU | v1, D-016 |
| codigo_comercial | texto(40) | sí | UNIQUE | v1 |
| unidad | ENUM(UNIDAD, KG) | sí | UNIDAD exige cantidad entera; KG, múltiplos de 0,001 | v1 |
| maneja_stock | booleano | sí | — | v1 |
| precio_manual | booleano | sí | por defecto no; si es sí, no se actualiza solo (RF-PRE-08) | RF-PRE-09 |
| margen_minimo_pct | DEC(9,6) | no | aviso si el margen real queda por debajo | RF-PRE-09 |
| minimo_reposicion | DEC(18,3) | no | mínimo manual; el punto de reposición es el mayor entre este y el calculado | RN-COM-01 |
| por_que_ofrecerlo | texto(500) | no | prioridad 2 | RF-NOV-01 |
| activo | booleano | sí | — | v1 |

El precio vigente está en `PRECIO_BASE` (v1, con vigencias). Costo: en `PRODUCTO_PROVEEDOR`.

#### `LOTE`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| sku_id | FK `SKU` | sí | — | v1 |
| codigo_lote | texto(40) | no | **opcional**: si el envase no lo trae, el servicio genera un código interno (por ejemplo `INT-` + fecha de recepción + secuencia); nulo en stock migrado (red-team RT-26) | RF-VTO-02 |
| fecha_vencimiento | fecha | no | ídem; nula = lote *desconocido* (RN-VTO-01) | RF-VTO-02, RF-VTO-11 |
| origen | ENUM(RECEPCION, APERTURA) | sí | APERTURA = stock migrado | v1 |
| fecha_recepcion | fecha | sí | base de los días de heladera | RF-VTO-12 |
| freezado_en | instante | no | se completa una sola vez; todo el lote (RN-VTO-06) | RF-VTO-13 |
| freezado_por | FK `USUARIO` | no | obligatorio si `freezado_en` no es nulo (CHECK) | RF-VTO-13 |
| estado_accion | ENUM(ACTIVO, AGOTADO, DADO_DE_BAJA) | sí | se actualiza en la misma transacción que el movimiento que lo provoca | M-01 |

Los estados por fecha (vigente, próximo, vencido, en tolerancia, para baja) **no se guardan** (sección 3).

#### `MOVIMIENTO_STOCK`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| sku_id | FK `SKU` | sí | — | v1 |
| deposito_id | FK `DEPOSITO` | sí | una fila operativa inicial | v1 |
| lote_id | FK `LOTE` | no | nulo = faltante sin lote hasta conciliar (RF-VTO-08) | v1 |
| cantidad | DEC(18,3) | sí | con signo; ≠ 0 | v1 |
| clase | ENUM(APERTURA, RECEPCION, VENTA, AJUSTE, CORRECCION, MERMA) | sí | MERMA es nueva | v1, RF-VTO-10 |
| origen (FK exclusivas) | `linea_recepcion_id` / `linea_venta_id` / `baja_merma_id` / `ajuste_id` | — | exactamente una según la clase (CHECK) | v1 |
| advertencia | ENUM(NINGUNA, PROXIMO, VENCIDO, TOLERANCIA) | sí | registra que se vendió con advertencia | RN-VTO-03, RF-VTO-09 |
| fecha, autor_id | instante, FK `USUARIO` | sí | — | v1 |

Nunca se borra ni se edita: se compensa con otro movimiento (v1).

#### `BAJA_MERMA`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| lote_id | FK `LOTE` | no | nulo solo para stock sin lote | RF-VTO-10 |
| sku_id | FK `SKU` | sí | — | RF-VTO-10 |
| cantidad | DEC(18,3) | sí | > 0 | RF-VTO-10 |
| motivo | ENUM(VENCIDO, ROTO) | sí | lo vendido bajo costo ya salió con la venta; su pérdida se mide desde las ventas con promoción por vencimiento (red-team RT-11) | RF-VTO-10 |
| costo_unitario | DEC(18,6) | sí | copia del costo al momento (no cambia después); **lo pone el servidor** desde el costo del lote: la vendedora registra bajas pero no ve ni manda el costo (S-ARQ-03, confirmado por Agus el 2026-11-06) | RF-VTO-10, O1 |
| costo_total | DEC(18,2) | sí | cantidad × costo_unitario | RF-VTO-10 |
| fecha, autor_id, observacion | fecha, FK, texto | sí, sí, no | — | RNF-05 |

Fuente del informe mensual de pérdida por vencimiento (objetivo O1).

#### `PROMOCION_SUGERIDA`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| lote_id | FK `LOTE` | sí | una sola en estado SUGERIDA, APROBADA o VIGENTE por lote | RF-VTO-07 |
| pct_sugerido | DEC(9,6) | sí | el de la categoría al momento de crearla | RN-VTO-08 |
| pct_aprobado | DEC(9,6) | no | editable antes de aprobar | RN-VTO-08 |
| estado | ENUM(SUGERIDA, APROBADA, RECHAZADA, CADUCADA, VIGENTE, FINALIZADA) | sí | transiciones de M-04 | M-04 |
| aviso_bajo_costo | booleano | sí | avisa, no bloquea | RF-VTO-07 |
| decidida_por, decidida_en | FK `USUARIO`, instante | no | solo Administrador o Superadmin (RN-VTO-05) | RF-VTO-07 |
| promocion_id | FK `PROMOCION` | no | se completa al aprobar | RF-PRE-03 |

#### `PRODUCTO_PROVEEDOR`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| sku_id, proveedor_id | FK, FK | sí | UNIQUE(sku_id, proveedor_id) | RF-COM-01 |
| preferido | booleano | sí | a lo sumo uno por SKU (servicio) | RF-COM-01 |
| codigo_proveedor | texto(80) | no | código o descripción que usa ese proveedor | RF-COM-01 |
| ultimo_costo | DEC(18,6) | no | **dato sensible**: nunca llega a la vendedora (RN-COM-04) | RF-COM-01 |
| fecha_ultimo_costo | fecha | no | ventana de 90 días y aviso a los 30 (RN-PRE-05/06) | RN-PRE-05 |
| activo | booleano | sí | — | RN-PRE-05 |

#### `PEDIDO_PROVEEDOR` y `LINEA_PEDIDO`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| proveedor_id | FK `PROVEEDOR` | sí | proveedor activo para crear (RN-COM-05) | RF-COM-06 |
| origen | ENUM(SUGERENCIA, PROGRAMADO, MANUAL) | sí | — | RF-COM-06/16 |
| pedido_programado_id | FK | no | obligatorio si origen = PROGRAMADO | RF-COM-17 |
| fecha_llegada_prevista | fecha | no | — | RF-COM-16 |
| estado | ENUM(BORRADOR, ENVIADO, RECIBIDO_PARCIAL, RECIBIDO_TOTAL, CERRADO_CON_FALTANTE, CANCELADO) | sí | transiciones de M-05 | M-05 |
| enviado_en, cerrado_por, motivo_cierre | instante, FK, texto | no | cierre/cancelación desde enviado: solo administración | M-05 |
| *Línea:* sku_id, cantidad_pedida | FK, DEC(18,3) | sí | > 0; UNIQUE(pedido_id, sku_id) | RF-COM-06 |
| *Línea:* urgente, esperar_juntar | booleano | sí | urgente = stock en cero (RF-COM-04) | RF-COM-04 |

La cantidad recibida **se calcula** de las recepciones vinculadas (no se guarda dos veces).

#### `VENTA` y `LINEA_VENTA` (v1, ajustadas por el TP1)
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| numero | entero | sí | UNIQUE. En el sistema se guarda como texto `0002-00000001`: punto de venta **0002**, para no repetir los números de Loguisoft, que usa el 0001 (D-34 (dudas)) | v1 |
| fecha_negocio, instante | fecha, instante | sí | los informes cuentan por fecha de venta (RN-PAN-02). La fecha de negocio depende del rol (RN-VEN-05, D-30 (dudas)) | v1 |
| vendedor_id, turno_id | FK, FK | sí | turno abierto de la caja (M-14) | v1 |
| cliente_id | FK `CLIENTE` | no | nulo = consumidor final; no puede quedar con saldo (RN-CLI-03) | v1 |
| estado | ENUM(BORRADOR, CONFIRMADA, ANULADA) | sí | *pagada* / *con saldo* (M-13) se calculan con las aplicaciones de cobro | v1, M-13 |
| subtotal, descuentos | DEC(30,15) | sí | precisión completa, sin redondear por paso | v1 |
| ajuste_redondeo | DEC(30,15) | sí | mayor que −1 y hasta 0: **siempre hacia abajo**; misma precisión que el subtotal, para que subtotal − descuentos + ajuste = total exacto | RN-VEN-01 |
| total | DEC(18,2) | sí | pesos enteros | v1, RF-VEN-04 |
| clave_idempotencia | texto(64) | sí | UNIQUE: un reintento devuelve la misma venta | v1 |
| pedido_cliente_id | FK | no | prioridad 2 (take away) | RF-TKA-03 |
| *Línea:* sku_id, cantidad, posicion | FK, DEC(18,3), entero | sí | UNIQUE(venta_id, posicion) | v1 |
| *Línea:* nombre, unidad, precio_unitario (copias) | texto, ENUM, DEC(18,6) | sí | no cambian si cambia el catálogo (RN-PRE-02) | v1 |

Descuentos y recargos de cada línea: `AJUSTE_PRECIO` (v1), con el mayor descuento elegible sin acumular (RN-PRE-01).

#### `TURNO` (v1, ajustado por M-14)
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| caja_id | FK `CUENTA` (caja menor) | sí | un solo turno no confirmado por caja (servicio) | M-14 |
| abierto_por, apertura_en | FK, instante | sí | — | v1 |
| fondo_esperado, fondo_contado | DEC(18,2) | sí | esperado = saldo de la caja al abrir: el fondo que dejó el turno anterior más los movimientos de la administración entre turnos. Es el que se mostró en el último conteo a ciegas de quien abre (D-27 (dudas)) | M-14 |
| motivo_diferencia_apertura | texto | no | obligatorio si esperado ≠ contado | M-14 |
| estado | ENUM(ABIERTO, EN_CIERRE, CONFIRMADO) | sí | EN_CIERRE es nuevo (M-14): rechaza el efectivo (RT-29) | v1, M-14 |
| cierre_iniciado_por, cierre_iniciado_en | FK `USUARIO`, instante | no | se completan al empezar el cierre (EN_CIERRE) y se vacían si se cancela | M-14, F1.2 |
| efectivo_esperado, efectivo_contado | DEC(18,2) | no | solo efectivo; se completan al cerrar | v1 |
| motivo_diferencia_cierre, fondo_retenido | texto, DEC(18,2) | no | — | v1, M-14 |
| confirmado_por, confirmado_en | FK, instante | no | confirma quien empezó el cierre o la administración (`08` 4.2) | v1, F1.2 |

Quién cobró cada operación queda en el autor de cada movimiento de cuenta (M-14).
**Implementado en F1.2** (migración `202611070001_shared_shift`; en el código, `Shift.expectedOpeningCash`,
`openingDifferenceReason`, `closingStartedById`, `closingStartedAt`, `closedById` y el estado `CLOSING`;
`AccountMovement.authorId` para el autor):
- La **diferencia de apertura** se registra como un ajuste de caja (`CashAdjustment`, con motivo y autor) con su
  movimiento de cuenta **sin turno**: el fondo contado ya la incluye, así el esperado del turno no la cuenta dos veces.
- Cada conteo declarado al abrir queda en la auditoría con autor, hora, lo contado y el esperado (D-27 (dudas)).
- Un movimiento de efectivo de la administración sin turno abierto (devolución, corrección, pago a proveedor) queda
  sin turno; el ajuste de una corrección referencia el turno corregido (M-14).

#### `CLIENTE` (v1, ampliado)
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| persona_id | FK `PERSONA` | sí | UNIQUE; el DNI vive en `PERSONA.documento`: **opcional, único cuando está cargado** | v1, RN-CLI-04, D-016 |
| cc_habilitada | booleano | sí | sin habilitar no puede dejar deuda | RF-CLI-08 |
| cc_suspendida | booleano | sí | compra al contado y paga, sin deuda nueva | RF-CLI-11 |
| limite_deuda | DEC(18,2) | no | advierte, no bloquea | RF-CLI-09 |
| lista_precio_id | FK | no | — | v1, RF-PRE-01 |
| consiente_mensajes | booleano | sí | por defecto no | RF-CLI-10 |
| consentimiento_fecha | instante | no | fecha del último alta o baja; el historial queda en auditoría | RF-CLI-10 |
| consiente_etiquetas | booleano | sí | por defecto no; **separado** de `consiente_mensajes`. Sin consentimiento no se guardan etiquetas ni se le sugieren | D-022 |
| consentimiento_etiquetas_fecha | instante | no | fecha del último alta o baja; el historial queda en auditoría. **Al revocarlo se borran** sus `CLIENTE_ETIQUETA` y `SUGERENCIA_ETIQUETA` | D-022 |

Etiquetas: `CLIENTE_ETIQUETA` (4.2). El saldo de cuenta corriente se calcula (v1).

#### `TAREA`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| titulo | texto(160) | sí | — | RF-TAR-01 |
| tipo | ENUM(MANUAL, AUTOMATICA) | sí | — | RF-TAR-01 |
| origen | ENUM(VENCIMIENTO, FREEZAR, BAJA, PEDIDO, CONTADOR, TAKE_AWAY, NOVEDAD, OTRA) | sí | — | RF-VTO-06/13, RF-COM-17, RF-TKA-04, RF-NOV-02 |
| fecha | fecha | sí | día al que corresponde | RF-VTO-06 |
| clave_dedupe | texto(80) | no | UNIQUE: la revisión diaria no duplica (ej.: `VENCIMIENTO:2026-11-05`) | M-02 |
| pedido_proveedor_id, pedido_cliente_id | FK | no | según el origen; los lotes van en `TAREA_LOTE` | RF-COM-17, RF-TKA-04 |
| asignada_a | FK `USUARIO` | no | opcional (D-005) | D-005 |
| estado | ENUM(PENDIENTE, HECHA) | sí | — | RF-TAR-01 |
| hecha_por, hecha_en | FK, instante | no | obligatorios si estado = HECHA (CHECK) | CA-TAR-01 |
| creada_por | FK `USUARIO` | no | nulo = la creó el sistema | RF-TAR-01 |

#### `REGLA_MARGEN`
| Campo | Tipo | Oblig. | Restricciones / regla | Origen |
|---|---|---|---|---|
| nivel | ENUM(SKU, MARCA, CATEGORIA, GENERAL) | sí | — | D-013 |
| sku_id / marca_id / categoria_id | FK | no | exactamente el que corresponde al nivel; ninguno si es GENERAL (CHECK) | D-013 |
| pct_margen | DEC(9,6) | sí | ≥ 0 | D-013 |
| — | — | — | una sola regla por destino; una sola GENERAL | RN-PRE-04 |

### 4.2 Otras entidades (atributos clave)
| Entidad | Atributos clave | Origen |
|---|---|---|
| `MARCA` | nombre (UNIQUE) | D-013 |
| `ETIQUETA_PREFERENCIA` | nombre (UNIQUE), activa, **sensible** (booleano: revela salud, religión o convicciones, Ley 25.326 art. 2; ej.: sin TACC, sin lactosa, sin azúcar, kosher y vegano, D-25 (dudas)). La marca la pone la administración. Se implementa en F3.2 | RF-CLI-02, D-022 |
| `PRODUCTO_ETIQUETA` | producto_id, etiqueta_id; UNIQUE del par | RF-CLI-02 |
| `CLIENTE_ETIQUETA` | cliente_id, etiqueta_id, confirmada_por, confirmada_en; UNIQUE del par. Solo si `CLIENTE.consiente_etiquetas` | RN-CLI-01, D-022 |
| `SUGERENCIA_ETIQUETA` | cliente_id, etiqueta_id, estado (PENDIENTE / CONFIRMADA / RECHAZADA), fecha; no re-sugerir si hay rechazo de menos de 30 días. **No se generan** para etiquetas con `sensible` ni para clientes sin `consiente_etiquetas` | RF-CLI-04, D-022 |
| `ETIQUETA_A_REIMPRIMIR` | sku_id, motivo (cambio de precio), creada_en, impresa_en | RF-PRE-07 |
| `TAREA_LOTE` | tarea_id, lote_id; UNIQUE del par | RF-VTO-06 |
| Campos nuevos en `PROVEEDOR` | monto_minimo DEC(18,2), canal ENUM(WEB, WHATSAPP, OTRO), url_web, dias_cierre entero | RF-COM-04/05/17 |
| `PEDIDO_PROGRAMADO` | proveedor_id, frecuencia ENUM(SEMANAL, QUINCENAL), dia_llegada, activo | RF-COM-16 |
| `LINEA_PROGRAMADA` | pedido_programado_id, sku_id, cantidad_base DEC(18,3) | RF-COM-16/18 |
| `OCURRENCIA_PROGRAMADA` | pedido_programado_id, fecha_original, fecha_nueva (si se movió), saltada | RF-COM-18 |
| `EJECUCION_PROGRAMADA` | tarea (revisión diaria o **respaldo**, H-SEG-02), fecha, inicio, fin, resultado; sirve para la recuperación al arrancar y para avisar si falló | `06` 2.2 (aceptada por Agus el 2026-11-06, D-020) |
| `AJUSTE_STOCK` | sku_id, lote_id (opcional), cantidad en el sistema, cantidad contada, diferencia, **motivo obligatorio**, autor, fecha; origina el movimiento `AJUSTE` (`ajuste_id`). Solo administración | RF-VTO-15 (red-team RT-10) |
| `PARAMETRO` | clave (UNIQUE), valor, tipo: colchón 30 %, margen general, umbral general, tolerancia de freezer 3 meses, % máximo de descuento de la vendedora, valores de RN-CLI-05. **Implementado en F1.4** (`Parameter`: clave, valor, tipo, quién y cuándo lo cambió; cada cambio con motivo y auditoría del antes y el después, D-43 (dudas)). Hoy tiene `sale.manualDiscount.sellerMaxPercent` = 15 (D-40 (dudas)); los demás se agregan en su fase. Si un parámetro es solo de Superadmin, se agrega `minRole` en su migración (D-49 (dudas)). El umbral de advertencia del vuelto (5 por defecto, D-38 (dudas)) vive en `CommercePolicy.changeWarningMultiple` | RF-PRE-04/05, RN-VTO-07 |
| `REGLA_DESCUENTO_MEDIO` (implementada en F1.4: `PaymentMethodDiscountRule`) | días de la semana (máscara de bits, 0 domingo … 6 sábado), % (DEC(9,6)), monto mínimo del bruto (DEC(18,2), se aplica si el bruto lo **supera**), activa, creada y cambiada por quién y cuándo. Vale para efectivo y transferencia como un mismo medio; no se borra, se desactiva. Semilla: jueves y viernes 5 %, miércoles 10 % con mínimo $30.000 | RN-PRE-07, D-5, D-41, D-43 (dudas) |
| `EXPORTACION_CONTADOR` (implementada en F1.4: `AccountantExport`) | mes (`AAAA-MM`, UNIQUE), exportado en, exportado por. Un mes registrado no admite ventas con esa fecha (409 `SALE_MONTH_EXPORTED`). Queda vacía hasta que la complete la exportación de F3.5 (RF-VEN-10); sin marca manual | RN-VEN-05, D-30 (dudas) |
| Campo nuevo en `COMPONENTE_COBRO` (implementado en F1.3: `PaymentComponent.tenderedAmount`) | efectivo_entregado DEC(18,2), opcional: solo en efectivo y ≥ lo aplicado (CHECK). Vacío (NULL) = no se registró, sin vuelto. El importe del componente sigue siendo lo aplicado, lo único que entra a la caja | RF-COB-03, D-7, D-39 (dudas) |
| `PEDIDO_CLIENTE` (P2) | cliente_id, estado (M-17), creado_en, venta_id (al pagar) | RF-TKA-01 a 04 |
| `LINEA_PEDIDO_CLIENTE` (P2) | pedido_cliente_id, sku_id, cantidad | RF-TKA-02 |
| `OBJETIVO_MENSUAL` (P2) | mes, categoria_id (nulo = total), ventas_objetivo, margen_objetivo, pct_ajuste | RF-OBJ-01 |

Las entidades del v1 que no aparecen arriba (persona, usuario y roles, código de barras, precio base, listas y
promociones, cobros, cuentas, Payway, recepción, documentos y pagos a proveedores, gastos, auditoría, importación
y aperturas) se toman **sin cambios** del diccionario del modelo v1 (`anexos/modelo-v1-prototipo.md`, D-003).

## 5. Flujos de datos
Cada flujo muestra **qué dato entra, qué se valida, cómo se transforma y dónde se guarda**. La lógica de pantalla y
las decisiones del usuario ya están en `04-logica` (se cita el modelo); acá se mira el movimiento de los datos.
Convención de los diagramas: rectángulo = proceso, cilindro = tabla, rombo = validación.

### F-1 · Recepción de mercadería → lotes y stock (M-06)
```mermaid
flowchart LR
    A[/Remito o factura del proveedor<br/>+ envases con lote y fecha/] --> B[Carga en PC o celular<br/>lector de códigos]
    B --> V{Validar renglón}
    V -- "falta la fecha o ya pasó<br/>y no es 'no vence'" --> B
    V -- ok --> T[Confirmar recepción<br/>transacción única]
    T --> R[(RECEPCION y<br/>LINEA_RECEPCION)]
    T --> L[(LOTE<br/>nuevo por renglón)]
    T --> M[(MOVIMIENTO_STOCK<br/>clase RECEPCION, +)]
    T --> S[(stock_saldo<br/>auxiliar)]
    T -. si hay pedido .-> P[(PEDIDO_PROVEEDOR<br/>estado M-05)]
    T -. si cargó costo<br/>administración .-> C[(PRODUCTO_PROVEEDOR<br/>último costo y fecha)]
    C --> PS[Recalcular precio sugerido M-10]
    PS --> E[(ETIQUETA_A_REIMPRIMIR<br/>al confirmar precio)]
```
| Paso | Detalle |
|---|---|
| Origen | Remito/factura y envases (lote y fecha impresos, S1 de `01`). Lo carga la administración o la vendedora. |
| Validación | SKU existente y activo; cantidad > 0 con la precisión de su unidad; **fecha obligatoria** salvo *no vence*; código de lote opcional, con lote interno si falta (RF-VTO-02, RT-26); **fecha de vencimiento anterior a hoy → no se confirma** (RF-VTO-02 y CA-VTO-02c de `03` v1.12; decisión de Agus, que reemplaza la advertencia propuesta en v0.3); proveedor activo (RN-COM-05). La vendedora **no** envía costo: el servidor lo rechaza si viene (RN-COM-04). |
| Transformación | Cada renglón crea un `LOTE` (fecha de recepción = hoy) y un movimiento positivo. El estado del pedido vinculado se recalcula con las cantidades recibidas. Un costo distinto actualiza `PRODUCTO_PROVEEDOR` y dispara el precio sugerido. |
| Destino | Tablas del diagrama, en **una sola transacción** (v1, invariante 1 aplicado a recepciones). |
| Ciclo de vida | El lote vive hasta *agotado* o *dado de baja* (M-01); nunca se borra. La recepción se corrige anulándola con movimientos compensatorios (RF-COM-12). |
| Fallos | Corte de red o error al confirmar: no queda nada a medias; el reintento con la misma clave no duplica stock (RN-VEN-02/03). Costo pendiente (lo cargó la vendedora): el lote ya es vendible con el precio actual y queda una marca de costo pendiente para la administración (M-06). |

### F-2 · Venta en el mostrador → stock por FEFO, cobro y caja (M-12, M-03, M-15)
```mermaid
flowchart LR
    A[/Producto escaneado<br/>o buscado + cantidad/] --> P[Vista previa<br/>precio y descuentos<br/>calculados en el servidor]
    P --> V{Validar al confirmar}
    V -- "precio cambió" --> P
    V -- "deuda sin cc habilitada<br/>o suspendida" --> P
    V -- ok --> T[Confirmar venta<br/>transacción única]
    T --> VE[(VENTA, LINEA_VENTA<br/>AJUSTE_PRECIO)]
    T --> F[FEFO M-03]
    F --> M[(MOVIMIENTO_STOCK<br/>clase VENTA, −<br/>uno por lote tomado)]
    F --> LO[(LOTE.estado_accion<br/>AGOTADO si llega a 0)]
    T --> CO[(COBRO y<br/>COMPONENTE_COBRO)]
    CO --> MC[(MOVIMIENTO_CUENTA<br/>caja del turno, billetera)]
    CO --> PP[(Pendiente Payway<br/>si es tarjeta o QR)]
    T -. saldo .-> PC[(Partida a cobrar<br/>cuenta corriente)]
```
| Paso | Detalle |
|---|---|
| Origen | Vendedora o dueña, en PC o celular; lector USB o cámara. |
| Validación | Turno abierto en la caja (M-14); cantidad con la precisión de la unidad; **precio y descuentos los calcula el servidor**, no el cliente (v1, invariante 1); total de componentes = total cobrado (invariante 3); sin cliente o sin cuenta corriente habilitada (o suspendida) no puede quedar saldo (RN-CLI-03, RF-CLI-11); límite de deuda: solo advierte. |
| Transformación | Precio vigente + mayor descuento elegible por renglón (RN-PRE-01) → subtotal con precisión completa → total redondeado hacia abajo con el ajuste guardado (RN-VEN-01). FEFO reparte la cantidad entre lotes (sin fecha primero) y marca advertencias; si falta stock, el resto sale **sin lote** (RF-VTO-08). Las copias de nombre y precio quedan en la línea (RN-PRE-02). |
| Destino | Todo en **una transacción**: venta, movimientos de stock, cobro, movimientos de cuenta y, si corresponde, la partida de cuenta corriente. |
| Ciclo de vida | Venta: borrador → confirmada → (anulada) (M-13); *pagada / con saldo* se calcula. Nunca se borra; anular genera movimientos compensatorios. Una venta pagada se anula en un paso: sus cobros vigentes se revierten en la misma transacción (F1.5, D-6 (dudas); M-13). |
| Fallos | Doble clic o reintento: la `clave_idempotencia` devuelve la misma venta. Dos ventas simultáneas del mismo lote: las filas de stock se bloquean en orden estable (v1) para no vender dos veces la misma unidad. Si la transacción falla, no se descuenta stock ni se registra dinero. |

### F-3 · Migración desde Loguisoft (RF-MIG-01/02)
```mermaid
flowchart LR
    A[/Exportación de Loguisoft<br/>clientes, productos, proveedores,<br/>saldos, ventas desde 01/01/2025/] --> AN[Analizar y mapear<br/>campos y códigos]
    AN --> ST[(Área de preparación<br/>EJECUCION_IMPORTACION<br/>FILA_ORIGEN)]
    ST --> V{Validar y<br/>aprobar}
    V -- incidencias --> AN
    V -- "la dueña aprueba saldos" --> E[Ensayo en copia<br/>y conciliación]
    E --> I[Importar con fecha de corte]
    I --> MA[(Maestros: PERSONA, CLIENTE,<br/>PROVEEDOR, PRODUCTO, SKU)]
    I --> AP[(APERTURA_*: saldos de clientes,<br/>proveedores, cuentas y Payway)]
    I --> LS[(LOTE origen APERTURA<br/>sin fecha = desconocido)]
    I --> HI[(Historial de ventas<br/>solo para cálculos e informes)]
    I --> CR[(CORRESPONDENCIA_ORIGEN<br/>id externo ↔ interno)]
```
| Paso | Detalle |
|---|---|
| Origen | Exportación de Loguisoft (S-MIG-01 confirmado: ventas desde el 01/01/2025). Archivos crudos **fuera del repositorio** (v1). Para el TP y las pruebas, **solo datos ficticios** (RNF-12). |
| Validación | Códigos únicos; DNI único cuando está cargado (RN-CLI-04), los repetidos van a incidencia; unidades UNIDAD/KG coherentes; decimales sin pérdida; saldos aprobados por la dueña antes de operar (RF-MIG-01). |
| Transformación | Cada fila se mapea y queda registrada su correspondencia. El stock inicial entra como lotes de **apertura sin fecha** (estado *desconocido*, RF-VTO-11), que después se completan con la recorrida guiada. Los saldos entran como **aperturas**, nunca como ventas ficticias (v1). Las ventas históricas se guardan **sin descontar stock ni generar cobros** (RF-MIG-02). |
| Destino | Tablas del diagrama, separando el **historial** (alimenta punto de reposición, habituales, informes) del **libro operativo** (parte de las aperturas). |
| Ciclo de vida | Se hace una vez. El área de preparación se conserva hasta conciliar y después se puede borrar (tanda 4); las correspondencias quedan para trazabilidad. |
| Fallos | Ensayo en copia antes de importar; si la conciliación no cierra, no se opera. Una ejecución repetida no duplica (UNIQUE por sistema, entidad e id externo). |

### F-4 · Conciliación de liquidaciones de Payway (RF-PAY-01)
```mermaid
flowchart LR
    A[/Archivo de liquidación<br/>de Payway/] --> P[Importar y leer<br/>bruto, deducciones, neto]
    P --> V{¿bruto = neto +<br/>deducciones?}
    V -- no --> X[Incidencia<br/>sin conciliar]
    V -- sí --> AS[Asignar a partidas pendientes<br/>cobros con tarjeta o QR,<br/>o pendientes de apertura]
    AS --> L[(LIQUIDACION_PAYWAY<br/>ASIGNACION, DEDUCCION)]
    AS --> PP[(Pendiente Payway<br/>se reduce el bruto)]
    AS --> B[(MOVIMIENTO_CUENTA<br/>neto al banco)]
```
| Paso | Detalle |
|---|---|
| Origen | Archivo de liquidación que la administración descarga de Payway (sin integración por API, fuera de alcance en `01`). |
| Validación | Identidad de la liquidación única (no importar dos veces); bruto = neto + deducciones (v1, invariante 5); la suma asignada no supera el pendiente de cada partida. |
| Transformación | Cada liquidación reduce el pendiente del procesador, registra aranceles, IVA y retenciones como deducciones y acredita el neto en el banco. **No crea ventas ni cobros nuevos** (RF-PAY-01). |
| Destino | Tablas del diagrama, en una transacción por liquidación. |
| Ciclo de vida | El pendiente Payway **no cuenta como dinero disponible** hasta acreditarse (RN-PAN-02). Las liquidaciones se conservan como respaldo contable (tanda 4). |
| Fallos | Diferencias o partidas sin asignar quedan como incidencia visible para la administración; nada se descarta en silencio. Reimportar el mismo archivo no duplica. |

### F-5 · Revisión diaria automática (M-02), resumen
Lee lotes, parámetros, ventas y pedidos programados; **escribe** `TAREA` (+ `TAREA_LOTE`), `PROMOCION_SUGERIDA`
y borradores de `PEDIDO_PROVEEDOR`. Es **idempotente**: `TAREA.clave_dedupe` y la regla de una promoción activa
por lote evitan duplicados si corre dos veces. Si un día no corre, los estados por fecha no quedan viejos porque
se calculan (sección 3); al correr de nuevo, genera lo pendiente. Dónde y cómo corre se define en `06-arquitectura`.

## 6. Persistencia y ciclo de vida

### 6.1 Qué le exigen los datos al almacenamiento
| Exigencia | Por qué | Origen |
|---|---|---|
| **Transacciones** que abarcan varias tablas | Una venta escribe venta, líneas, stock por lote, cobro y cuentas a la vez: o todo o nada | v1 (invariante 1), M-12, F-2 |
| **Concurrencia** con bloqueo de filas | 3 usuarios a la vez sobre el mismo stock y la misma caja | RNF-03, F-2 |
| **Decimales exactos** | Dinero, kg con 3 decimales, porcentajes | RNF-09 |
| **Integridad entre entidades** | Movimientos que apuntan a su origen, aplicaciones de cobro, partidas | v1, sección 4 |
| **Consultas por agregación** | Punto de reposición, habituales, informes mensuales, panel de números | RF-COM-02, RF-CLI-03, RF-PAN |
| Volumen **chico** | ~2.000 productos, ~230 clientes, ~140 proveedores; ventas: **S-DAT-01**, unas 15 a 20 por día (≈ 4.500 a 6.000 por año) | `01-problema` |
| Mantenible por una persona | Agus solo | RNF-11 |

### 6.2 Alternativas
| Opción | A favor | En contra | Veredicto |
|---|---|---|---|
| **Relacional** (MySQL, PostgreSQL) | Transacciones ACID con varias tablas, claves foráneas, `DECIMAL` exacto ("used when it is important to preserve exact precision, for example with monetary data", manual de MySQL), SQL para agregaciones | Esquema rígido: cada cambio requiere migración (con Prisma está previsto en el prototipo) | **Elegida** |
| **Documental** (MongoDB) | Esquema flexible; una venta con sus líneas cabe en un documento | El modelo es muy relacional (stock por lote, aplicaciones de cobro, partidas). MongoDB soporta transacciones con varios documentos, pero su documentación advierte que tienen "a greater performance cost" y que no reemplazan un buen diseño de esquema: acá habría que usarlas en casi toda operación | Descartada |
| **Clave-valor / en memoria** (tipo Redis) | Muy rápida | No sirve como almacenamiento principal: sin integridad ni consultas por agregación | Descartada como principal; caché opcional, a evaluar en `06` |
| **Vectorial** | Búsqueda semántica (por ejemplo, para un asistente con IA) | No hay ese requisito: el asesor de RF-OBJ-02 (prioridad 2, a evaluar) trabaja sobre números del sistema, no sobre búsqueda de textos | No pertinente |
| **Grafo** | Recorridos de relaciones profundas | Las relaciones son de uno o dos saltos, sin recorridos | No pertinente |
| **Archivos / planilla** | Simple, conocida | Sin concurrencia segura ni transacciones; es lo que el sistema viene a reemplazar | Descartada |

### 6.3 Decisión (D-017, decidida por Mati y Agus el 2026-11-05)
**Base relacional, MySQL con InnoDB**: se **ratifica** la elección del prototipo de Agus (D-003, D-015).
- Cubre las exigencias de 6.1: InnoDB "adhere[s] closely to the ACID model" (manual de MySQL) y `DECIMAL` es exacto.
- **PostgreSQL** se consideró y cumple lo mismo; no hay un motivo de diseño que justifique cambiar lo que el
  prototipo ya tiene implementado. Las reglas del tipo "uno solo activo" (un proveedor preferido por SKU, una
  promoción activa por lote) se validan en el servicio dentro de la transacción, como ya prevé el v1 (invariante 8).
- **Matiz verificado:** el manual de MySQL aclara que algunos ajustes de configuración pueden sacrificar
  garantías ACID a cambio de rendimiento. La configuración se fija en `06` y se valida en `08`.
- Hosting, respaldo y restauración: `06-arquitectura` y `08-seguridad` (RNF-07).

### 6.4 Ciclo de vida y retención
| Datos | Se conserva | Al terminar | Origen / supuesto |
|---|---|---|---|
| Ventas, cobros, pagos, documentos de proveedor, movimientos de cuenta, turnos, liquidaciones de Payway | **10 años** como mínimo; nunca se editan, se compensan | Archivar; no se borran dentro del plazo | CCyC art. 328 (10 años; libros desde el último asiento, comprobantes desde su fecha). **S-DAT-02:** que aplique a estos registros se verifica en `08` con el contador |
| Movimientos de stock, lotes, bajas por merma | Igual que las ventas a las que se vinculan | Archivar | Trazabilidad de F-2; mide O1 |
| Historial migrado de Loguisoft | Igual que las ventas | Archivar | RF-MIG-02 |
| Datos de cliente (nombre, DNI, contacto) | Mientras haya relación comercial | A pedido del cliente o por inactividad: **anonimizar** (sin nombre, DNI ni contacto), conservando las ventas | Ley 25.326 (`08` 2.2, S-DAT-03 verificado): supresión en 5 días hábiles; de oficio tras 24 meses sin compras ni saldo (**propuesta de la IA**) |
| Etiquetas de preferencia del cliente | Mientras haya relación **y consentimiento** | **Se borran** (no se anonimizan) al revocar el consentimiento o al anonimizar al cliente. **Nunca salen del sistema** (ni exportaciones, ni asesor IA, ni respaldo sin cifrar) | D-006, D-022, RNF-12 |
| Consentimiento para mensajes | Alta y baja con fecha, en auditoría | Con el cliente | RF-CLI-10 |
| Sugerencias de etiqueta rechazadas | 30 días (lo que dura su efecto) | Se pueden purgar | RF-CLI-04 · **propuesta de la IA** |
| Tareas | Hechas: 1 año | Purgar las hechas | **Propuesta de la IA** (solo valor operativo) |
| Área de preparación de la migración (archivos crudos, filas de origen) | Hasta conciliar + 90 días | **Se borra**; quedan las correspondencias | v1 (crudos fuera del repo) · plazo: **propuesta de la IA** |
| Auditoría de operaciones | Igual que la operación que registra (10 años) | Archivar. Los cambios de etiquetas de cliente se registran **sin el valor** ("etiquetas del cliente modificadas", quién y cuándo); al anonimizar al cliente, su auditoría también se anonimiza | `08`, H-SEG-03 y H-SEG-04 (propuesta de la IA, aceptada por Mati) |
| Auditoría de accesos (inicios de sesión, 403, sesiones revocadas) | 1 año | Purgar | `08`, H-SEG-04 (propuesta de la IA, aceptada por Mati) |
| Usuarios | Siempre (son autores de operaciones) | Se **desactivan**, no se borran | v1 |
| Copias de respaldo | Según política de `08` | — | RNF-07 |

## Supuestos de este documento
- **S-DAT-01** · Unas **15 a 20 ventas por día**, según Agus (2026-11-05, estimación; varía según el día). Con el local abierto 6 días por semana, ≈ 4.500 a 6.000 ventas por año. Corrige la estimación de v1 ("decenas de miles"), que era unas diez veces mayor. Se puede medir con la exportación de Loguisoft al migrar. No cambia la decisión: cualquier base relacional lo maneja.
- **S-DAT-02** · ~~El plazo de 10 años del CCyC aplica a las operaciones que guarda el sistema.~~ **Verificado en `08`, 2.1** (2026-11-06): el texto del art. 328 confirma los 10 años; si el local está obligado a llevar contabilidad se consulta con el contador (S-SEG-01), y el diseño conserva 10 años igual.
- **S-DAT-03** · ~~Plazo de inactividad y alcance de la anonimización.~~ **Verificado en `08`, 2.2** (2026-11-06): la ley no fija plazo de inactividad; supresión en 5 días hábiles; las ventas se conservan y se anonimiza la persona. Plazo de anonimización de oficio (24 meses): propuesta de la IA en `08`.

## Fuentes (consultadas el 2026-11-05)
- MySQL 8.4, tipos de punto fijo: https://dev.mysql.com/doc/refman/8.4/en/fixed-point-types.html
- MySQL 8.4, InnoDB y el modelo ACID: https://dev.mysql.com/doc/refman/8.4/en/mysql-acid.html
- MongoDB, transacciones: https://www.mongodb.com/docs/manual/core/transactions/
- Código Civil y Comercial, art. 328 (fuente secundaria): https://www.conceptosjuridicos.com/ar/articulos/codigo-civil-y-comercial-articulo-328/
