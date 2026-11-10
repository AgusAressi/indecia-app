# 04 · Lógica y circuitos de decisión

> Estado: **completo** · Responsable: Agus (D-011) · Versión: **v1.5** (2026-11-10; v1.5: 10/11/2026, TP2, editado por la IA de Agus con el ok de Agus: M-13 deja de preguntar y anota que anular una venta con saldo y cobro parcial en un paso es lo decidido (D-55 (dudas)). v1.4: 10/11/2026, TP2, editado por la IA de Agus con el ok de Agus: M-12 con "Entregó", vuelto y descuento por medio según D-5, D-37 a D-39, D-41 y D-44; M-13 con la anulación en un paso (también con saldo, como hace el código; a confirmar por Agus) y la reversión de un solo cobro según D-42, D-47, D-50 y D-51; M-14 con conteo a ciegas, cierre en dos pasos y compensación sin turno según D-27 y F1.2; fuentes con `03` v1.19; todas "(dudas)" = `docs/changes/2026-11-tp2-fase-0/dudas.md`, no las D-0xx del TP1; v1.3: supuestos finales actualizados con lo resuelto en `05`, `06` y `08`; v1.2 del 2026-11-06; v1.2: correcciones del red-team RT-02, 06, 07, 12, 15, 26, 29; v1.1 del 2026-11-05, Día 4; tandas 1 a 3 escritas el 04/11, adelantadas según D-010; v1.1: M-06 bloquea la fecha de vencimiento pasada, RF-VTO-02 de `03` v1.12)
> Fuentes: `03-requisitos.md` v1.19 (escrito sobre la v1.9; al día con la v1.19 desde la v1.4 de este documento); antecedente del prototipo `docs/11-circuito-venta-cierre.md` (D-003, para la tanda 3). Bitácora `2026-11-04_agus.md` (sesión 2).
> Cada modelo indica los requisitos (RF/RN) y casos de uso (CU) que cubre, para la trazabilidad que exige la auditoría (consigna 08.C). Lo que depende de `05-datos` o `06-arquitectura` se marca como **supuesto** (D-010). Los ejemplos usan datos **ficticios**.

## Qué tiene que responder (consigna)
Diagramas de flujo, estados y secuencias (Mermaid), caminos alternativos, errores y estados límite. (Día 4)

## Plan de trabajo por tandas
1. ✅ Vencimientos: M-01 estado del lote · M-02 revisión diaria · M-03 FEFO · M-04 promoción sugerida
2. ✅ Compras: M-05 pedido a proveedor · M-06 CU-04 recibir · M-07 CU-05 armar pedido · M-08 punto de reposición · M-09 pedido programado · M-10 precio sugerido · M-11 secuencia recepción → precio → etiquetas
3. ✅ Venta y caja: M-12 CU-01 vender · M-13 estado de la venta · M-14 turno de caja · M-15 secuencia de cobro mixto
4. ✅ Clientes y prioridad 2: M-16 habituales, etiqueta sugerida y recompra · M-17 take away

---

## 1. Vencimientos

### M-01 · Estado del lote
**Cubre:** RF-VTO-01 a 14 · RN-VTO-01, 03, 06, 07 · CU-04, CU-06.

```mermaid
stateDiagram-v2
    [*] --> Desconocido: stock migrado sin fecha
    [*] --> Vigente: recepción con lote y fecha
    Desconocido --> Vigente: se carga la fecha (recorrida guiada)

    state "En heladera / ambiente" as NoCongelado {
        Vigente --> ProximoAVencer: faltan ≤ umbral días
        ProximoAVencer --> Vencido: pasó la fecha del envase
        Vigente --> ParaFreezar: fresco y se cumplieron los días de heladera
        ProximoAVencer --> ParaFreezar: fresco y se cumplieron los días de heladera
    }

    ParaFreezar --> Congelado: se marca "freezado" (todo el lote)
    ParaFreezar --> Vencido: no se freezó y pasó la fecha

    state "En freezer" as Freezer {
        Congelado --> EnTolerancia: pasó la fecha del envase
        EnTolerancia --> FinToleranciaCerca: faltan ≤ umbral días para los 3 meses
        FinToleranciaCerca --> ParaBaja: pasaron 3 meses desde la fecha del envase
    }

    Vencido --> DadoDeBaja: baja por merma
    ParaBaja --> DadoDeBaja: baja por merma
    NoCongelado --> Agotado: se vendió todo (FEFO)
    Freezer --> Agotado: se vendió todo (FEFO)
    Desconocido --> Agotado: se vendió todo (FEFO)
    Agotado --> [*]
    DadoDeBaja --> [*]
```

**Decisiones y estados límite**
- **Desconocido nunca pasa a vencido** ni dispara alertas (RN-VTO-01). Sale de ese estado cuando se carga la fecha o cuando se agota.
- **Vender no cambia el estado**, ni siquiera un lote vencido o en tolerancia: solo genera una advertencia en el renglón (RN-VTO-03). El lote sale del diagrama al quedar **agotado** o **dado de baja**.
- **Para freezar** es un paso intermedio: el sistema avisa y una persona confirma. Si nadie lo freeza y pasa la fecha, el lote **vence como cualquier otro**.
- **Fin de tolerancia cerca:** se avisa con el mismo umbral de la categoría, para poder venderlo antes de la baja (decisión de Agus, I-22).
- **Supuesto (a validar en `05-datos`):** los estados que dependen de la fecha (vigente, próximo, vencido, en tolerancia, fin de tolerancia cerca, para baja) **se calculan** con las fechas en el momento; los que dependen de una acción (congelado, dado de baja, agotado) se guardan. Así, si un día la revisión no corre, ningún lote queda con un estado viejo.
- **Supuesto (a verificar en `08`):** si se puede vender en tolerancia de freezer es una cuestión de normativa alimentaria (RF-VTO-14).

### M-02 · Revisión diaria automática
**Cubre:** RF-VTO-06, 07, 13, 14 · RF-VEN-10 · RF-COM-17 · RF-TAR-01 · CU-06.

```mermaid
flowchart TD
    A([Revisión diaria, 6:00]) --> B[Para cada lote con stock > 0]
    B --> C{¿Tiene fecha?}
    C -- No --> B
    C -- Sí --> D{¿Congelado?}
    D -- No --> E{¿Fresco y se cumplieron<br/>los días de heladera?}
    E -- Sí --> F[Agregar a la tarea<br/>'freezar N lotes']
    E -- No --> G{¿Faltan ≤ umbral días<br/>para la fecha del envase?}
    F --> G
    G -- Sí, y todavía no se avisó --> H[Agregar a la tarea 'revisar N lotes por vencer'<br/>+ crear promoción sugerida]
    G -- No --> B
    H --> B
    D -- Sí --> I{¿Pasaron 3 meses<br/>desde la fecha del envase?}
    I -- Sí --> J[Agregar a la tarea<br/>'dar de baja N lotes']
    I -- No --> N{¿Faltan ≤ umbral días<br/>para los 3 meses?}
    N -- Sí, y todavía no se avisó --> O[Agregar a la tarea<br/>'vender antes de la baja: N lotes']
    N -- No --> B
    J --> B
    O --> B
    B -- terminó --> K[Otros chequeos desde la última<br/>revisión completa: cierres de pedidos<br/>programados vencidos · tarea del<br/>contador si falta la de este mes]
    K --> L[(Crear las tareas agrupadas:<br/>una por tipo y por día)]
    L --> M([Fin])
```

**Decisiones y estados límite**
- Se crea **una tarea por tipo y por día**, aunque haya muchos lotes (RF-VTO-06).
- **Si corre dos veces el mismo día**, no duplica tareas ni promociones: se identifican por tipo y fecha.
- **Si un día no corre** (PC apagada, domingo, caída), la revisión siguiente **no pierde nada**: no compara con "hoy", sino que procesa todo lo pendiente **desde la última revisión completa** (`EJECUCION_PROGRAMADA` de `05`). Un aviso o una promoción se crean **una sola vez por lote** ("todavía no se avisó", con la clave de deduplicación de la tarea), y los pedidos programados o la tarea del contador cuyo día ya pasó se crean igual (red-team RT-06).
- La promoción sugerida se crea **una sola vez**, cuando el lote entra en "próximo" o en la primera revisión posterior; no todos los días.
- **Hora: 6:00**, antes de abrir (decisión de Agus). **Supuesto (depende de `06`):** cómo y dónde corre lo define la arquitectura.

### M-03 · FEFO al vender (pseudológica)
**Cubre:** RF-VTO-08, 09 · RF-VEN-05 · RN-VTO-03 · RN-TKA-01 · CU-01.

```
FEFO(producto, cantidad_vendida):
  lotes ← lotes del producto con disponible > 0
          (disponible = cantidad − reservado para take away, RN-TKA-01)
  ordenar lotes:
      1. primero los lotes SIN fecha (desconocidos)            ← decisión de Agus (I-22)
      2. después por fecha del envase, ascendente
      3. a igual fecha, por fecha de recepción, ascendente
  restante ← cantidad_vendida
  para cada lote mientras restante > 0:
      tomar ← mínimo(lote.disponible, restante)
      registrar movimiento (lote, −tomar)
      si el lote está vencido, próximo a vencer, en tolerancia o con fin de tolerancia cerca:
          agregar advertencia al renglón de la venta (no bloquea)
      restante ← restante − tomar
  si restante > 0:
      registrar faltante SIN LOTE por 'restante'              ← no se inventa un lote (I-22)
      agregar advertencia "stock insuficiente" (RF-VEN-05)
      el faltante queda pendiente de conciliar en un control de stock
```

**Decisiones y estados límite**
- **Los lotes sin fecha se venden primero:** son stock anterior a la migración y probablemente el más viejo; además, así se van limpiando solos.
- Los congelados entran en el mismo orden, según la fecha del envase.
- **Riesgo aceptado (red-team RT-07, decisión de Agus):** el FEFO incluye lotes vencidos o para baja, con advertencia (RN-VTO-03). Si la vendedora entrega una unidad fresca, el stock por lote se desvía hasta el próximo **conteo** (RF-VTO-15). Supuesto: en el mostrador se saca primero lo más viejo.
- **Ejemplo (ficticio, CA-VTO-08):** lote A (5 u., vence 10/11) y lote B (8 u., vence 30/11); se venden 7 → 5 del A y 2 del B. Si además hubiera un lote sin fecha de 3 u., se venderían 3 de ese, 4 del A y ninguna del B.

### M-04 · Promoción sugerida
**Cubre:** RF-VTO-07 · RF-PRE-03 · RN-VTO-05, 08 · CU-06.

```mermaid
stateDiagram-v2
    [*] --> Sugerida: lote entra en "próximo a vencer" (% por defecto de la categoría)
    Sugerida --> Aprobada: Administrador/Superadmin aprueba (puede editar el %)
    Sugerida --> Rechazada: Administrador/Superadmin rechaza
    Sugerida --> Caducada: el lote se agotó o venció antes de decidir
    Aprobada --> Vigente: desde la aprobación
    Vigente --> Finalizada: se agotó el lote o llegó su vencimiento
    Rechazada --> [*]
    Caducada --> [*]
    Finalizada --> [*]
```

**Decisiones y estados límite**
- La promoción nace con el **% por defecto de su categoría**; la administración lo puede editar antes de aprobar (RN-VTO-08).
- Si el precio con descuento queda **por debajo del costo**, el sistema **avisa** pero no impide aprobar: rematar bajo costo antes de tirar puede tener sentido, pero tiene que ser una decisión consciente.
- La vendedora **ve** las promociones sugeridas, pero no puede aprobarlas (CA-VTO-07).

---

## 2. Compras

### M-05 · Estado del pedido a proveedor
**Cubre:** RF-COM-06, 07 · RF-COM-16 a 18 · CU-04, CU-05.

```mermaid
stateDiagram-v2
    [*] --> Borrador: desde la sugerencia o un pedido programado
    Borrador --> Enviado: se marca "enviado" (cargado en la web o mandado por WhatsApp)
    Borrador --> Cancelado: se descarta
    Enviado --> RecibidoParcial: recepción vinculada con menos de lo pedido
    Enviado --> RecibidoTotal: recepción vinculada que cubre todo
    RecibidoParcial --> RecibidoTotal: llega el resto
    RecibidoParcial --> CerradoConFaltante: la administración lo cierra
    Enviado --> Cancelado: la administración lo cancela (no llegó)
    RecibidoTotal --> [*]
    CerradoConFaltante --> [*]
    Cancelado --> [*]
```

**Decisiones y estados límite**
- **Cerrado con faltante:** si un proveedor entrega solo una parte y el resto no llega, la administración cierra el pedido y **los productos que faltaron vuelven a la próxima sugerencia** (decisión de Agus, I-23).
- **Cancelado** desde *enviado* solo lo hace la administración, cuando el pedido no llegó.
- La vinculación con la recepción es opcional: la mayoría de las recepciones **no** vienen de un pedido (M-06).

### M-06 · CU-04 Recibir mercadería
**Cubre:** RF-COM-07, 08 · RF-VTO-02 · RF-PRE-05 · RF-NOV-02 · RN-COM-03, 04 · RN-VEN-02, 03 · CU-04.

```mermaid
flowchart TD
    A([Recibir mercadería]) --> B{¿Se vincula a un pedido?}
    B -- Sí --> C[Precargar productos y cantidades del pedido]
    B -- "No (lo más común)" --> X{¿Hay un pedido enviado<br/>a ese proveedor?}
    X -- Sí --> Y[Sugerir vincularla<br/>no obliga]
    Y -- Acepta --> C
    Y -- No --> D[Buscar productos por nombre o código]
    X -- No --> D
    C --> E[Por cada renglón: cantidad recibida]
    D --> E
    E --> F{¿El producto es 'no vence'?}
    F -- No --> G{¿Tiene fecha?}
    G -- No --> H[Error en el renglón:<br/>falta la fecha. No se puede confirmar]
    H --> E
    G -- Sí --> G2{¿La fecha es<br/>anterior a hoy?}
    G2 -- Sí --> H2[Error en el renglón:<br/>la fecha ya pasó. No se puede confirmar]
    H2 --> E
    G2 -- No --> G3[Sin código de lote:<br/>se genera un lote interno]
    G3 --> I
    F -- Sí --> I{¿Quién registra?}
    I -- Administración --> J[Carga el costo]
    I -- Vendedora --> K[Costo pendiente<br/>para la administración]
    J --> L{¿Hay productos o cantidades<br/>fuera del pedido?}
    K --> L
    L -- Sí --> M[Aviso: se acepta igual]
    L -- No --> N
    M --> N[Confirmar recepción]
    N --> O{¿Se confirmó bien?}
    O -- No --> P[Nada queda a medias;<br/>reintento sin duplicar]
    P --> N
    O -- Sí --> Q[Ingresa el stock por lote]
    Q --> R[Si hay pedido: actualizar su estado M-05]
    R --> S{¿Se cargó un costo distinto?}
    S -- Sí --> T[Recalcular precio sugerido M-10]
    S -- No --> U
    T --> U{¿Producto recibido<br/>por primera vez?}
    U -- Sí --> V[Novedad por 30 días + tarea<br/>prioridad 2, RF-NOV-02]
    U -- No --> W([Fin])
    V --> W
```

**Decisiones y estados límite**
- **La recepción sin pedido se permite** y probablemente sea **la más común** (Agus, I-23). Si hay un **pedido enviado al mismo proveedor**, el sistema **sugiere vincularla** sin obligar (propuesta IA, aceptada por Agus): sin eso, los pedidos quedarían abiertos y el "en camino" de M-08 contaría mercadería que ya llegó. Si se vincula a un pedido y llegan productos o cantidades que no estaban, se aceptan con aviso.
- **Fecha obligatoria** salvo productos *no vence* (RF-VTO-02): el renglón no se puede confirmar sin fecha.
- **Código de lote opcional** (red-team RT-26): si el envase no lo trae (frescos de pequeños productores, granel), el sistema genera un **lote interno** con la fecha de recepción; el lote se identifica igual para FEFO y bajas.
- **Fecha pasada:** si la fecha de vencimiento es anterior a hoy, el renglón **no se puede confirmar** (se bloquea, no se advierte), por posible error de carga o mercadería vencida (Agus, 2026-11-05; RF-VTO-02, CA-VTO-02c). Una fecha igual a hoy se acepta.
- **Costo pendiente:** si registra la vendedora, el lote ingresa al stock y **se puede vender con el precio actual**; el precio sugerido se recalcula recién cuando la administración carga el costo (Agus, I-23).
- Confirmar es una sola operación: si falla, no queda nada a medias, y un reintento no duplica stock (RN-VEN-02/03).

### M-07 · CU-05 Armar un pedido desde la sugerencia
**Cubre:** RF-COM-03 a 06, 14 · CU-05.

```mermaid
flowchart TD
    A([Armar pedido]) --> B[Calcular faltantes M-08]
    B --> C[Asignar cada producto<br/>a su proveedor preferido]
    C --> D[Agrupar por proveedor]
    D --> E{¿El total llega al<br/>mínimo del proveedor?}
    E -- Sí --> F[Borrador con todos los ítems]
    E -- No --> G{¿Hay ítems urgentes<br/>stock en cero?}
    G -- Sí --> H[Borrador solo con los urgentes;<br/>el resto queda 'en espera']
    G -- No --> I[Todo queda 'en espera'<br/>para el próximo pedido]
    F --> J[Revisar y editar cantidades]
    H --> J
    J --> K{¿Canal del proveedor?}
    K -- Web --> L[Lista para tildar con<br/>código del proveedor + link]
    K -- WhatsApp --> M[Copiar como texto]
    L --> N[Marcar 'enviado' M-05]
    M --> N
    N --> O([Fin])
    I --> O
```

**Decisiones y estados límite**
- Cada producto va al **proveedor preferido** (RF-COM-01). En prioridad 2 se sugiere una alternativa del proveedor principal para los ítems en espera (RF-COM-14).
- Si un proveedor no llega al mínimo, **solo los urgentes** (stock en cero) arman pedido; el resto queda *en espera* y vuelve a aparecer en la próxima sugerencia.

### M-08 · Punto de reposición (pseudológica)
**Cubre:** RF-COM-02, 03 · RN-COM-01, 02.

```
PUNTO_DE_REPOSICION(producto):            parámetros: período = 28 días, cobertura = 14 días (configurables)
  dias_con_stock ← días del período en que el producto tuvo stock disponible > 0 al abrir
  si dias_con_stock < 7:                                     ← (IA, aceptado) pocos datos
      punto_calc ← sin cálculo
  si no:
      venta_diaria ← unidades vendidas en esos días / dias_con_stock     ← solo días con stock (I-23)
      punto_calc ← venta_diaria × cobertura
  punto ← mayor(punto_calc, mínimo_manual)                   (RN-COM-01; si falta uno, vale el otro)
  si no hay punto_calc ni mínimo_manual: no se sugiere       (RN-COM-02)

FALTANTE(producto):
  stock_util ← disponible − lotes vencidos − lotes para baja
  en_camino ← unidades en pedidos 'enviado' o 'recibido parcial' todavía no recibidas   ← (IA, aceptado)
  faltante ← punto − (stock_util + en_camino)
  si faltante > 0: sugerir 'faltante'; urgente si disponible ≤ 0
```

**Decisiones y estados límite**
- **Solo días con stock:** si un producto estuvo en cero, esos días no cuentan, porque si no el promedio queda bajo y la sugerencia pide menos de lo necesario (decisión de Agus, I-23).
- **Propuesta IA, aceptada por Agus:** con menos de 7 días con stock en el período no se calcula (vale solo el mínimo manual), para no sugerir con datos insuficientes.
- **Propuesta IA, aceptada por Agus:** se descuenta lo que ya está **en camino** en pedidos enviados; si no, el sistema volvería a sugerir lo que ya se pidió.
- **Ejemplo (ficticio, CA-COM-02):** 80 u. vendidas en 28 días con stock → 2,86 u./día × 14 = 40 u.

### M-09 · Pedido programado (pseudológica)
**Cubre:** RF-COM-16 a 18 · RN-COM-06 · M-02.

```
EN LA REVISIÓN DIARIA (M-02), para cada pedido programado:
  próxima_llegada ← siguiente ocurrencia según frecuencia (semanal / cada 15 días desde la fecha inicial)
                    salvo que esa ocurrencia esté saltada o movida a mano (feriados)
  si hoy ≥ próxima_llegada − días_de_cierre_del_proveedor
     y todavía no se creó el borrador de esa ocurrencia:        ← no se pierde si la revisión no corrió ese día (RT-06)
      para cada producto base:
          stock_vigente ← disponible − lotes vencidos − para baja − para freezar   ← no llegan al próximo ciclo
          si no hay historial desde la última llegada:
              cantidad ← cantidad_base
          si no:
              vendido_ciclo ← unidades vendidas desde la última llegada programada
              cantidad ← mayor(0, vendido_ciclo − stock_vigente)
      crear BORRADOR (M-05) + tarea "hacer pedido a [proveedor]"
```

**Decisiones y estados límite**
- **Para frescos, el pedido baja si se vendió menos:** se repone lo que salió en el último ciclo, menos lo que queda vigente (aceptado por Agus, I-23).
- **Ejemplos (ficticios):** se vendieron 10 yogures y quedan 2 vigentes → se piden **8**. Se vendieron 3 y quedan 4 → se piden **0**.
- El cierre depende del proveedor (RF-COM-17). El borrador se puede editar antes de enviar.

### M-10 · Precio sugerido (pseudológica)
**Cubre:** RF-PRE-05, 07, 09 · RN-PRE-02 a 06 · D-013.

```
PRECIO_SUGERIDO(producto):
  costos ← último costo de cada proveedor activo del producto
  recientes ← costos con fecha ≥ hoy − 90 días
  si recientes no está vacío:  costo_base ← mayor(recientes)                    (RN-PRE-05)
  si no, si costos no está vacío: costo_base ← el más reciente + aviso "sin costos de los últimos 90 días"
  si no: sin precio sugerido + aviso "producto sin costo"
  si la fecha de costo_base tiene más de 30 días: aviso "costo desactualizado"  (RN-PRE-06, Agus I-23)

  margen ← regla(producto) ?? regla(marca) ?? regla(categoría) ?? margen_general   (RN-PRE-04)
  base_con_colchon ← costo_base × (1 + colchón)                  colchón único, hoy 30 % (RN-PRE-03)

  si el producto tiene PRECIO MANUAL:                            (RF-PRE-09)
      margen_real ← precio_manual / base_con_colchon − 1
      si margen_real < margen_mínimo: aviso "margen bajo"
      no se sugiere otro precio
  si no:
      sugerido ← base_con_colchon × (1 + margen)                  sin redondeo automático
      queda PENDIENTE de confirmación de la administración, que puede editarlo
  al confirmar: nuevo precio vigente (las ventas anteriores no cambian, RN-PRE-02)
                + el producto pasa a "etiquetas a reimprimir" (RF-PRE-07)
```

**Ejemplos (ficticios, CA-PRE-05a/b/c, CA-PRE-09):** costo $1.000, colchón 30 %, margen 40 % → **$1.820**. Costo $1.200 → **$2.184**. Costos de $1.000 y $1.100 recientes → usa $1.100. Granola premium a precio manual $1.500 sobre costo $1.000 → margen real 15,4 %.

### M-11 · Secuencia: recepción → precio → etiquetas
**Cubre:** CU-04 · RF-COM-08 · RF-PRE-05, 07 · RN-VEN-02.
**Supuesto (depende de `06`):** los participantes son genéricos (interfaz, servidor, base); los componentes reales se definen en la arquitectura.

```mermaid
sequenceDiagram
    actor V as Vendedora
    actor D as Dueña (Administración)
    participant I as Interfaz
    participant S as Servidor
    participant B as Base de datos
    V->>I: Registra recepción (sin costo)
    I->>S: Enviar recepción (con clave de reintento)
    S->>B: Transacción: lotes + movimientos de stock + vínculo al pedido
    B-->>S: OK
    S-->>I: Recepción confirmada · costo pendiente
    Note over V,B: Más tarde
    D->>I: Carga el costo
    I->>S: Guardar costo
    S->>B: Guarda el costo y lee costos, reglas de margen y colchón
    S->>S: Calcula precio sugerido (M-10)
    S-->>I: Precio sugerido + avisos (bajo margen, costo desactualizado)
    D->>I: Confirma o edita el precio
    I->>S: Confirmar precio
    S->>B: Nuevo precio vigente + agregar a "etiquetas a reimprimir"
    S-->>I: OK
    alt Reintento por corte de red
        I->>S: Misma solicitud, misma clave
        S-->>I: Mismo resultado, sin duplicar
    end
```

**Decisiones y estados límite**
- La recepción y la carga del costo son **dos momentos distintos**: la vendedora puede recibir sin ver costos (RN-COM-04) y la dueña completa después.
- Cada envío lleva una **clave de reintento**: si se corta la red y la interfaz reenvía, el servidor devuelve el mismo resultado sin duplicar (RN-VEN-02).

---

## 3. Venta y caja

> Antecedente: `docs/11-circuito-venta-cierre.md` del prototipo (D-003). Se **ratifica** el circuito general (transacción única, instantánea de precios, cobros con aplicaciones, cierre contando solo efectivo, claves de reintento) y se **pulen** el redondeo, la elección de lote y los pendientes que el prototipo dejó abiertos (ver la tabla de cambios en `03-requisitos`).

### M-12 · CU-01 Vender en el mostrador
**Cubre:** RF-VEN-01 a 07 · RF-VTO-08, 09 · RF-CLI-05, 06, 09, 11 · RF-COB-01, 03 · RF-CAJ-04 · RN-PRE-01, 07 · RN-VEN-01 a 04 · CU-01.

```mermaid
flowchart TD
    A([Vender]) --> B{¿Hay turno abierto<br/>en la caja?}
    B -- No --> B1[Abrir turno M-14:<br/>contar el fondo]
    B1 --> C
    B -- Sí --> C[Buscar o escanear producto<br/>lector USB o cámara del celular]
    C --> D[Cantidad: unidades enteras<br/>o kg con 3 decimales]
    D --> E{¿Stock suficiente?}
    E -- No --> E1[Advertencia 'stock insuficiente'<br/>no bloquea]
    E1 --> F
    E -- Sí --> F{¿El lote FEFO está vencido,<br/>por vencer o en tolerancia?}
    F -- Sí --> F1[Advertencia en el renglón]
    F1 --> G
    F -- No --> G{¿Otro producto?}
    G -- Sí --> C
    G -- No --> H{¿Cliente identificado?}
    H -- No --> I[Consumidor final]
    H -- Sí --> H1[Buscar por nombre o DNI ·<br/>botón 'preferencias del cliente']
    H1 --> J
    I --> J[Servidor: mayor descuento elegible<br/>por renglón, sin acumular]
    J --> K[Elegir medios de pago]
    K --> L{¿Toda la venta con un medio<br/>que tiene descuento propio?}
    L -- Sí --> L1[El descuento por medio<br/>entra como elegible]
    L1 --> M
    L -- No --> M[Total redondeado hacia abajo]
    M --> N{¿Queda saldo a<br/>cuenta corriente?}
    N -- Sí --> N1{¿Cuenta corriente habilitada<br/>y no suspendida?}
    N1 -- No --> N2[No se puede dejar deuda:<br/>elegir otro medio]
    N2 --> K
    N1 -- Sí --> N3{¿Supera el límite?}
    N3 -- Sí --> N4[Advertencia, no bloquea]
    N4 --> O
    N3 -- No --> O
    N -- No --> O{¿Paga en efectivo?}
    O -- Sí --> O1[Cargar 'Entregó': tiene que cubrir<br/>lo que falta · calcular vuelto]
    O1 --> P
    O -- No --> P[Confirmar]
    P --> Q{¿Cambió algún precio<br/>desde la vista previa?}
    Q -- Sí --> Q1[Mostrar total nuevo<br/>y pedir revisión]
    Q1 --> K
    Q -- No --> R[Transacción única: venta + stock FEFO<br/>+ cobros + cuenta corriente]
    R --> S{¿Se confirmó bien?}
    S -- No --> S1[Nada queda a medias;<br/>reintento con la misma clave]
    S1 --> P
    S -- Sí --> T[Comprobante no fiscal]
    T --> U([Fin])
```

**Decisiones y estados límite**
- **Descuento por medio de pago:** entra en la comparación de descuentos **solo si toda la venta se paga con ese medio**; en un pago mixto no aplica (Agus, I-24). Así el total no cambia mientras se cobra. Efectivo y transferencia son **un mismo medio** (D-5 (dudas)); la regla es la del día de la **fecha del comprobante** (D-41 (dudas)), con su % y su monto mínimo (RN-PRE-07). Si queda saldo a cuenta corriente, no se aplica (D-44 (dudas)).
- **Precio cambiado entre la vista previa y la confirmación:** se muestra el total nuevo y se pide revisión, en vez de cobrar otro importe en silencio (prototipo, ratificado por Agus).
- **Cuenta corriente suspendida:** el cliente puede comprar al contado y pagar lo que debe, pero no sumar deuda (RF-CLI-11). Sin suspensión, el límite **advierte sin bloquear** (RF-CLI-09).
- **Vuelto:** se registra el efectivo entregado y se calcula el vuelto; a la caja entra solo lo que cubre la venta (RF-COB-03). Sin esto, el efectivo esperado del turno quedaría mal. Implementado en F1.3:
  - con un único efectivo, alcanza con cargar **"Entregó"**: se aplica lo que falta, y lo entregado tiene que cubrirlo. Si no alcanza, no se confirma y se muestra cuánto falta; un efectivo corto **nunca** genera deuda (D-37 (dudas));
  - para dejar saldo a un cliente con cuenta corriente, el botón **"Dejar a cuenta corriente"** pide lo que se aplica (0 = todo a cuenta) (D-44 (dudas));
  - si el vuelto supera N veces lo aplicado (N configurable, 5 por defecto), la revisión pregunta "Entregó $X, vuelto $Y, ¿es correcto?" sin bloquear (D-38 (dudas));
  - si no se carga "Entregó", queda vacío (no igual al importe) y no se muestra vuelto: así se distingue "pagó justo" de "no se registró" (D-39 (dudas)).
- **Ejemplo (ficticio, tomado del prototipo y ajustado):** subtotal neto $5.188,81 → con redondeo hacia abajo se cobran **$5.188** (el prototipo cobraba $5.189).

### M-13 · Estado de la venta
**Cubre:** RF-VEN-09 · RF-COB-01, 02 · RF-CLI-08 · CU-01, CU-02.

```mermaid
stateDiagram-v2
    [*] --> Pagada: al confirmar, los cobros cubren el total
    [*] --> ConSaldo: al confirmar, queda saldo a cuenta corriente
    ConSaldo --> ConSaldo: cobro parcial
    ConSaldo --> Pagada: un cobro cubre el saldo
    Pagada --> ConSaldo: se revierte un cobro (auditado · cliente con cuenta corriente al revertir · sin descuento por medio)
    ConSaldo --> Anulada: la administración revierte sus cobros vigentes y anula en una sola operación (F1.5)
    Pagada --> Anulada: la administración revierte los cobros y anula en una sola operación
    Pagada --> [*]
    Anulada --> [*]
```

**Decisiones y estados límite**
- **Anular:** la administración revierte los cobros vigentes de la venta y la anula en **una sola operación** (una transacción; F1.5). Para una venta **pagada** (el caso común, también a consumidor final), la venta nunca queda "con saldo" en el medio, porque una venta a consumidor final no puede tener saldo (RN-CLI-03; red-team RT-12). La reversión de un cobro **sin anular** (Pagada → ConSaldo) solo existe para ventas a un cliente con cuenta corriente (prototipo VTA-07, ratificado). Anular devuelve el stock con movimientos compensatorios; las devoluciones comerciales completas siguen fuera de alcance.
- **Revertir solo un cobro** (implementado en F1.5), en este orden:
  - el cobro tiene que ser de un cliente con cuenta corriente **habilitada al revertir**, no al vender, porque el saldo se crea en ese momento (D-50 (dudas)). Si es de un consumidor final o de un cliente sin cuenta corriente, se rechaza y se corrige **anulando la venta** (D-47 (dudas));
  - si el cobro pagó alguna venta con **descuento por medio de pago**, también se rechaza: la venta quedaría a cuenta corriente con el precio de efectivo. Se corrige anulando la venta (D-51 (dudas)).
- **Anular una venta pagada** (un paso, F1.5): si alguno de sus cobros **también pagó otras ventas o saldos iniciales**, no se anula desde la venta. Se avisa, se revierte ese cobro desde Cobros y después se anula la venta (D-42 (dudas)). Tampoco se revierte un cobro que ya tiene acreditaciones de Payway.
- **Venta con saldo y cobro parcial:** también se anula en un paso: se revierten sus cobros vigentes y se anula (F1.5). Lo confirmó Agus (D-55 (dudas), amplía D-6); siguen valiendo D-42 (cobro que pagó otras ventas o saldos iniciales) y el cobro ya acreditado por Payway.
- La anulación no se bloquea por un mes ya pasado al contador: sus movimientos van con la fecha de hoy y cuentan en el mes actual (D-48 (dudas)).
- Un cobro se puede aplicar a varias ventas del mismo cliente y no puede superar el saldo (RF-COB-02; COB-03 del prototipo). Sin anticipos ni saldos a favor en la primera versión.

### M-14 · Turno de caja
**Cubre:** RF-CAJ-01 a 05 · RN-CAJ-01 · CU-03.

```mermaid
stateDiagram-v2
    [*] --> Abierto: quien abre cuenta el fondo a ciegas (esperado = fondo que dejó el turno anterior)
    Abierto --> EnCierre: el responsable empieza el cierre y cuenta solo el efectivo
    EnCierre --> Abierto: cancela el cierre (quien lo empezó o la administración)
    EnCierre --> Confirmado: diferencia con motivo · fondo que queda · traslado a caja mayor (solo administración)
    Confirmado --> [*]
    note right of Abierto
        Un solo turno abierto por caja.
        Cualquier usuario vende y cobra en este turno;
        queda registrado quién cobró.
        Si la apertura no coincide con el fondo
        esperado, la diferencia se registra con motivo.
    end note
    note right of Confirmado
        La vendedora ya no puede editarlo.
        Correcciones: solo administración,
        auditadas y compensatorias en el turno actual
        o, sin turno abierto, en la caja sin turno.
    end note
```

**Decisiones y estados límite**
- **Un solo turno abierto por caja:** si la dueña vende desde el celular mientras la vendedora tiene el turno abierto, el efectivo entra en ese turno y queda registrado **quién cobró** (Agus, I-24). Resuelve el uso simultáneo con una sola caja física.
- **Turno en cierre** (red-team RT-29): mientras alguien cuenta el efectivo (*EnCierre*), **se rechazan los cobros en efectivo** en esa caja, con el aviso "la caja está cerrando"; los otros medios se aceptan. Si se cancela el cierre, el turno vuelve a *Abierto*. Así el efectivo esperado no cambia mientras se cuenta.
- **Fondo entre turnos:** el turno siguiente abre con el fondo que dejó el anterior como efectivo esperado; quien abre lo cuenta y confirma, y una diferencia se registra con motivo. Así cada una responde por lo que recibió (cierra un pendiente del prototipo).
- **Conteo a ciegas al abrir** (D-27 (dudas)): quien abre carga lo contado y recién después ve el esperado y la diferencia. Puede recontar, y cada conteo queda auditado con autor y hora. Abre con su último conteo; si el esperado cambió mientras contaba (por ejemplo, una devolución de la administración), vuelve a contar. La diferencia **no bloquea** la apertura, tampoco a la vendedora.
- **Diferencia de apertura:** se registra como un ajuste de caja con su movimiento **sin turno**, porque el fondo contado ya la incluye: así el esperado del turno no la cuenta dos veces (F1.2).
- **Quién confirma o cancela el cierre:** quien lo empezó o la administración. Queda registrado quién empezó el cierre y quién lo confirmó (F1.2; `08` 4.2).
- **Sin turno abierto** (decisión de Agus, F1.2): la administración puede devolver cobros en efectivo, corregir turnos confirmados y pagar a proveedores desde la caja menor. El movimiento queda en la **caja sin turno**, con autor y auditoría, y la apertura siguiente lo encuentra en el esperado. El ajuste de una corrección referencia el **turno corregido** (el dato lo exige), y su movimiento queda sin turno.
- **Traslado a caja mayor:** solo la administración. Si cierra la vendedora, el efectivo queda como fondo y el traslado lo hace después la administración.
- **Ejemplo (ficticio, del prototipo):** fondo $10.000 + efectivo cobrado $2.000 = esperado $12.000; se cuentan $12.000; quedan $4.000 de fondo y se trasladan $8.000 a caja mayor.

### M-15 · Secuencia: venta con cobro mixto
**Cubre:** CU-01 · RF-COB-01, 03 · RF-CAJ-04 · RN-VEN-02, 03, 04 · RNF-03.
**Supuesto (depende de `06`):** participantes genéricos.

```mermaid
sequenceDiagram
    actor V as Vendedora
    participant I as Interfaz
    participant S as Servidor
    participant B as Base de datos
    V->>I: Confirma: $2.000 efectivo (entrega $5.000) + $3.188 débito
    I->>S: Confirmar venta (clave de reintento)
    S->>B: Lee precios vigentes, reglas, turno abierto y cuenta corriente
    alt Cambió algún precio desde la vista previa
        S-->>I: Total nuevo, pedir revisión
        V->>I: Revisa y confirma de nuevo
        I->>S: Confirmar venta (nueva clave)
    end
    S->>B: Transacción: venta y renglones (instantánea de precios) · stock por FEFO · cobros
    Note right of B: Efectivo $2.000 → caja menor del turno abierto (cobró: Vendedora)<br/>Débito $3.188 → pendiente Payway
    B-->>S: OK
    S-->>I: Venta confirmada · vuelto $3.000 · comprobante
    alt Se corta la red y la interfaz reintenta
        I->>S: Misma solicitud, misma clave
        S-->>I: Mismo resultado, sin duplicar
    else Falla una parte de la transacción
        B-->>S: Error
        S-->>I: No se confirmó nada, reintentar
    end
```

**Decisiones y estados límite**
- Todo lo que confirma una venta (renglones, stock, cobros, cuenta corriente) es **una sola transacción** (RN-VEN-03). El débito queda como **pendiente de Payway**, no como dinero acreditado (RF-PAY-01).
- La clave de reintento evita duplicar ante un doble toque o un corte de red (RN-VEN-02). Si cambió el precio, la nueva confirmación lleva **otra** clave, porque es otra solicitud.

---

## 4. Clientes y take away

### M-16 · Habituales, etiqueta sugerida y recompra (pseudológica)
**Cubre:** RF-CLI-03, 04, 06 · RF-REC-01 · RF-NOV-03 · RN-CLI-01, 05 · CU-07.

```
HABITUALES(cliente):                                        valores configurables (RN-CLI-05)
  ventana ← últimos 3 meses
  para cada producto comprado en la ventana:
      veces ← cantidad de compras distintas que lo incluyen
  habituales ← productos con veces ≥ 2, ordenados por veces y, en empate, por la compra más reciente
  mostrar los primeros 5 en el tooltip (RF-CLI-06), solo si el cliente consiente etiquetas   ← RN-CLI-06 (RT-15)
  indicador del botón: algún habitual con disponible ≤ 0 o por debajo del punto de reposición (M-08)

ETIQUETA_SUGERIDA(cliente):
  si el cliente NO consiente etiquetas: no sugerir                             ← D-022 (RT-02)
  si el cliente tiene menos de 5 compras en la ventana: no sugerir            ← pocos datos
  para cada etiqueta E que el cliente NO tiene:
      si E es sensible: saltear                                               ← D-022: nunca se sugieren (RT-02)
      si E fue rechazada para este cliente en los últimos 30 días: saltear    ← decisión de Agus (I-25)
      proporción ← renglones con productos E / total de renglones del cliente
      si proporción ≥ 80 %: sugerir E
  la etiqueta solo se guarda si un usuario la confirma (RN-CLI-01)

NOVEDADES_APTAS(cliente):                                   (prioridad 2, RF-NOV-03)
  productos marcados como novedad (30 días) que tienen TODAS las etiquetas del cliente (RN-CLI-02)

RECOMPRA (revisión diaria M-02, prioridad 2, RF-REC-01):
  para cada cliente con consentimiento (RF-CLI-10) y cada habitual con ≥ 3 compras:
      intervalo ← promedio de días entre compras de ese producto
      si hoy − última compra > 1,5 × intervalo:
          agregar el cliente a "clientes que no vinieron cuando se esperaba" (una vez por ciclo)
```

**Decisiones y estados límite**
- **Valores** (aceptados por Agus, I-25, y configurables): ventana de 3 meses; habitual con al menos 2 compras; 5 habituales en el tooltip; 5 compras como mínimo para sugerir etiqueta; proporción del 80 %.
- **Etiqueta rechazada:** no se vuelve a sugerir por **30 días** (Agus, I-25), para que no aparezca cada vez que se abren las preferencias.
- **Recompra:** se necesitan al menos 3 compras para tener un intervalo; con menos, el producto no entra en el cálculo. Clientes sin consentimiento no aparecen en la lista, porque el paso siguiente es escribirles.
- **Consentimiento (D-022, red-team RT-02 y RT-15):** sin consentimiento de etiquetas no se sugiere nada y el tooltip no muestra etiquetas ni habituales; las etiquetas **sensibles** (sin TACC, sin lactosa, sin azúcar, kosher) nunca se sugieren, solo se cargan a mano con consentimiento.
- **Ejemplo (ficticio, CA-CLI-03):** yerba en 6 compras y budín sin TACC en 4, en 3 meses → son los dos primeros habituales.

### M-17 · Pedido take away
**Cubre:** RF-TKA-01 a 04 · RN-TKA-01, 02 · M-12 · M-13.

```mermaid
stateDiagram-v2
    [*] --> Pendiente: se carga el pedido (WhatsApp / Instagram)
    Pendiente --> Armado: se arma y se reserva el stock (por producto)
    Pendiente --> PagadoARetirar: paga antes de armarlo (se convierte en venta)
    Armado --> PagadoARetirar: paga (se convierte en venta y se libera la reserva)
    Armado --> Retirado: paga al retirar (se convierte en venta)
    PagadoARetirar --> Retirado: se entrega
    Armado --> Cancelado: 2 días sin pagar (automático) o cancelación manual
    Pendiente --> Cancelado: cancelación manual
    Retirado --> [*]
    Cancelado --> [*]
    note right of PagadoARetirar
        Si pasan 2 días sin entregarse,
        se crea la tarea "contactar al cliente".
        Ya es una venta: deshacerla sigue
        las reglas de anulación (M-13).
    end note
```

**Decisiones y estados límite**
- **Pagan antes de retirar** (Agus, I-25). Como en la primera versión no hay anticipos, **pagar convierte el pedido en venta en ese momento**: se descuenta el stock por FEFO y se registra el cobro; la reserva se libera porque ya es una venta.
- **Sin retirar a los 2 días:** si **pagó**, se crea la tarea "contactar al cliente"; si **no pagó**, el pedido **se cancela solo** y se libera la reserva (Agus, I-25).
- **La reserva es por producto, no por lote** (RN-TKA-02): baja el disponible y el lote se elige con FEFO recién al convertir en venta. Si mientras tanto entra un lote más nuevo, no cambia nada.
- **Estado límite:** si al convertir en venta el disponible no alcanza (por ejemplo, por una corrección de stock), se vende igual con la advertencia de stock insuficiente, como en M-12.

---

## Resumen de modelos
| Tipo | Modelos |
|---|---|
| Estados (6) | M-01 lote · M-04 promoción sugerida · M-05 pedido a proveedor · M-13 venta · M-14 turno de caja · M-17 take away |
| Flujos (4) | M-02 revisión diaria · M-06 recibir mercadería · M-07 armar pedido · M-12 vender |
| Secuencias (2) | M-11 recepción → precio → etiquetas · M-15 venta con cobro mixto |
| Pseudológica (5) | M-03 FEFO · M-08 punto de reposición · M-09 pedido programado · M-10 precio sugerido · M-16 habituales, etiqueta sugerida y recompra |

Todos los diagramas Mermaid se probaron con el renderizador (mmdc) antes de escribirlos.

**Supuestos que pasan a otros artefactos**
- `05-datos`: **resuelto.** Los estados del lote que dependen de la fecha se calculan y los que dependen de una acción (freezado, agotado, dado de baja) se guardan; la reserva de take away es por producto (M-17).
- `06-arquitectura`: **resuelto.** La revisión diaria corre dentro del proceso Node.js, con recuperación al arrancar (`06` 2.2, D-020); participantes de las secuencias en `06` 3.
- `08-seguridad`: **riesgo aceptado** por Agus. La venta en tolerancia de freezer se mantiene con advertencia; la normativa alimentaria queda a consultar (R-SEG-15, S-SEG-09).
