# 06 · Arquitectura y componentes

> Estado: **v1.4 completo** · Responsable: Mati (D-011) · Versión: v1.4 (2026-11-06)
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
- Alternativa considerada: tarea programada del sistema operativo. Descartada como principal porque depende del
  sistema operativo de la PC (S-ARQ-01) y no resuelve sola la recuperación al arrancar.
- **El respaldo diario usa el mismo mecanismo** (`08`, H-SEG-02, propuesta de la IA aceptada por Mati): corre después
  del cierre (`08`, 7.6) y, si la PC estaba apagada, **al arrancar** se compara la fecha del último respaldo completo
  (en `EJECUCION_PROGRAMADA`) y, si tiene más de 24 h, se hace antes de la revisión diaria. **Pregunta a Agus:** ¿la PC
  servidor queda prendida de noche o se apaga al cerrar?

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

### 4.1 Convenciones (del modelo v1)
- JSON sobre HTTPS (Tailscale Serve). Fechas en ISO 8601; instantes en UTC.
- **Decimales como texto** (`"1234.50"`, `"0.250"`), nunca como número de punto flotante (v1, RNF-09).
- **El servidor calcula** precios, descuentos, totales, vuelto y saldos; lo que manda el navegador se toma solo
  como intención (RF-VEN-03).
- **Clave de idempotencia** obligatoria en las operaciones que mueven dinero o stock (encabezado
  `Idempotency-Key`): un reintento con la misma clave devuelve el mismo resultado, sin duplicar (v1, RN-VEN-02/03).
- Cada respuesta se arma **según el rol** (4.3): no es que el frontend oculte campos, es que el servidor no los manda.
- Errores:

| Código | Cuándo | Ejemplo |
|---|---|---|
| 400 | Datos mal formados | cantidad con 4 decimales en kg |
| 401 | Sin sesión | sesión vencida |
| 403 | Rol sin permiso | la vendedora intenta aprobar una promoción |
| 409 | Conflicto con el estado actual | el precio cambió desde la vista previa; turno ya confirmado; reintento con la misma clave y otro contenido |
| 422 | Regla de negocio | deuda de un cliente sin cuenta corriente; recepción sin fecha o con fecha pasada |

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
| Compras | Ver sugerencia de compra | `GET /compras/sugerencia` | A S V | — | A V sin costos ni totales en pesos (RF-COM-08) |
| Compras | Crear / enviar / cerrar pedido | `POST /pedidos`, `POST /pedidos/{id}/estado` | A S V (cerrar o cancelar desde enviado: A S) | sí | Estados de M-05 |
| Compras | **Confirmar recepción** | `POST /recepciones` | A S V | sí | Fecha obligatoria y no pasada; lote opcional, si falta se genera uno interno (RF-VTO-02); V no manda costo (RN-COM-04) |
| Compras | Registrar pago o gasto | `POST /pagos`, `POST /gastos` | A S | sí | Desde el celular también (RF-COM-13) |
| Ventas | **Vista previa de venta** | `POST /ventas/vista-previa` | A S V | — | Devuelve precios, descuentos, total y advertencias (stock, vencidos) |
| Ventas | **Confirmar venta** | `POST /ventas` | A S V | sí | Ver ejemplo 4.4 |
| Ventas | Cobrar (incluye ventas anteriores) | `POST /cobros` | A S V | sí | No supera el saldo (RF-COB-02); vuelto (RF-COB-03) |
| Ventas | Anular venta / revertir cobro | `POST /ventas/{id}/anulacion`, `POST /cobros/{id}/reversion` | A S | sí | Sin cobros vigentes para anular (M-13) |
| Ventas | Abrir, cerrar y confirmar turno | `POST /turnos`, `POST /turnos/{id}/cierre`, `.../confirmacion` | A S V (traslado a caja mayor: A S) | sí | Un turno abierto por caja (RF-CAJ-04) |
| Clientes | Buscar cliente (nombre o DNI) | `GET /clientes?q=` | A S V | — | — |
| Clientes | Preferencias del cliente | `GET /clientes/{id}/preferencias` | A S V | — | Etiquetas, habituales, aptos; **sin importes** para V (RF-CLI-07) |
| Clientes | Confirmar o rechazar etiqueta sugerida | `POST /clientes/{id}/sugerencias/{s}/decision` | A S V | — | Nunca automática (RN-CLI-01) |
| Payway | Subir liquidación | `POST /payway/liquidaciones` (archivo) | A S | sí (por identidad de liquidación) | Ver 5.2 |
| Tareas | Listar, crear, marcar hecha | `GET/POST /tareas`, `POST /tareas/{id}/hecha` | A S V | — | Registra quién y cuándo (CA-TAR-01) |
| Informes | Panel de números | `GET /panel` | A S | — | Nunca a V (RN-PAN-01) |
| Informes | Exportación para el contador | `GET /exportaciones/contador?mes=` | A S | — | Semana y medio de pago (RF-VEN-10) |
| Migración | Aprobar saldos de apertura | `POST /migraciones/aprobaciones` | A S | sí | RF-MIG-01; unificado con `08` 4.2 (RT-14) |
| Migración | Ejecutar etapa de importación | `POST /migraciones/{etapa}` | S | sí | Solo con aprobación de saldos (RF-MIG-01) |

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

### 4.4 Ejemplo: confirmar una venta (datos ficticios)
Pedido (`POST /ventas`, encabezado `Idempotency-Key: 7f3c…`):
```json
{
  "turno_id": 41,
  "cliente_id": null,
  "lineas": [
    { "sku_id": 1201, "cantidad": "2" },
    { "sku_id": 3307, "cantidad": "0.350" }
  ],
  "medios": [ { "medio": "EFECTIVO", "entregado": "6000.00" } ],
  "total_visto": "5188"
}
```
Respuesta (201):
```json
{
  "venta_id": 98112, "numero": 15433, "estado": "CONFIRMADA",
  "subtotal": "5188.810000000000000", "ajuste_redondeo": "-0.81", "total": "5188.00",
  "vuelto": "812.00",
  "advertencias": [ { "linea": 2, "tipo": "PROXIMO_A_VENCER", "lote_id": 5520 } ]
}
```
- `total_visto` es el total que vio la persona en la vista previa. Si el servidor calcula otro (cambió un
  precio), responde **409** con el total nuevo y no confirma (M-12).
- El servidor resuelve FEFO, descuentos, redondeo hacia abajo y vuelto (F-2); el navegador no manda precios ni lotes.
- Si el mismo pedido llega dos veces con la misma clave, la segunda respuesta es la misma venta, no una nueva.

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
