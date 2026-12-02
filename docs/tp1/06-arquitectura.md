# 06 · Arquitectura y componentes

> Estado: **v1.12 completo** · Responsable: Mati (D-011) · Versión: v1.12 (2026-12-02)
> Cambios v1.11 → v1.12 (02/12/2026, TP2, editado por la IA de Agus con el ok de Agus): 4.9 suma el aviso leve `PARTIAL_OK` (el respaldo llegó a Drive, pero falló la copia local o el borrado de las viejas), `lastGood` (un respaldo "bueno" es el que llegó a Drive) y los colores del aviso (D-147).
> Cambios v1.10 → v1.11 (02/12/2026, TP2, editado por la IA de Agus con el ok de Agus): la sección 4 suma el estado del respaldo cifrado (4.9; `08` §7, F-08, D-146).
>
> Cambios v1.9 → v1.10 (01/12/2026, TP2, editado por la IA de Agus con el ok de Agus): la migración (4.2) pasa de `POST /migraciones/*` a un CLI con acta firmada por la dueña (F3.7, D-23 y D-144).
>
> Cambios v1.8 → v1.9 (01/12/2026, TP2, editado por la IA de Agus con el ok de Agus): la sección 4 suma la anonimización de clientes de F3.1 PR B (4.8; `08` 2.2, CP-SEG-12 y 13, D-32).
>
> Cambios v1.7 → v1.8 (28/11/2026, TP2, editado por la IA de Agus con el ok de Agus): la sección 4 suma los clientes de F3.1 PR A (4.7): cuenta corriente con suspensión y límite que avisa sin bloquear (RF-CLI-08, 09 y 11), consentimiento de mensajes (RF-CLI-10), DNI único normalizado (RN-CLI-04), búsqueda por DNI desde la venta (RF-CLI-05), alta básica de la vendedora (`08` 4.2) y lo que ve la vendedora en `/people` (D-19 (dudas)). Permiso nuevo `customers.manage` (A S).
> Cambios v1.6 → v1.7 (13/11/2026, TP2, editado por la IA de Agus con el ok de Agus; decidido con Mati, D-027): 2.2, el respaldo diario corre con una tarea programada de Windows, con recuperación al arrancar por la opción de ejecutar lo antes posible si se omitió el inicio, en lugar del programador dentro de Node; respondida la pregunta de si la PC servidor queda prendida de noche (sí). Quedan sin cambiar, para que los revise Mati: la tabla de 2 ("Usuarios de Tailscale: dueña, vendedora y Agus"; D-027 deja un solo usuario) y el presupuesto de 2.1 (3 usuarios).
> Cambios v1.5 → v1.6 (10/11/2026, TP2, editado por la IA de Agus con el ok de Agus): la sección 4 suma el ticket por email solo a pedido (RF-CLI-10, F1.6), porque el envío a todo cliente con email era una decisión del prototipo que el TP1 cambió. `sendTicketEmail` opcional en `POST /sales` (no en la vista previa, fuera del `quoteHash`, dentro de la idempotencia); `ticketEmailEnabled` en `GET /commerce/options`, porque el envío está apagado hasta configurarlo (D-29 (dudas)); `emailHint` (correo enmascarado, nunca el correo) en `GET /commerce/customers` (D-022); estados del ticket por email (4.6); rutas `GET /sales/{id}/ticket` y `POST /sales/{id}/ticket/email` en la tabla 4.2. El consentimiento para mensajes va en F3.1.
> Cambios v1.4 → v1.5 (10/11/2026, TP2, editado por la IA de Agus con el ok de Agus): la sección 4 describe el contrato implementado en la Fase 1 del TP2. Convenciones del prototipo: `idempotencyKey` en el cuerpo, 400/409 con `{code, message}`, `quoteHash` y 409 `QUOTE_CHANGED` (D-4 (dudas)); rutas de caja con conteo a ciegas y cierre en dos pasos (F1.2, D-27 (dudas)); anulación de una venta pagada en un paso (F1.5, D-6 y D-42 (dudas)); reversión de un cobro solo con cuenta corriente y sin descuento por medio (D-47, D-50 y D-51 (dudas)); reglas de descuento por medio y parámetros (F1.4, D-5, D-40, D-43 y D-49 (dudas)); medios de pago con `amount`, `tendered` y `change` (F1.3, D-37 a D-39 (dudas)); consulta de ventas (4.5: D-34, D-36, D-44 y D-52 (dudas)); compras de la tanda 1 (D-11 (dudas)); pool de conexiones y reintento (D-53 (dudas)); recepción de la vendedora y fecha obligatoria en F2.2 (D-12 (dudas)); corrección de un turno confirmado; rutas reales de recepciones, pagos y gastos; cuerpo de error según el tipo (revisión del `revisor`). "(dudas)" = `docs/changes/2026-11-tp2-fase-0/dudas.md`, para no mezclarlas con D-001 a D-026.
> Cambios v1.3 → v1.4 (Día 10, auditoría C, sesión conjunta): el destino del respaldo pasa de "a definir en `08`" a **Google Drive** (D-023) en la tabla de contexto y en el diagrama de despliegue.
> Cambios v1.2 → v1.3 (red-team, sesión conjunta, con Mati presente): contingencia por red local a prioridad 2 (D-024, RT-22); costo mensual frente a Loguisoft (6.4, RT-09); permisos de migración unificados con `08` (RT-14); dueños de tablas sin módulo (RT-25); ajuste de stock (RT-10); lote opcional (RT-26).
> Cambios v1.1 → v1.2: el respaldo diario también se recupera al arrancar (H-SEG-02 de `08`); R-ARQ-13.
> Cambios v1 → v1.1 (2026-11-06): pasa a decidido lo que Agus resolvió en D-020 (`2026-11-06_agus.md`, I-1): contingencia por red local (2.1, controles en `08`, 9), revisión diaria (2.2), asesor con IA opción (b) (7) y S-ARQ-03.
> Cambios v0.3 → v1: alternativas criticadas, asesor con IA, riesgos (tanda 4); D-020 propuesta.
> Cambios v0.2 → v0.3: contratos, datos por rol, límites de confianza e integraciones (tanda 3).
> Cambios v0.1 → v0.2: componentes del monolito (tanda 2).
> Bitácora: `cowork/bitacora/2026-11-05_mati.md` (I-11 en adelante).

## Qué tiene que responder (consigna)
Componentes, responsabilidades, contratos, APIs, dependencias, límites de confianza y tecnologías candidatas;
críticas a más de una alternativa. Cierre: diagrama de contexto y de componentes, contratos o especificaciones de
integración cuando apliquen. (Día 6)

## Plan de trabajo por tandas
| Tanda | Contenido | Estado |
|---|---|---|
| 1 | Punto de partida, contexto y despliegue (D-019), revisión diaria | **hecha (v0.1)** |
| 2 | Componentes: módulos del monolito, responsabilidades y dependencias | **hecha (v0.2)** |
| 3 | Contratos (operaciones principales, datos por rol), integraciones y límites de confianza | **hecha (v0.3)** |
| 4 | Alternativas criticadas, asesor con IA (RF-OBJ-02), riesgos y supuestos | **hecha (v1)** |

## Punto de partida (decisiones de Agus)
Criterio de I-5: lo decidido por Agus manda; si el prototipo y el TP1 difieren, prevalece el TP1.
- **Estilo:** **monolito modular** — React/TypeScript (frontend) + Node.js/Fastify (API) + MySQL/Prisma
  (definido por Agus en el prototipo; no hay un documento de arquitectura aparte en el repo).
- **Enfoque:** desarrollo propio (D-015). **Persistencia:** MySQL con InnoDB (D-017). **Modelo de datos:** `05-datos` (D-016).
- **Alojamiento:** **PC del local con Tailscale** (D-019). Modifica la recomendación de hosting externo de
  `docs/02-arquitectura.md` del prototipo (OPS-01, OPS-02).
- **Proceso de desarrollo del TP2:** equipo de agentes por capa; los agentes nunca tocan producción (D-018).
- Requisitos que condicionan la arquitectura: RNF-01 (búsqueda < 1 s, venta < 2 s), RNF-03 (3 usuarios a la vez),
  RNF-04 (permisos en el servidor), RNF-05 (auditoría), RNF-06 (online, horario del local), RNF-07 (respaldo
  diario con restauración probada), RNF-08 (costo menor al actual), RNF-11 (mantenible por una persona).

## 1. Diagrama de contexto
```mermaid
flowchart LR
    D([Dueña<br/>Administrador])
    V([Vendedora<br/>Vendedor])
    A([Agus<br/>Superadmin])
    S[[Indecia App<br/>monolito modular]]
    D -- "vende, compra, aprueba,<br/>ve finanzas" --> S
    V -- "vende, cobra, recibe,<br/>sin costos" --> S
    A -- "configura, mantiene,<br/>migra" --> S
    PW[/Payway<br/>archivo de liquidación/] -- "lo descarga y sube<br/>la administración" --> S
    LG[/Loguisoft<br/>exportación/] -- "una vez, al migrar" --> S
    S -- "exportación de ventas<br/>por medio de pago" --> CO([Contador])
    S -. "abre WhatsApp con texto armado<br/>(pedidos, mensajes P2)" .-> WA[WhatsApp]
    S -. "enlace a su web" .-> PR[Webs de proveedores]
    S -. "email a clientes (P2)" .-> EM[Servicio de correo]
    S -- "copia cifrada" --> BK[(Respaldo fuera del local)]
    LC[Lector de códigos<br/>USB o cámara] --> S
    S --> IM[Impresora<br/>etiquetas A4 y comprobante]
    TS[Tailscale<br/>coordinación] -. "acceso remoto,<br/>sin puertos abiertos" .- S
    S -. "a evaluar (P2)" .-> IA[Asesor con IA<br/>servicio externo]
```
| Externo | Cómo se integra | Dirección | Origen |
|---|---|---|---|
| Payway | **Archivo** de liquidación que sube la administración; sin API (fuera de alcance en `01`) | entra | RF-PAY-01, F-4 |
| Loguisoft | Exportación, **una sola vez** al migrar | entra | RF-MIG-01/02, F-3 |
| Contador | Exportación de ventas con subtotal por medio de pago; no usa el sistema | sale | S-VEN-01, `01` |
| WhatsApp | Enlace que abre el chat con el texto armado; **sin API**, lo envía una persona | sale | RF-COM-06, RF-MSJ-01 |
| Webs de proveedores | Enlace; el pedido se carga a mano en la web del proveedor | sale | RF-COM-05 |
| Servicio de correo (P2) | Envío de emails a clientes con consentimiento; servicio **a definir** | sale | RF-MSJ-01 |
| Respaldo fuera del local | Copia cifrada diaria en **Google Drive**, en una cuenta o carpeta solo para el respaldo (D-023, `08` 7.2) | sale | RNF-07, D-019, D-023 |
| Tailscale | Acceso por túnel; su servidor de coordinación reparte claves y políticas, no pasa tráfico | ambos | D-019 |
| Asesor con IA (P2) | **A evaluar** en la tanda 4 (costo y envío de datos afuera) | sale | RF-OBJ-02 |

## 2. Despliegue (D-019)
```mermaid
flowchart TB
    subgraph LOCAL["Local (red wifi del local)"]
        subgraph SRV["PC servidor del local · Tailscale instalado"]
            TSS[Tailscale Serve<br/>HTTPS en *.ts.net]
            APP[Proceso Node.js<br/>API Fastify + frontend React compilado]
            JOB[Revisión diaria<br/>6:00 + recuperación al arrancar]
            DB[(MySQL · InnoDB)]
            BKJ[Respaldo diario<br/>volcado cifrado]
            TSS --> APP
            APP --> DB
            JOB --> DB
            BKJ --> DB
        end
        MOS[PC del mostrador<br/>navegador + Tailscale]
        CEL1[Celulares de la dueña<br/>y la vendedora<br/>navegador + Tailscale]
    end
    REM[Celular o PC fuera del local<br/>dueña o Agus · Tailscale]
    EXT[(Google Drive<br/>respaldo fuera del local · D-023)]
    COORD[Servidor de coordinación<br/>de Tailscale]
    MOS -- "HTTPS por el túnel" --> TSS
    CEL1 -- "HTTPS por el túnel" --> TSS
    REM -- "HTTPS por el túnel<br/>sin puertos abiertos en el router" --> TSS
    BKJ -- "copia cifrada" --> EXT
    SRV -. "claves y políticas<br/>(no pasa tráfico)" .- COORD
```
| Elemento | Responsabilidad | Notas |
|---|---|---|
| PC servidor | Corre todo el sistema | Encendida en el horario del local (RNF-06); mantenimiento fuera de horario. Sistema operativo: **supuesto S-ARQ-01**, lo define Agus |
| Tailscale Serve | Publica la aplicación **solo dentro de la red de Tailscale** del local, con HTTPS | **Funnel prohibido** (lo expondría a internet) (D-019) |
| Proceso Node.js | API (Fastify) y frontend React compilado servidos desde el mismo proceso | Un solo proceso que mantener (RNF-11) |
| MySQL | Base de datos | Solo escucha en la propia PC, no en la red (detalle en `08`) |
| Revisión diaria | Tareas, promociones sugeridas, pedidos programados (M-02, F-5) | Ver 2.2 |
| Respaldo diario | Volcado de la base, cifrado, copia fuera del local | Política y restauración en `08` (RNF-07) |
| Equipos de uso | PC del mostrador, celulares, PC de Agus; todos con Tailscale | Usuarios de Tailscale: dueña, vendedora y Agus |

### 2.1 Verificación de D-019 (fuentes oficiales de Tailscale, consultadas el 2026-11-05)
| Afirmación | Resultado | Fuente |
|---|---|---|
| Serve comparte solo dentro de la red de Tailscale; Funnel publica en internet | **Confirmado** ("If you'd like to share local services publicly over the internet, use Tailscale Funnel instead") | docs: tailscale-serve, tailscale-funnel |
| Plan Standard: USD 8 por usuario por mes | **Confirmado**. Con 3 usuarios: **USD 24 por mes** (supuesto: un usuario por persona; el PC del mostrador se asocia a uno de ellos) | tailscale.com/pricing |
| El plan gratis Personal es solo de uso no comercial | **No confirmado textual**: lo sugiere un resumen de la página, no el texto leído. Se mantiene el presupuesto del Standard por prudencia | tailscale.com/pricing |
| Si el servidor de coordinación cae, la red sigue funcionando | **Confirmado con matiz:** "will mostly continue to function"; las conexiones existentes siguen, pero no se pueden crear conexiones nuevas ni agregar equipos, y los equipos van perdiendo acceso a medida que vencen sus claves | docs: coordination-server-down, control-data-planes |
| **"En el mostrador se puede seguir vendiendo por la red del local aunque se corte internet"** (ventaja citada en D-019) | **No confirmado.** La documentación no dice que dos equipos de la misma red se conecten sin internet, ni que los nombres `*.ts.net` se resuelvan sin internet | docs: magicdns, coordination-server-down |
| Certificados HTTPS | De Let's Encrypt, vencen a los 90 días y hay que renovarlos. Con `tailscale cert` la renovación es responsabilidad del usuario. **Supuesto S-ARQ-02:** que Serve los renueve solo (no está confirmado en lo leído) | docs: set-up-https-certificates |

**Consecuencia:** la operación sin conexión ya estaba **fuera de alcance** (`01`, RNF-06), así que el punto no
confirmado **no rompe ningún requisito**; solo deja de contarse como ventaja verificada de D-019.
**Decidido (Agus, 2026-11-06, en D-020):** como contingencia ante un corte de internet, la PC del mostrador puede entrar al
servidor por la **red local** directamente (dirección local), sin pasar por Tailscale. Su costo de seguridad (en la
red local no habría el HTTPS de Tailscale) se resuelve con los controles obligatorios C-LAN-01 a 07 de `08`, sección 9.
**Red-team (06/11, RT-22, D-024):** pasa a **prioridad 2, a evaluar**. Hasta entonces, ante un corte de internet se vende **en papel** (`08`, F-02).

### 2.2 Revisión diaria: cuándo y cómo corre
**Propuesta de la IA, aceptada por Agus el 2026-11-06 (D-020):**
- Un **programador de tareas dentro del mismo proceso Node.js** la lanza a las 6:00 (sin otro servicio que mantener).
- **Recuperación al arrancar:** si la PC estaba apagada a las 6:00 (el local abre a las 8), al iniciar el proceso
  se compara la fecha de la **última revisión completa** con la de hoy y, si falta, se corre en ese momento.
- Es **idempotente** (M-02, `TAREA.clave_dedupe`): correrla dos veces no duplica nada. Si un día no corre, los
  estados de los lotes no quedan viejos porque se calculan (`05`, sección 3).
- **Agregado al modelo de datos (`05`, propio):** una tabla `EJECUCION_PROGRAMADA` (tarea, fecha, inicio, fin,
  resultado) para saber cuál fue la última revisión completa y mostrar en el inicio si falló.
- Alternativa considerada: tarea programada del sistema operativo. Descartada como principal **para la revisión
  diaria** porque depende del sistema operativo de la PC (S-ARQ-01) y no resuelve sola la recuperación al arrancar.
  Para el respaldo se eligió igual (D-027, abajo).
- ~~**El respaldo diario usa el mismo mecanismo** (`08`, H-SEG-02, propuesta de la IA aceptada por Mati): corre después
  del cierre (`08`, 7.6) y, si la PC estaba apagada, **al arrancar** se compara la fecha del último respaldo completo
  (en `EJECUCION_PROGRAMADA`) y, si tiene más de 24 h, se hace antes de la revisión diaria.~~ **Reemplazado por D-027
  (13/11/2026).**
- **El respaldo diario corre con una tarea programada de Windows** (D-027; Mati lo confirma y cambia `08` H-SEG-02):
  - corre después del cierre (`08`, 7.6), fuera del proceso de Node: un respaldo trabado no frena la aplicación;
  - **recuperación al arrancar:** la tarea tiene marcada la opción "ejecutar la tarea lo antes posible si se omitió un
    inicio programado"; si la PC estaba apagada a esa hora, el respaldo corre al prenderla;
  - destino: Google Drive de la cuenta de Indecia, en una carpeta solo para el respaldo, con verificación en dos pasos
    (D-023, D-027); el volcado se cifra antes de subirlo;
  - la revisión diaria sigue en Node, como dice arriba.
- **Respuesta de Agus (13/11/2026)** a "¿la PC servidor queda prendida de noche?": **sí, puede quedar prendida.**
- **Pendiente para el plan del respaldo:** si la tarea también registra su resultado en `EJECUCION_PROGRAMADA`, para
  que el inicio avise cuando falló. Se decide con el plan.

### 2.3 Conexiones a la base y reintento (TP2, D-53 (dudas))
- El proceso usa un **pool de 5 conexiones** a MySQL (`database.ts` solo fija `connectionLimit: 5`); la espera
  máxima por una conexión, unos 10 s, es el valor por defecto del driver (el error dice "after 10007ms"). **Se mantiene así**
  (Agus, 10/11/2026), después de medir 5 rondas de 20 ventas simultáneas: las ventas de una caja se serializan sobre
  la caja (unos 0,6 s cada una), así que más conexiones no aceleran, y más espera cambia un 503 que se puede
  reintentar por una pantalla trabada. Con 2 personas en el local, la espera ronda 1 s.
- **Un 503 no deja nada registrado**, y el reintento con la misma `idempotencyKey` confirma una sola vez (4.1). La
  pantalla guarda el reintento pendiente en el navegador (`08`, 4.4) para ofrecerlo al volver.
- Queda como opción futura, sin tocar porque afecta permisos: que el bloqueo del usuario al confirmar sea compartido.
  Detalle: `docs/changes/2026-11-pool-confirmacion/review.md`.

## 3. Componentes: módulos del monolito
Un solo proceso y una sola base (monolito modular, decisión de Agus), dividido en módulos por dominio. Los
módulos salen de las secciones de `03` y de los diagramas de `05`; cada uno es **dueño** de sus tablas.

```mermaid
flowchart TB
    FE[Frontend React<br/>pantallas de 07-interfaz]
    subgraph API["API Fastify · un solo proceso"]
        VEN[Ventas, caja y cobros]
        PAY[Conciliación Payway]
        COM[Compras y proveedores]
        PRG[Revisión diaria]
        MIG[Migración]
        CLI[Clientes]
        STK[Stock y vencimientos]
        ANA[Informes y análisis<br/>solo lectura]
        CAT[Catálogo y precios]
        TAR[Tareas]
        TR[Transversales: identidad y permisos ·<br/>auditoría · parámetros · dinero y decimales]
    end
    DB[(MySQL)]
    FE --> VEN & PAY & COM & CLI & STK & CAT & TAR & ANA
    PAY --> VEN
    VEN --> CLI
    VEN --> STK
    VEN --> CAT
    COM --> STK
    COM --> CAT
    COM --> ANA
    COM --> TAR
    STK --> CAT
    STK --> TAR
    PRG --> STK & COM & CLI & TAR
    MIG --> VEN & COM & CLI & STK & CAT
    ANA -. "consultas de solo lectura" .-> DB
    API --> DB
```
Las flechas son "usa a" (llamadas entre módulos). Los transversales los usan todos y no se dibujan para no
recargar el diagrama. Diagrama probado con mmdc.

### 3.1 Responsabilidades
"En el prototipo" según la sección "Antecedente" de `01` (lo que Agus ya implementó); el resto se construye en el TP2.

| Módulo | Responsabilidad | Tablas propias (`05`) | Lógica (`04`) | En el prototipo |
|---|---|---|---|---|
| **Catálogo y precios** | Productos, SKU, códigos, precios con vigencia, listas y promociones, reglas de margen y precio sugerido, etiquetas a reimprimir e impresas | CATEGORIA, MARCA, PRODUCTO, PRODUCTO_ETIQUETA, SKU, CODIGO_BARRAS, PRECIO_BASE, LISTA_PRECIO, PROMOCION, REGLA_MARGEN, ETIQUETA_A_REIMPRIMIR, ETIQUETA_PREFERENCIA | M-10, M-11 | Catálogo, sí; margen y sugerido, no |
| **Stock y vencimientos** | Lotes, movimientos y saldos, FEFO, bajas por merma, freezado, promoción sugerida, recorrida guiada | LOTE, MOVIMIENTO_STOCK, stock_saldo, BAJA_MERMA, AJUSTE_STOCK, PROMOCION_SUGERIDA | M-01, M-03, M-04 | Lotes en recepción, sí; alertas, no |
| **Compras y proveedores** | Proveedor y sus productos, sugerencia de compra, pedidos y pedidos programados, recepción, documentos, obligaciones, pagos y gastos | PROVEEDOR, PRODUCTO_PROVEEDOR, PEDIDO_PROVEEDOR, PEDIDO_PROGRAMADO, OCURRENCIA_PROGRAMADA, RECEPCION, DOCUMENTO_PROVEEDOR, OBLIGACION, PAGO, GASTO | M-05 a M-09 | Compras y gastos, sí; sugerencia y pedidos, no |
| **Ventas, caja y cobros** | Venta, cobros y aplicaciones, cuenta corriente, turno, cuentas y transferencias | VENTA, LINEA_VENTA, AJUSTE_PRECIO, COBRO, CUENTA, MOVIMIENTO_CUENTA, TURNO, partidas | M-12 a M-15 | Sí (redondeo y FEFO cambian, `03`) |
| **Clientes** | Ficha, etiquetas de preferencia, sugerencias de etiqueta, consentimiento, take away (P2) | PERSONA, CLIENTE, CLIENTE_ETIQUETA, SUGERENCIA_ETIQUETA, PEDIDO_CLIENTE | M-16 (registro), M-17 | Personas, sí; preferencias, no |
| **Conciliación Payway** | Importar liquidaciones y asignarlas a pendientes | LIQUIDACION_PAYWAY, ASIGNACION, DEDUCCION | F-4 | Planificado como P0 en el prototipo |
| **Tareas** | Lista compartida, tareas manuales y automáticas | TAREA, TAREA_LOTE | — | No |
| **Informes y análisis** | Cálculos sobre el historial (punto de reposición, habituales, sugerencia de etiqueta, recompra), informes, panel de números, exportación al contador | OBJETIVO_MENSUAL (P2: escribe solo los objetivos que carga la dueña); el resto, solo lectura (RT-25) | M-08, M-16 (cálculo) | Dashboards planificados (REP-01) |
| **Revisión diaria** | Orquesta el proceso de las 6:00 y la recuperación al arrancar | EJECUCION_PROGRAMADA | M-02, F-5 | No |
| **Migración** | Importación desde Loguisoft y aperturas | EJECUCION_IMPORTACION, FILA_ORIGEN, CORRESPONDENCIA_ORIGEN, APERTURA_* | F-3 | Diseñada (v1) |
| **Transversales** | Usuarios, roles y permisos en el servidor; auditoría; parámetros; aritmética decimal; transacciones e idempotencia | USUARIO, ROL, PERMISO, EVENTO_AUDITORIA, PARAMETRO | — | Autenticación, sí |

### 3.2 Reglas entre módulos
1. **Cada módulo escribe solo sus tablas.** Para cambiar datos de otro, llama a su servicio. Ejemplo: Ventas no
   inserta movimientos de stock, le pide a Stock "descontar por FEFO" dentro de la misma transacción.
2. **Transacción única entre módulos:** una operación como confirmar una venta abre una transacción y la
   comparte con los servicios que llama (Clientes, Stock, Catálogo), para que sea todo o nada (v1, invariante 1).
3. **Sin dependencias circulares.** Al dibujar apareció un ciclo: Ventas usa a Clientes (cuenta corriente) y
   Clientes necesitaba leer ventas (habituales). Se resolvió con el módulo **Informes y análisis**, que hace
   **consultas de solo lectura** directas a la base y nunca escribe. Es la única excepción a la regla 1, y solo
   para leer.
4. **Los permisos se aplican en el servidor**, al entrar a cada operación, y cada módulo devuelve **datos según
   el rol**: la vendedora nunca recibe costos, márgenes ni deuda de proveedores (RNF-04, RN-COM-04). Se detalla
   en la tanda 3.
5. **Toda escritura relevante deja auditoría** (RNF-05) a través del módulo transversal.
6. Para el TP2, cada módulo es una unidad de trabajo para el equipo de agentes, que planifica por funcionalidad
   y con el contrato primero (D-018).

### 3.3 Frontend
Una sola aplicación React (SPA) con las pantallas de `07-interfaz`: Inicio, Vender, Cobrar, Productos y
vencimientos, Compras, Recibir, Clientes y proveedores, Caja, Tareas, Precios a confirmar, Reportes y
Configuración. Muestra u oculta según el rol, pero **la seguridad la decide el servidor** (regla 4). Funciona en la
PC y en el celular desde el navegador (RNF-10); para el celular no hay aplicación nativa (no la pide ningún requisito).

## 4. Contratos de la API
Especificación **conceptual**, no código. Las rutas son **ilustrativas**: si el prototipo de Agus ya tiene otras,
mandan las del prototipo (I-5); lo que se fija acá es **qué entra, qué sale, quién puede y qué errores hay**.
**Desde v1.5 (TP2):** las operaciones ya implementadas (ventas, cobros, caja, descuentos, recepciones, pagos y
gastos) figuran con su **ruta real**, en inglés como en el código (`apps/api/src`); las demás siguen siendo
ilustrativas hasta su fase.

### 4.1 Convenciones (del modelo v1, con las del prototipo según D-4 (dudas))
- JSON sobre HTTPS (Tailscale Serve). Fechas en ISO 8601; instantes en UTC.
- **Decimales como texto** (`"1234.50"`, `"0.250"`), nunca como número de punto flotante (v1, RNF-09). En la
  consulta de ventas los importes de los renglones salen en notación fija, nunca exponencial (4.5, F1.1).
- **El servidor calcula** precios, descuentos, totales, vuelto y saldos; lo que manda el navegador se toma solo
  como intención (RF-VEN-03).
- **Clave de idempotencia** obligatoria en las operaciones que mueven dinero o stock, como campo
  **`idempotencyKey` del cuerpo**, no como encabezado (D-4 (dudas)). Un reintento con la misma clave y el mismo
  contenido devuelve la respuesta guardada, sin duplicar (v1, RN-VEN-02/03). La clave está **atada al usuario**: la
  misma clave de otro usuario es otra operación. La misma clave con otro contenido → 409 `IDEMPOTENCY_CONFLICT`.
  La respuesta guardada sale antes de volver a validar: un reintento tardío devuelve la venta original aunque desde
  entonces haya cambiado una regla (`changes/2026-11-pool-confirmacion`).
- **Cotización con `quoteHash`** (en lugar de `total_visto`, D-4 (dudas)): la vista previa devuelve un `quoteHash`
  (huella SHA-256 de lo que forma el precio: renglones, medios, fecha, regla por medio aplicada, motivos y totales).
  Confirmar exige el mismo `quoteHash`; si el servidor calcula otro, responde **409 `QUOTE_CHANGED` sin el total
  nuevo** y la pantalla vuelve a pedir la vista previa (RN-VEN-04).
- Cada respuesta se arma **según el rol** (4.3): no es que el frontend oculte campos, es que el servidor no los manda.
- Errores: los errores de negocio responden **`{code, message}`**: `code` estable en inglés para la pantalla,
  `message` en español para mostrar. Los de sesión, permiso, esquema y no disponibilidad (401, 403, 400 de esquema,
  503) pueden traer solo `message`. **No se usa 422** (D-4 (dudas)): las reglas de negocio responden 400.

| Código | Cuándo | Ejemplo |
|---|---|---|
| 400 | Datos mal formados o regla de negocio | cantidad con 4 decimales en kg; deuda de un cliente sin cuenta corriente (`CREDIT_NOT_ENABLED`); lo entregado no alcanza (`TENDERED_INSUFFICIENT`); falta el motivo |
| 401 | Sin sesión | sesión vencida |
| 403 | Rol sin permiso o fuera de su límite | la vendedora intenta aprobar una promoción; descuento manual sobre su tope (`MANUAL_DISCOUNT_ABOVE_LIMIT`); fecha anterior a ayer (`SALE_DATE_NOT_ALLOWED`) |
| 409 | Conflicto con el estado actual | `QUOTE_CHANGED`; efectivo con la caja en cierre (`SHIFT_CLOSING`); turno ya confirmado; reintento con la misma clave y otro contenido (`IDEMPOTENCY_CONFLICT`); fecha en un mes ya pasado al contador (`SALE_MONTH_EXPORTED`) |
| 503 | No disponible por un momento | el pool de conexiones estuvo ocupado más de unos 10 s (valor por defecto del driver, 2.3): responde solo `message`, no se registra nada y se reintenta con la misma clave (D-53 (dudas)); parámetro con un valor inválido (`{code: "CONFIG_INVALID", message}`) |

### 4.2 Operaciones principales
Rol: **A** = Administrador (dueña) · **S** = Superadmin (Agus) · **V** = Vendedor. "Idem." = exige clave de idempotencia.

| Módulo | Operación | Ruta ilustrativa | Roles | Idem. | Reglas clave |
|---|---|---|---|---|---|
| Catálogo | Buscar producto (nombre o código) | `GET /productos?q=` | A S V | — | < 1 s (RNF-01); a V sin costo ni margen |
| Catálogo | Confirmar precio sugerido | `POST /precios/{sku}/confirmar` | A S | sí | Agrega a etiquetas a reimprimir (RF-PRE-07) |
| Catálogo | Imprimir etiquetas | `POST /etiquetas/impresiones` | A S V | — | Granel con precio por 100 g (RF-ETQ-01) |
| Stock | Corregir fecha de lote | `PATCH /lotes/{id}/fecha` | A S | sí | Motivo obligatorio, auditado (RN-VTO-04) |
| Stock | Marcar lote freezado | `POST /lotes/{id}/freezar` | A S V | sí | Todo el lote (RN-VTO-06) |
| Stock | Registrar baja por merma | `POST /bajas` | A S V (S-ARQ-03, confirmado) | sí | Motivo; el costo lo toma el servidor (V no lo ve) |
| Stock | Ajuste por conteo | `POST /ajustes-stock` | A S | sí | Motivo obligatorio, auditado (RF-VTO-15, RT-10) |
| Stock | Aprobar o rechazar promoción sugerida | `POST /promociones-sugeridas/{id}/decision` | A S | sí | % editable; aviso bajo costo (RF-VTO-07) |
| Compras | Ver sugerencia de compra | `GET /compras/sugerencia` | A S V | — | A V sin costos ni totales en pesos (RF-COM-08). **Tanda 2** (D-11 (dudas)) |
| Compras | Crear / enviar / cerrar pedido | `POST /pedidos`, `POST /pedidos/{id}/estado` | A S V (cerrar o cancelar desde enviado: A S) | sí | Estados de M-05. **Tanda 2** (D-11 (dudas)) |
| Compras | **Confirmar recepción** | `POST /procurement/receipts` (vínculo a factura: `PATCH /procurement/receipts/{id}/document`) | A S V | sí | **Hoy solo A S, con lote y vencimiento opcionales; la vendedora y la fecha obligatoria: F2.2 (D-12 (dudas)).** **Tanda 1:** recepción sin pedido y vínculo a factura; el vínculo a pedido va en la tanda 2 (D-11 (dudas)). Objetivo de F2.2: fecha obligatoria y no pasada; lote opcional, si falta se genera uno interno (RF-VTO-02); V no manda costo (RN-COM-04) |
| Compras | Registrar pago o gasto | `POST /procurement/payments`, `POST /expenses` | A S | sí | Desde el celular también (RF-COM-13) |
| Ventas | **Vista previa de venta** | `POST /sales/quote` | A S V | — | Devuelve precios, descuentos, total, `quoteHash`, cada medio con lo aplicado, lo entregado y el vuelto, `changeWarning`, `paymentMethodRule` y advertencias de stock (4.4) |
| Ventas | **Confirmar venta** | `POST /sales` | A S V | sí | `shiftId`, `idempotencyKey` y `quoteHash` obligatorios. Fecha del comprobante por rol (D-30 (dudas)): V hoy o ayer con motivo; A S cualquier fecha no futura, con motivo si no es hoy; nunca en un mes ya pasado al contador (409 `SALE_MONTH_EXPORTED`). `sendTicketEmail` opcional (4.6). Ver 4.4 |
| Ventas | Ver el ticket | `GET /sales/{id}/ticket` | A S V (V: las propias registradas hoy) | — | Devuelve el ticket guardado, `cancelledAt` y `email` (`recipient` **enmascarado**, `status`, `sentAt`, `configured`). Si no existe o V no puede verlo, 404 `TICKET_NOT_FOUND` (4.6) |
| Ventas | Pedir el ticket por email después | `POST /sales/{id}/ticket/email` | A S V (V: las propias registradas hoy) | — (repetirlo no duplica) | `recipient` y `retry` opcionales (4.6). Venta anulada o fuera del alcance de V: 404 `TICKET_NOT_FOUND`; correo inválido: 400 `EMAIL_RECIPIENT_REQUIRED`; envío incierto sin `retry: true`: 409 `EMAIL_UNCERTAIN`. Auditado sin el correo |
| Ventas | Cobrar (incluye ventas anteriores) | `POST /payments` | A S V | sí | No supera el saldo (RF-COB-02); medios con `amount`, `tendered` y `change` (4.4, RF-COB-03) |
| Ventas | Consultar ventas | `GET /sales`, `GET /sales/{id}` | A S V (V: las propias registradas hoy) | — | Ver 4.5 |
| Ventas | **Anular venta** | `POST /sales/{id}/cancel` | A S | sí | **Un paso** (F1.5, D-6 (dudas)): revierte los cobros vigentes y anula en una sola transacción, con `reason`. 409 `PAYMENT_SHARED_WITH_OTHER_SALES` si un cobro también pagó otras ventas o saldos iniciales: se revierte ese cobro primero (D-42 (dudas)); 409 `PAYMENT_ALREADY_SETTLED` si ya tiene acreditaciones de Payway (M-13) |
| Ventas | Revertir solo un cobro | `POST /payments/{id}/reverse` | A S | sí | Solo el cobro de un cliente con cuenta corriente **al revertir**: si no, 409 `CONSUMER_PAYMENT_NEEDS_CANCEL` (D-47, D-50 (dudas)); si pagó una venta con descuento por medio de pago, 409 `PAYMENT_METHOD_DISCOUNT_NEEDS_CANCEL` (D-51 (dudas)). En los dos casos se corrige anulando la venta (M-13) |
| Ventas | Reglas de descuento por medio | `GET /commerce/discount-rules`, `POST /commerce/discount-rules`, `PATCH /commerce/discount-rules/{id}` | A S | sí (alta y cambio) | `weekdays` (0 domingo … 6 sábado), `percent`, `minGross`, `active`, siempre con `reason`; auditado con el antes y el después (D-5, D-43 (dudas)). Desactivar es `active: false`, no se borra |
| Ventas | Umbral de advertencia del vuelto | `GET /commerce/policy`, `PATCH /commerce/policy/change-warning` | leer: A S V · cambiar: A S | — | `changeWarningMultiple` (5 por defecto), con `reason` y auditado (D-38 (dudas)). `PATCH /commerce/policy` (descuento fijo por efectivo del prototipo) **ya no existe**: lo reemplazan las reglas por medio (F1.4) |
| Configuración | Parámetros | `GET /admin/parameters`, `PATCH /admin/parameters/{key}` | A S | sí (cambio) | `value` y `reason`; auditado con el antes y el después. Hoy: `sale.manualDiscount.sellerMaxPercent` (15 %, D-40 (dudas)). Si un parámetro nuevo es solo de S, se agrega `minRole` en su migración (D-49 (dudas)) |
| Caja | Ver el turno actual | `GET /cash/shifts/current` | A S V | — | Devuelve el turno de **la caja menor** (no el del usuario). Sin turno, solo la caja: **nunca el esperado** (D-27 (dudas)) |
| Caja | Declarar lo contado al abrir | `POST /cash/shifts/opening-count` | A S V | sí | `accountId`, `openingCash`; devuelve `expectedOpeningCash` y `difference`. Cada conteo queda auditado con autor y hora; se puede recontar (D-27 (dudas)) |
| Caja | Abrir turno | `POST /cash/shifts` | A S V | sí | `openingCash` tiene que ser el último conteo declarado por esa persona desde el turno anterior (si no, 409 `OPENING_COUNT_NOT_DECLARED`); `expectedOpeningCash` es el esperado visto (si cambió, 409 `OPENING_EXPECTED_CHANGED`); `openingDifferenceReason` si hay diferencia. Nunca se bloquea por la diferencia (RF-CAJ-05) |
| Caja | Empezar o cancelar el cierre | `POST /cash/shifts/{id}/closing`, `POST /cash/shifts/{id}/closing/cancel` | A S V (cancelar un cierre que empezó otra persona: A S) | sí | En cierre se rechaza todo movimiento de efectivo de la caja con 409 `SHIFT_CLOSING`; los otros medios se aceptan (M-14, RT-29) |
| Caja | Confirmar el cierre | `POST /cash/shifts/{id}/close` | A S V (cierre que empezó otra persona y traslado a caja mayor: A S) | sí | `countedCash`, `retainedCash`, `transferToAccountId`, `reason`. Un turno abierto por caja (RF-CAJ-04) |
| Caja | Traslado entre cuentas, ajuste de un turno | `POST /cash/transfers`, `POST /cash/shifts/{id}/adjustments` | A S | sí | Con `reason`, auditado (RF-CAJ-02/03) |
| Caja | Corregir un turno confirmado | `POST /cash/shifts/{id}/corrections` | A S | sí | `amount`, `reason`, `shiftId` opcional. La compensación va al turno abierto de la caja o, si no hay, queda sin turno; el ajuste referencia el turno corregido (RF-CAJ-03, M-14) |
| Clientes | Buscar cliente (nombre o DNI) | `GET /people?q=` | A S V | — | V, documento y contactos enmascarados (4.7) |
| Clientes | Alta de cliente | `POST /people` | A S V (V: solo la ficha básica de un cliente) | — | `messagingConsent` opcional; documento único (409 `DOCUMENT_TAKEN`) (4.7) |
| Clientes | Cuenta corriente: habilitar, suspender, límite | `PATCH /people/{id}/customer-account` | A S | — | Con `reason`, auditado con el antes y el después (4.7) |
| Clientes | Consentimiento de mensajes | `PATCH /people/{id}/consent` | A S V | — | Fecha del servidor; auditado sin el correo (4.7) |
| Clientes | Anonimizar un cliente | `POST /people/{id}/anonymize` | A S | — | Con `reason`; rechaza con deuda o saldo a favor; irreversible; auditado (4.8) |
| Ventas | Clientes para la venta | `GET /commerce/customers?q=` | A S V | — | Hasta 50 activos, por nombre o por documento (4.7). Cada uno con `emailHint`, el correo **enmascarado** o `null` si no tiene uno válido: el dominio entero solo si es de un proveedor masivo (`a•••@gmail.com`); uno propio o de trabajo también se enmascara (`a•••@e•••.com.ar`); **nunca el correo** (F1.6, D-022) |
| Ventas | Opciones de cobro | `GET /commerce/options` | A S V | — | Cuentas y medios habilitados, y `ticketEmailEnabled`: si el envío por email está activo (D-29 (dudas)) |
| Clientes | Preferencias del cliente | `GET /clientes/{id}/preferencias` | A S V | — | Etiquetas, habituales, aptos; **sin importes** para V (RF-CLI-07) |
| Clientes | Confirmar o rechazar etiqueta sugerida | `POST /clientes/{id}/sugerencias/{s}/decision` | A S V | — | Nunca automática (RN-CLI-01) |
| Payway | Subir liquidación | `POST /payway/liquidaciones` (archivo) | A S | sí (por identidad de liquidación) | Ver 5.2 |
| Tareas | Listar, crear, marcar hecha | `GET/POST /tareas`, `POST /tareas/{id}/hecha` | A S V | — | Registra quién y cuándo (CA-TAR-01) |
| Informes | Panel de números | `GET /panel` | A S | — | Nunca a V (RN-PAN-01) |
| Informes | Exportación para el contador | `GET /exportaciones/contador?mes=` | A S | — | Semana y medio de pago (RF-VEN-10). **A implementar en F3.5:** agrupa por la fecha de **cada evento** (la venta en su mes, la anulación en el suyo), no por el estado actual de la venta (D-48 (dudas)); el mes exportado queda en `AccountantExport` (D-30 (dudas)) |
| Migración | Aprobar saldos de apertura | Acta impresa que genera `npm run opening:preview` (F3.7) | A S | — | RF-MIG-01; la firma la dueña (D-144). Reemplaza a `POST /migraciones/aprobaciones` (D-23) |
| Migración | Ejecutar etapa de importación | `npm run opening:apply` (CLI, no HTTP) | S | sí (por el SHA-256 del acta) | Solo con el SHA del acta firmada, recalculado al aplicar; `--real` exige la base `indecia` en la misma PC (127.0.0.1), una frase de confirmación con el comienzo del SHA y la contraseña del Superadmin que la corre (F3.7, D-144). Reemplaza a `POST /migraciones/{etapa}` |

**`shiftId` opcional en las correcciones de administración** (F1.2, decisión de Agus): devolución de cobros
(`POST /sales/{id}/cancel`, `POST /payments/{id}/reverse`), corrección de un turno confirmado
(`POST /cash/shifts/{id}/corrections`), pago a proveedor y su reversión
(`POST /procurement/payments`, `POST /procurement/payments/{id}/reverse`) y traslado (`POST /cash/transfers`). La
administración corrige **sin turno propio** (D-3 (dudas)); sin turno abierto, el efectivo queda en la caja sin turno,
con autor y auditoría, y la apertura siguiente lo encuentra en el esperado (M-14). En las devoluciones de cobros, si se
manda `shiftId` y no es el turno actual de la caja, responde 409 `SHIFT_ACCOUNT_MISMATCH`.

### 4.3 Datos según el rol (lo que el servidor **no** le manda a la vendedora)
| Dato | A / S | V | Origen |
|---|---|---|---|
| Costos, último costo por proveedor, margen, precio sugerido | sí | **no** | RN-COM-04, v1 |
| Deuda y pagos a proveedores, documentos, gastos | sí | **no** | RN-COM-04 |
| Caja mayor, saldos de banco y billetera, pendiente Payway | sí | **no** | v1, RN-PAN-01 |
| Panel de números, informes, exportación al contador | sí | **no** | RN-PAN-01, RF-VEN-10 |
| Historial de compras del cliente con importes, cuenta corriente | sí | **no** (ve el saldo **solo al cobrar**) | RF-CLI-07 |
| Etiquetas y habituales del cliente (sin importes) | sí | sí | RF-CLI-07 |
| Ventas: todas | sí | solo las propias del día, y una anterior **solo para cobrarla** | RF-VEN-08 |

### 4.4 Ejemplo: confirmar una venta (datos ficticios; contrato implementado en F1.1 a F1.4)
Pedido (`POST /sales`), después de la vista previa (`POST /sales/quote`, mismo cuerpo sin `shiftId`,
`idempotencyKey` ni `quoteHash`):
```json
{
  "shiftId": "41",
  "idempotencyKey": "sale-7f3c2a9e",
  "quoteHash": "9b0c…",
  "lines": [
    { "skuId": "1201", "quantity": "2" },
    { "skuId": "3307", "quantity": "0.350" }
  ],
  "payments": [ { "method": "CASH", "accountId": "3", "tendered": "6000.00" } ]
}
```
Respuesta (resumida):
```json
{
  "sale": { "id": "98112", "number": "0002-00015433", "businessDate": "2026-11-10",
            "total": "5188.00", "paid": "5188.00", "pending": "0.00", "lines": [ … ] },
  "payment": { "id": "77001", "total": "5188.00", "change": "812.00",
               "components": [ { "method": "CASH", "amount": "5188.00", "tendered": "6000.00", "change": "812.00" } ] },
  "ticket": { … },
  "stockWarnings": []
}
```
- **`quoteHash`** es la huella de la vista previa (4.1). Si el servidor calcula otra cosa (cambió un precio, una
  regla o el día), responde **409 `QUOTE_CHANGED`** sin el total nuevo y no confirma (M-12, D-4 (dudas)).
- El servidor resuelve FEFO, descuentos, redondeo hacia abajo y vuelto (F-2); el navegador no manda precios ni lotes.
- Si el mismo pedido llega dos veces con la misma clave, la segunda respuesta es la misma venta, no una nueva.
- **Opcionales del cuerpo:** `customerId`; `businessDate` y `businessDateReason` (fecha anterior, D-30 (dudas));
  `manualDiscountPercent` por renglón, `saleDiscountPercent` a toda la venta y `discountReason` (RF-PRE-04: tope
  de la vendedora, D-40 (dudas)); `sendTicketEmail` (4.6).

**Medios de pago (F1.3, RF-COB-03; igual en `POST /payments`):**
- Cada medio lleva `method`, `accountId` y `amount` (**lo aplicado**). En efectivo, además, `tendered` (**lo
  entregado**, D-7 (dudas)); en otro medio, `tendered` da 400.
- **Un único efectivo puede ir sin `amount`:** aplica lo que falta, y lo entregado tiene que cubrirlo; si no
  alcanza, 400 `TENDERED_INSUFFICIENT` con lo que falta. La deuda nunca sale de un efectivo corto: se deja a
  cuenta corriente solo indicando el importe (D-37 (dudas)). Así funciona también el pago mixto.
- La respuesta suma **`change`** por medio y en total. A la caja entra solo lo aplicado. Sin `tendered`, se guarda
  vacío (NULL) y no hay vuelto (D-39 (dudas)).
- La vista previa marca `changeWarning` (y `warning` en el medio) si el vuelto supera N veces lo aplicado; N es el
  umbral de `PATCH /commerce/policy/change-warning`. Advierte, no bloquea (D-38 (dudas)).
- **`paymentMethodRule`** de la vista previa: `{ruleId, percent, minGross, weekday}`, la regla por medio del día
  de la fecha del comprobante cuyo mínimo supera el bruto, o `null` (D-5, D-41 (dudas)). Si se aplicó, lo dice
  `cashDiscountEligible`: solo con todo el pago en efectivo o transferencia (un mismo medio) y sin saldo pendiente.

### 4.5 Consulta de ventas (`GET /sales`; D-34, D-36, D-44 y D-52 (dudas))
| Quién | Qué recibe |
|---|---|
| **V** | Solo las ventas que registró **hoy** (aunque tengan fecha de comprobante anterior). El servidor ignora el período que mande. Los totales (`summary`) son de esas ventas, incluido lo que quedó a cuenta corriente (`pendingTotal`, D-33 (dudas)). Sin histórico de Loguisoft (403) |
| **A S, con período** | `from` y `to` obligatorios, de **hasta un año** (D-36 (dudas)); si falta una punta, 400 `SALES_PERIOD_REQUIRED`; si es más largo, 400 `SALES_PERIOD_TOO_LONG`. Filtros `customer`, `seller`, `state` y `number` (búsqueda parcial) |
| **A S, sin período** | Solo la **coincidencia exacta de un comprobante completo**. El número se normaliza: `1234`, `2-1234` y `0002-00001234` son el mismo (D-44 (dudas)). **Ignora** cliente, vendedor y estado y devuelve cuáles ignoró en `ignoredFilters` (D-52 (dudas)) |

- **Puntos de venta:** las ventas del sistema usan el **0002**, para no repetir los números de Loguisoft (D-34 (dudas)).
  El histórico de Loguisoft (`source=archive`) tiene uno solo, el **0001**: sin punto de venta, la búsqueda exacta del
  histórico usa 0001.
- **Renglones** (`GET /sales` y `GET /sales/{id}`): cada uno suma `discountAmount` = cantidad × precio − neto, con los
  importes en notación fija, para mostrar 2 decimales que cierran con el total (F1.1).
- Paginado con `page` y `pageSize` (hasta 100).

### 4.6 Ticket por email solo a pedido (RF-CLI-10, F1.6)
- **`sendTicketEmail`** en `POST /sales`: opcional, **booleano de verdad** (`"true"` como texto da 400). No va en
  `POST /sales/quote` (ahí da 400) ni entra en el `quoteHash`, pero **sí en la idempotencia**: la misma clave con otro valor es
  409 `IDEMPOTENCY_CONFLICT`. Si es `true`, la auditoría de la venta lo registra (`ticketEmailRequested`), sin el correo.
- La pantalla muestra la casilla "Enviar el ticket por email", sin marcar, solo si `ticketEmailEnabled` es `true` y el
  cliente tiene `emailHint`. Mientras el envío esté apagado (D-29 (dudas)), el ticket avisa que todavía no está activo.
- **Estado del ticket por email** (`email.status` de `GET /sales/{id}/ticket`):

| Estado | Significa |
|---|---|
| `PENDING` | Pedido; espera el envío |
| `NOT_REQUESTED` | El cliente tiene correo válido pero no lo pidió |
| `NO_RECIPIENT` | Sin correo válido (gana sobre el pedido) |
| `SENDING` | Enviándose |
| `SENT` | Enviado (`sentAt`) |
| `FAILED` | El servidor de correo lo rechazó |
| `UNKNOWN` | No se sabe si salió; reintentar exige `retry: true` |

- **`POST /sales/{id}/ticket/email`** lo pide después, con `recipient` opcional (si no, el correo del cliente). Si ya
  está `PENDING`, `SENDING` o `SENT`, devuelve ese estado sin tocar nada. Si no, queda `PENDING` y se audita
  (`sale.ticket.email.queued`, con el estado anterior y si cambió el correo, sin el correo).
- **Migración** `202611100001_ticket_email_not_requested`: los `PENDING` que nadie pidió pasan a `NOT_REQUESTED`. Se
  respetan los pedidos desde el ticket (`sale.ticket.email.queued`) y al confirmar (`sale.confirmed` con
  `ticketEmailRequested`). Control previo y posterior: `docs/changes/2026-11-ticket-email/precheck.sql`.
- El **consentimiento** para mensajes (la otra vía de RF-CLI-10) se implementa en **F3.1**.

### 4.7 Clientes: cuenta corriente, consentimiento y DNI (F3.1 PR A)
- **Documento único (RN-CLI-04):** el servidor guarda `documentKey`, el documento sin puntos, guiones ni espacios y en
  mayúsculas, único en toda `Person` (clientes y proveedores). Un documento repetido da 409 `DOCUMENT_TAKEN`, sin decir
  de quién es. Control previo de repetidos: `docs/changes/2026-11-f3-1-clientes/precheck.sql` (lo corre Agus).
- **Cuenta corriente** (`PATCH /people/{id}/customer-account`, A S, permiso `customers.manage`): `creditEnabled`,
  `creditSuspended`, `debtLimit` (texto decimal ≥ 0 con hasta 2 decimales, o `null`) y `reason` (3 a 255). Al menos un
  campo de cuenta (400 `NOTHING_TO_UPDATE`; límite mal escrito, 400 `INVALID_DEBT_LIMIT`). Auditado
  (`customer.account.updated`, con el antes y el después y el motivo; sin cambios, no audita).
  - **Suspendida (RF-CLI-11):** compra al contado y paga; una venta que deja saldo a cuenta da 409 `CREDIT_SUSPENDED`
    **al confirmar**, con el cliente bloqueado en la misma transacción. La vista previa no falla: el carrito la pide con
    `payments: []` mientras no hay cobro, y tiene que mostrar el total; la pantalla sabe que está suspendida por
    `/commerce/customers` y no ofrece la cuenta corriente. Aplica con la
    cuenta corriente habilitada; sin ella, la confirmación sigue dando `CREDIT_NOT_ENABLED`. Para "revertir solo un
    cobro" sigue contando como cuenta corriente (D-47, D-50).
  - **Límite (RF-CLI-09, CA-CLI-09):** solo con la cuenta corriente habilitada y no suspendida. Si la deuda más lo nuevo
    a cuenta lo supera, la vista previa devuelve
    `creditLimitExceeded: true` y la venta se confirma igual. A S reciben además `creditLimit` (`limit`, `currentDebt`,
    `after`, textos con 2 decimales); **V solo el aviso, sin importes** (RF-CLI-07, 4.3). `creditLimit` llega (A S)
    cuando el cliente tiene límite y la venta deja saldo, aunque no lo supere; si no, `null`. Supera = mayor estricto.
    La deuda actual se calcula como `GET /collections` (ventas no anuladas y saldos iniciales, menos cobros no
    revertidos). El aviso queda fuera del `quoteHash`.
- **Consentimiento de mensajes (RF-CLI-10):** `messagingConsent` en el alta y `PATCH /people/{id}/consent`
  (`granted`), con la fecha del servidor en `messagingConsentAt`. Auditado (`customer.consent.granted` o `.revoked`) sin
  el correo. **Con el envío activo** (`ticketEmailEnabled`) y correo válido, la venta deja el ticket `PENDING` sin la
  casilla; **con el envío apagado no encola nada** (D-29, D-57 (dudas)).
- **Búsqueda (RF-CLI-05):** `GET /commerce/customers?q=` busca por nombre o por `documentKey` exacto. Devuelve
  `creditSuspended`, `messagingConsent` (para que Vender avise que el ticket sale igual) y `documentHint` (los últimos
  3 caracteres), nunca el documento.
- **`GET /people?q=`:** el documento se busca **exacto** y normalizado para todos los roles (antes era por contenido);
  nombre por contenido. A S buscan además por correo y teléfono; **V no**, porque los recibe enmascarados.
- **Vendedora (`08` 4.2, D-19 (dudas)):**
  - `POST /people`: solo cliente (`isCustomer: true`, `isSupplier: false`), con nombre, documento, teléfono, correo y
    `messagingConsent`; sin cuenta corriente.
  - `GET /people`: nombre, si tiene cuenta corriente y el consentimiento; documento, teléfono y correo **enmascarados**
    (`documentHint`, `phoneHint`, `emailHint`). Nunca deuda, límite ni saldo.
  - `PATCH /people/{id}`: cambia correo o teléfono, pero **no los borra** (null o vacío: 403
    `CONTACT_REMOVAL_FORBIDDEN`, D-142 (dudas)). Cambiar el correo no retira el consentimiento.

### 4.8 Clientes: anonimización (F3.1 PR B)
- **`POST /people/{id}/anonymize`** (A S, permiso `customers.manage`; V: 403), con `reason` (3 a 255). Solo para una
  persona que es cliente. Una sola transacción, con el cliente bloqueado como en la venta (`08` 2.2, CP-SEG-12).
- **Rechazos (nada cambia):** 409 `CUSTOMER_HAS_DEBT` con deuda en cuenta corriente (CP-SEG-13, misma deuda que
  `GET /collections`); 409 `CUSTOMER_HAS_CREDIT` con saldo a favor (algún comprobante con más cobrado que su importe; hoy
  no puede darse por RF-CLI-08, es un control defensivo); 409 `PERSON_IS_SUPPLIER` si también es proveedor; 409
  `PERSON_HAS_USER` si tiene un usuario; 409 `GENERIC_CUSTOMER` si es el cliente genérico "Consumidor final" (por el
  nombre, sin tildes ni signos; D-143); 404 si no existe o no es cliente.
- **Qué cambia:** el nombre pasa a "Cliente anonimizado #{id de la persona}"; documento, `documentKey`, correo, teléfono,
  nombre de fantasía, domicilio, localidad, zona, notas, IIBB, tipo de documento y condición fiscal de origen, a `null`;
  consentimiento de mensajes, a `false` y sin fecha. Se marca `Person.anonymizedAt`.
- **Copias (D-32):** el nombre en `SaleTicket.payload` de sus ventas; `TicketEmail.recipient` y `saleRecipient` a `null`
  (excepción legal a D-59); los correos sin enviar (`PENDING`, `FAILED`, `NOT_REQUESTED`) pasan a `NO_RECIPIENT`, el que
  se está enviando (`SENDING`) termina; `HistoricalSale.customerName` de sus filas de Loguisoft (por sus referencias,
  alias incluidos); `PersonImportRow.raw` de sus filas todavía no purgadas. **La auditoría no se modifica** (RNF-05): ya
  no guarda datos personales, salvo el destino enmascarado de los envíos (D-56).
- **Auditoría:** `person.anonymized`, con quién, cuándo, el motivo y solo cantidades de copias tocadas.
- **Repetir el pedido:** si ya está anonimizada, 200 con `alreadyAnonymized: true`; vuelve a pasar la limpieza de la
  persona y de las copias (para reparar una que haya quedado), sin auditoría nueva (D-143).
- **Después:** no se edita, no se reactiva, no cambia el consentimiento ni la cuenta corriente (409
  `PERSON_ANONYMIZED`), no se borra, no aparece en `GET /commerce/customers` y no se le vende ni se le revierte un cobro
  (`POST /sales`, `POST /sales/quote` y la reversión de un cobro: 409 `PERSON_ANONYMIZED`). Anular una venta suya sigue
  permitido: revierte sus cobros y la venta deja de contar, sin cambiar el saldo. Sus ventas y cobros quedan con su `customerId` y
  siguen sumando en los informes. `GET /people` la muestra con `anonymized: true`.

### 4.9 Estado del respaldo cifrado (D-146)
- **Quién escribe:** el script nocturno `scripts/ops/respaldo.mjs` (tarea de Windows, fuera del proceso de Node), con el
  usuario de MySQL `indecia_backup`, que solo lee la base y puede `INSERT`/`UPDATE` en `ScheduledRun` (excepción al
  principio 3 de `08`). Una fila por día: `job = 'BACKUP'`, `runDate` = fecha comercial del inicio.
  - `result`: `RUNNING` al empezar; `OK` o `FAILED` al terminar.
  - `detail` (solo números y códigos, nunca datos de la base, rutas ni secretos): `sizeBytes`, `durationMs`,
    `sha256Prefix` (16 hex), `uploaded` (bool), `localCopy` (bool o `null` si no hay copia local configurada),
    `errorCode` (`CONFIG_INVALID`, `INSTALL_IN_PROGRESS`, `DUMP_FAILED`, `DUMP_INCOMPLETE`, `ENCRYPT_FAILED`,
    `LOCAL_COPY_FAILED`, `UPLOAD_FAILED`, `RETENTION_FAILED` o `null`) y `counts` (`sales`, `stockMovements`,
    `customers`, `lastSaleId`, para comparar al restaurar).
  - `result = OK` si la copia diaria llegó a Drive o la copia local salió bien. `uploaded` es `true` solo si llegó todo
    lo que tocaba subir (diaria, y mensual o anual cuando corresponde); si no, `false`, y la mensual o anual se reintenta
    al día siguiente.
- **`GET /system/backup/status`** (A S, permiso `tasks.review`; V: 403). Responde `{ lastRun, lastOk, lastGood, problem }`:
  - `lastRun`: `{ runDate, startedAt, finishedAt, result, sizeBytes, uploaded, localCopy, errorCode }` o `null`;
  - `lastOk`: `{ finishedAt, sizeBytes }` del último `OK`, o `null`;
  - `lastGood`: `{ finishedAt }` del último respaldo **bueno**, es decir, `OK` y llegó entero a Drive (`uploaded: true`),
    o `null` (D-147). Es el que nombran los avisos ("el último respaldo bueno es del…");
  - `problem` (lo calcula el servidor, en este orden): `NEVER` (nunca hubo un respaldo), `STUCK` (`RUNNING` hace más de
    2 h), `FAILED` (el último terminó mal), `STALE` (ningún respaldo bueno, `OK` con `uploaded: true`, en las
    últimas 26 h; D-147), `SMALL` (el último `OK` pesa menos de la mitad que el `OK` anterior), `NOT_UPLOADED` (el
    último `OK` no llegó a Drive; aviso leve), `PARTIAL_OK` (el último `OK` llegó entero a Drive, `uploaded: true`,
    pero su `errorCode` es `LOCAL_COPY_FAILED` o `RETENTION_FAILED`: falló la copia local o el borrado de las viejas;
    aviso leve, D-147) o `null`.
  - Sin `counts` ni `sha256Prefix`: eso queda para la restauración.
- **Inicio (A y S):** si `problem` no es `null`, un aviso que no bloquea, con un texto para el mostrador y sin detalles
  técnicos: rojo para `NEVER`, `STUCK`, `FAILED`, `STALE` y `SMALL`; amarillo para los leves, `NOT_UPLOADED` y
  `PARTIAL_OK` (D-147). La vendedora no lo pide ni lo ve.

## 5. Integraciones y límites de confianza

### 5.1 Límites de confianza
```mermaid
flowchart LR
    subgraph Z1["Zona 1 · equipos de uso (no confiable)"]
        NAV[Navegador en PC o celular]
    end
    subgraph Z2["Zona 2 · red de Tailscale"]
        TUN[Túnel cifrado<br/>solo equipos autorizados]
    end
    subgraph Z3["Zona 3 · PC servidor (confiable)"]
        API[API: sesión, permisos,<br/>validación y cálculo]
        DB[(MySQL<br/>solo local)]
        API --> DB
    end
    subgraph Z4["Zona 4 · datos que entran (no confiables)"]
        ARC[/Archivos de Payway<br/>y de Loguisoft/]
    end
    subgraph Z5["Zona 5 · servicios externos"]
        BK[(Respaldo fuera del local)]
        EXT[Correo P2 ·<br/>asesor IA a evaluar]
    end
    NAV -- "1 · usuario y contraseña<br/>por persona" --> TUN --> API
    ARC -- "2 · se valida antes<br/>de tocar la base" --> API
    API -- "3 · cifrado antes<br/>de salir" --> BK
    API -. "4 · solo datos mínimos,<br/>con decisión explícita" .-> EXT
```
| Cruce | Qué no se da por cierto | Control (detalle y amenazas en `08`) |
|---|---|---|
| 1 · Equipo → servidor | **Tailscale autentica el equipo, no a la persona.** La PC del mostrador la usan la dueña y la vendedora | Inicio de sesión **individual** (v1: usuario por persona), sesión que vence y se puede revocar; permisos por rol en cada operación; precios y totales recalculados en el servidor |
| 2 · Archivos → servidor | Formato, tamaño y contenido de los archivos de Payway y Loguisoft | Validar antes de escribir; área de preparación (F-3); no ejecutar nada del archivo; importación idempotente |
| 3 · Servidor → respaldo | El destino del respaldo puede ser leído por terceros | Cifrar antes de salir; clave guardada aparte (`08`) |
| 4 · Servidor → servicios externos | Lo que sale del local | Solo con decisión explícita y datos mínimos; P2 (correo, asesor IA, tanda 4) |
| Base de datos | Acceso desde la red | MySQL escucha solo en la propia PC; la aplicación usa un usuario de base con permisos mínimos (`08`) |

### 5.2 Especificaciones de integración
| Integración | Formato | Frecuencia | Contrato | Fallos |
|---|---|---|---|---|
| Payway → sistema | Archivo de liquidación (formato del archivo: **supuesto S-ARQ-04**, se toma de un archivo real anonimizado en el TP2) | Cuando llega una liquidación | Identidad única por liquidación; bruto = neto + deducciones; se asigna a pendientes (F-4) | Diferencias → incidencia visible; reimportar no duplica |
| Loguisoft → sistema | Exportación (formato a confirmar en el TP2; S-MIG-01 confirma que existe) | Una vez | Analizar → mapear → aprobar → ensayar → importar → conciliar (F-3) | Ensayo en copia; si no concilia, no se opera |
| Sistema → contador | Archivo descargable (planilla) | Mensual, con tarea a principios de mes | Total del mes por semana y por medio de pago (RF-VEN-10, S-VEN-01) | Mes sin ventas o incompleto: se avisa (CU-08) |
| Sistema → WhatsApp | Enlace que abre el chat con el texto armado | A pedido | Sin API ni datos guardados en servicios de terceros por parte del sistema | Si no hay WhatsApp en el equipo, se copia el texto |
| Sistema → respaldo externo | Volcado cifrado | Diario | Restauración probada (RNF-07) | Si falla, aviso en el inicio para la administración (`08`) |

## 6. Alternativas criticadas
La consigna pide "críticas a más de una alternativa". Las elecciones son de Agus (I-5): acá se las contrasta con
alternativas reales y se registra **dónde pierden**, para que el red-team del Día 9 tenga con qué trabajar.

### 6.1 Estilo de arquitectura
| Criterio | **Monolito modular** (elegido, Agus) | Microservicios | Servicios administrados en la nube (base, autenticación y API "listas") |
|---|---|---|---|
| Transacción única entre módulos (venta = stock + cobro + caja) | ✔ una transacción de la base | ✘ transacciones distribuidas o compensaciones | ◐ depende del servicio; lógica repartida |
| Mantenible por una persona (RNF-11) | ✔ un proceso, un despliegue | ✘ varios servicios, red, versiones | ◐ menos código propio, pero reglas del proveedor |
| Compatible con D-019 (PC del local, sin internet expuesto) | ✔ | ◐ posible, pero muchas piezas en una PC | ✘ vive en la nube del proveedor |
| Costo (RNF-08) | ✔ sin costo de plataforma | ✔ sin costo, pero más trabajo | ◐ planes pagos según uso |
| Escala necesaria (15–20 ventas por día, 3 usuarios) | ✔ sobra | ✘ sobreingeniería | ✔ sobra |
| Aprovecha el prototipo (D-003) | ✔ es lo que existe | ✘ reescribir | ✘ reescribir |

**Dónde pierde el monolito modular:**
- Si no se respetan las reglas de 3.2, los módulos se acoplan y el código se vuelve difícil de cambiar.
  Mitigación: el agente revisor del TP2 controla las dependencias (D-018).
- **Un solo proceso:** si se cae, se cae todo el sistema. Mitigación (**propuesta**): un gestor de procesos que lo
  reinicie solo y un aviso en el inicio.
- No escala por partes; con esta escala no hace falta.

### 6.2 Alojamiento
| Criterio | **PC del local + Tailscale** (elegido, D-019) | Hosting externo (recomendación original del repo, OPS-01) | PC del local con puertos abiertos (descartado en D-019) |
|---|---|---|---|
| Exposición a internet | ✔ ninguna (Serve, sin Funnel) | ✘ público, hay que endurecerlo | ✘ público y en la red del local |
| Costo mensual | ✔ USD 24 de Tailscale (2.1) | ? no se cotizó; tope mensual definido por la dueña | ✔ sin costo |
| Si se corta internet en el local | ◐ no verificado (2.1); fuera de alcance | ✘ no se puede vender | ◐ en la red local, sí |
| Si se rompe el equipo | ✘ **sin sistema** hasta restaurar en otra PC | ✔ lo resuelve el proveedor | ✘ igual que la elegida |
| Cortes de luz | ✘ la PC se apaga | ✔ no afecta al servidor (sí al local) | ✘ |
| Robo o daño físico | ✘ los datos están en el local | ✔ | ✘ |
| Mantenimiento | ◐ Agus, en el local | ◐ Agus, remoto | ◐ |

**Dónde pierde la PC del local:** disponibilidad (equipo único, luz) y seguridad física. Por eso en `08` pasan a
ser **obligatorios**: respaldo diario cifrado fuera del local, **restauración probada en otra PC**, cifrado del
disco y evaluar una UPS. Con esos controles, la elección es razonable para un local con horario fijo y 3 usuarios.

### 6.3 Frontend
SPA web adaptable (elegida) frente a aplicación nativa de celular: ningún requisito pide funciones nativas (la
cámara para escanear funciona desde el navegador según RF-VEN-02, **supuesto S-ARQ-05** a confirmar con el
prototipo), y una app nativa sería un segundo producto para mantener (RNF-11).

### 6.4 Costo mensual frente al sistema actual (O5, RNF-08; red-team RT-09)
| Ítem | Costo | Estado |
|---|---|---|
| Servidor y hosting | Sin costo: PC del local (D-019) | ✔ |
| Tailscale Standard, 3 usuarios | **USD 24 por mes** | ✔ confirmado (2.1) |
| Respaldo en Google Drive | Sin costo extra | **supuesto** (volcados de pocos MB, `08` S-SEG-05; no se verificó el plan de la cuenta) |
| Electricidad de la PC servidor | — | no cotizado |
| UPS | gasto único, no mensual | no cotizado (`08`, 8) |
| Asesor IA y correo (prioridad 2) | — | no cotizados |
| **Loguisoft (referencia, S-ALT-02)** | **costo mensual actual (dato del negocio)** | ✔ dato de Agus |

**Comparación sin cotización del día:** USD 24 × cotización < costo mensual actual de Loguisoft (dato del negocio) ⇔ **cotización < cierto valor por dólar**
(con el tope de OPS-01 del repo, tope mensual definido por la dueña: < cierto valor). No se cita una cotización porque cambia todos los días:
se verifica con la del Banco Nación al contratar. Mientras el dólar esté por debajo de ese umbral, el costo
recurrente de D es menor que el de Loguisoft (O5); los ítems no cotizados quedan para el TP2.

## 7. Asesor con IA (RF-OBJ-02, prioridad 2, "a evaluar en `06`")
| Opción | A favor | En contra |
|---|---|---|
| (a) No hacerlo | Sin costo ni datos afuera | Se pierde la recomendación redactada |
| (b) Servicio de IA externo con **números agregados** (totales por categoría, márgenes, ventas del mes; **sin datos de clientes**) | Simple de integrar; calidad de redacción | Los márgenes y ventas son **información confidencial del negocio** que sale del local; costo por uso (**no cotizado**: se cotiza en el TP2); depende de internet |
| (c) Modelo de IA local en la PC del local | Los datos no salen | La PC del local probablemente no tenga capacidad para un modelo útil (**supuesto S-ARQ-06**); más mantenimiento |

**Decidido (Agus, 2026-11-06, en D-020): opción (b)**, fuera de la prioridad 1 (prioridad 2), con estas condiciones: (1) solo números agregados, nunca datos de clientes (D-006, RNF-12); (2) se
activa a pedido, no en cada carga del inicio; (3) la IA no inventa cifras: recibe los números y solo redacta (RF-OBJ-02);
(4) revisar la política de datos del proveedor antes de usarlo; (5) se puede apagar desde Configuración.
La arquitectura no cambia: sería una salida más del módulo Informes y análisis (zona 5 de 5.1).

## 8. Riesgos de arquitectura
| ID | Riesgo | Prob. | Impacto | Mitigación | Dónde |
|---|---|---|---|---|---|
| R-ARQ-01 | Se rompe la PC del local | media | alto | Respaldo diario fuera del local; restauración probada en otra PC; procedimiento escrito | `08` |
| R-ARQ-02 | Corte de luz durante una venta | media | medio | Transacción única: no queda nada a medias (F-2); evaluar UPS | `05`, `08` |
| R-ARQ-03 | Corte de internet en el local | media | medio | Fuera de alcance (RNF-06); ventas en papel (`08`, F-02); contingencia por red local en prioridad 2 (D-024) | `08` |
| R-ARQ-04 | Cae el servidor de coordinación de Tailscale | baja | bajo | La red "mostly" sigue funcionando (2.1) | — |
| R-ARQ-05 | Vence el certificado HTTPS | baja | medio | Verificar renovación al instalar (S-ARQ-02) | TP2 |
| R-ARQ-06 | Alguien activa Funnel y el sistema queda en internet | baja | alto | Prohibido en D-019; control en la lista de verificación de `08` | `08` |
| R-ARQ-07 | El proceso Node.js se cae | media | alto | Gestor de procesos que reinicia (propuesta, 6.1); aviso | TP2 |
| R-ARQ-08 | La PC está apagada a las 6:00 | alta | bajo | Recuperación al arrancar (2.2) | — |
| R-ARQ-13 | La PC está apagada al horario del respaldo (H-SEG-02) | alta | medio | Respaldo al arrancar si el último tiene más de 24 h (2.2); aviso si falla | `08` |
| R-ARQ-09 | Una sola persona mantiene todo (Agus) | alta | alto | Arquitectura simple (6.1), documentación (agente documentador, D-018), contingencia comercial (D-015) | — |
| R-ARQ-10 | Módulos acoplados con el tiempo | media | medio | Reglas 3.2; agente revisor (D-018) | TP2 |
| R-ARQ-11 | Robo o daño físico de la PC con los datos | baja | alto | Cifrado del disco y respaldo fuera del local | `08` |
| R-ARQ-12 | La PC del mostrador queda con la sesión de otra persona | alta | medio | Sesión individual que vence; cerrar sesión al terminar el turno (5.1) | `08` |

## Decisión (D-020, decidida)
Se **ratifica** la arquitectura de Agus (monolito modular React/TS + Node.js/Fastify + MySQL/Prisma, en la PC del
local con Tailscale) y se completa con lo de este documento: módulos y reglas entre módulos (3), contratos con
idempotencia y datos por rol (4), límites de confianza (5.1), revisión diaria con recuperación al arrancar (2.2) y
asesor con IA fuera de la prioridad 1 (7). Estado: `decidido (Mati+Agus)` — propuesto por Mati; **ratificado por Agus
el 2026-11-06**, que además decidió: asesor con IA opción (b), revisión diaria y contingencia por red local aceptadas, y
S-ARQ-03 confirmado (`2026-11-06_agus.md`, I-1).

## Supuestos de este documento
- **S-ARQ-01** · Sistema operativo de la PC servidor: lo define Agus.
- **S-ARQ-02** · Tailscale Serve renueva solo los certificados HTTPS (no confirmado en la documentación leída; verificar al instalar).
- **S-ARQ-03** · Quién puede registrar una baja por merma: `03` (RF-VTO-10) no lo dice. Supuesto: administración y vendedora, con el costo calculado por el servidor y oculto para la vendedora. **Confirmado por Agus el 2026-11-06** (`03` v1.14, RF-VTO-10).
- **S-ARQ-04** · Formato del archivo de liquidación de Payway: se define con un archivo real anonimizado en el TP2.
- **S-ARQ-05** · El escaneo con la cámara del celular funciona desde el navegador (como pide RF-VEN-02); a confirmar con el prototipo.
- **S-ARQ-06** · La PC del local no tiene capacidad para un modelo de IA local útil (no se relevó el equipo).

## Fuentes (consultadas el 2026-11-05)
- Tailscale, precios: https://tailscale.com/pricing
- Tailscale Serve: https://tailscale.com/docs/features/tailscale-serve
- Tailscale Funnel: https://tailscale.com/docs/features/tailscale-funnel
- Certificados HTTPS: https://tailscale.com/docs/how-to/set-up-https-certificates
- Caída del servidor de coordinación: https://tailscale.com/docs/reference/coordination-server-down
- Plano de control y de datos: https://tailscale.com/docs/concepts/control-data-planes
- MagicDNS: https://tailscale.com/docs/features/magicdns
