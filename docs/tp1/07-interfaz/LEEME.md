# 07 · Interfaz y experiencia

> Estado: **completo** · Responsable: Agus (D-011) · Versión: **v3** (2026-11-06; **v3: red-team, todas las secciones tienen pantalla** y correcciones RT-03, 13, 14, 20, 28; v2.1 del 2026-11-05, Día 7, adelantado según D-010; v1.1: solo tema claro; v1.2: panel de números del local; **v2: estilo visual nuevo e Inicio unificado**; v2.1: error por fecha de vencimiento pasada en la recepción, RF-VTO-02)
> Fuentes: `03-requisitos.md` v1.15, `04-logica.md` v1.2, `08-seguridad-validacion.md` v1.2; identidad visual y navegación del prototipo de Agus (`apps/web`, antecedente según D-003). Bitácora `2026-11-05_agus.md` (I-26).
> Formato e identidad: **D-014** (decidido, Mati+Agus). Todos los datos que se ven son **ficticios**.

## Qué tiene que responder (consigna)
Wireframes o prototipo de los recorridos centrales: pantallas, navegación, estados vacíos, errores, confirmaciones y accesibilidad básica. (Día 7) Cierre: prototipo navegable o wireframes; capturas o enlace con acceso.

## Contenido de esta carpeta
- `prototipo/indecia-prototipo.html` — **prototipo navegable**, un solo archivo; se abre con doble clic en cualquier navegador. Arriba hay un selector de pantalla (21 pantallas), un selector de **rol (dueña / vendedora / superadmin)** y el panel de notas de diseño.
- `DESIGN.md` — **especificación de diseño** (tokens, estructura, componentes y equivalencias con `apps/web/src/ui/`) para adaptar el prototipo React en el TP2.
- `capturas/` — 36 capturas (PC y celular, dueña y vendedora, estados de error, vacío y confirmación) para el PDF.
- **Enlace** (página privada publicada desde Claude Cowork): https://claude.ai/artifact/4jjqwsPqStDCp2hsifdsYJ — para que lo vean otras personas (docentes, Mati), Agus tiene que compartirlo desde el menú *Compartir* de la página.

## Identidad visual
- **Se mantiene del prototipo de Agus:** logo de Indecia, verde Indecia `#31533B`, tipografía Inter, navegación y nombres de secciones.
- **Estilo v2 (a pedido de Agus, I-30):** adaptado de una interfaz de referencia de otro sistema que Agus aportó en capturas (no se guardan en la carpeta y no se copia su marca ni sus textos). Rasgos: fondo verde muy claro con degradé suave; barra lateral **clara** con la sección activa como píldora verde oscura y contadores; tarjetas grandes y redondeadas; botones, filtros y pestañas en forma de **píldora**; tarjetas de números con ícono y botón de acceso; la tarjeta principal (Ventas de hoy) y el bloque "Qué pide atención" en verde oscuro.
- Solo tema claro (I-27).

## Navegación (prototipo pulido con el TP1)
| Sección | En el prototipo | Cambio del TP1 | Origen |
|---|---|---|---|
| Inicio | sí | + calendario de vencimientos, tareas del día y avisos (precios a confirmar, etiquetas a reimprimir, cierre de pedidos) | RF-VTO-04, RF-TAR-01, RF-PRE-07, RF-COM-17 |
| Operación | Ventas · Cobros · Caja y turnos | + **Tareas** | RF-TAR-01 |
| Compras y gastos | Compras y proveedores · Gastos y pagos | Compras suma sugerencia de compra, pedidos y pedidos programados | RF-COM-03 a 06, 16 a 18 |
| Datos | Personas · Productos y stock · Cuentas | "Personas" pasa a llamarse **Clientes y proveedores** (cambio propuesto por la IA y aceptado por Agus); el **ABM de vencimientos** se abre desde un producto, no desde la barra | RF-VTO-05 (Agus) |
| Gestión (administración y superadmin) | Reportes y Configuración "próximamente" | + **Precios a confirmar** y **Migración**; Reportes y Configuración se activan; **Usuarios y accesos solo para el superadmin** (red-team RT-14) | RF-PRE-05, RF-VTO-10, RF-VEN-10, RF-MIG-01, D-013, `08` 4.2 |

La **vendedora** ve: Inicio, Ventas, Cobros, Caja y turnos, Tareas, Compras y proveedores (sin costos ni totales), Clientes y proveedores, Productos y stock (sin costos). No ve Gastos, Cuentas ni Gestión. El **superadmin (Agus)** ve todo, incluidos Usuarios y la sección "Sistema" de Configuración.

## Pantallas y recorridos
| # | Pantalla | Dispositivo | Qué se puede probar | Cubre |
|---|---|---|---|---|
| 1 | Inicio | PC | Orden para la dueña: **Números del local** (prioridad 2: caja, cuentas y gastos → ventas → dinero a cobrar y a pagar) → **"Qué pide atención"** (todos los pendientes del día en una lista: vencimientos, freezar, pedido a cerrar, precios, etiquetas, tareas) → calendario y próximos 7 días. La vendedora no ve los números ni los precios a confirmar. **Estado vacío** | RF-VTO-04, RF-VTO-06, RF-TAR-01, RF-PRE-07, RF-COM-17, RF-PAN-01 a 03, M-02 |
| 2 | Vender (mostrador) | PC | Lector USB; advertencias de lote por vencer y de stock insuficiente **sin bloquear**; botón **"preferencias del cliente"** con indicador y tooltip (habituales, etiqueta sugerida, aptos, novedades); redondeo hacia abajo | CU-01, RF-VEN-01/05, RF-VTO-08/09, RF-CLI-04/06/07, RN-PRE-01, RN-VEN-01, M-03, M-12 |
| 3 | Cobrar | PC | Pago mixto; **vuelto**; descuento por medio que no aplica en pago mixto; aviso de límite de cuenta corriente; **cambio de precio** antes de confirmar (modal); comprobante no fiscal | CU-01/02, RF-COB-01/03, RF-CLI-09, RN-PRE-07, RN-VEN-04, M-12, M-15 |
| 4 | Vender y consultar precio | Celular | Escanear con la cámara → cobrar → medio en **3 toques**; consulta de precio con stock, etiquetas y aviso de vencimiento | RF-VEN-02, RNF-02, RF-VTO-09 |
| 5 | Recibir mercadería | Celular | Vista de la vendedora: **error por falta de fecha** que bloquea confirmar; producto *no vence*; producto **sin código de lote → lote interno** (RT-26); **costo pendiente**; sugerencia de vincular al pedido | CU-04, RF-VTO-02, RF-COM-07/08, RN-COM-04, M-06, M-11 |
| 6 | Sugerencia de compra y pedido | PC | Agrupada por proveedor; mínimo de pedido; urgentes y en espera; pedido programado con cantidad ajustada; **lista para tildar** (web) y **copiar como texto** (WhatsApp) | CU-05, RF-COM-01/03 a 06/16/18, M-07 a M-09 |
| 7 | Vencimientos de un producto | PC | Estados del lote (desconocido, próximo, vigente, para freezar → congelado); **promoción sugerida** con aviso bajo costo; freezar; **baja por merma**; la vendedora no aprueba | CU-06, RF-VTO-05/07/10/11/13/14, RN-VTO-08, M-01, M-04 |
| 8 | Caja: apertura y cierre | PC | Cobros en efectivo por persona en un solo turno; **diferencia con motivo** obligatorio; fondo que queda; traslado solo administración | CU-03, RF-CAJ-01 a 05, RN-CAJ-01, M-14 |
| 9 | Tareas | PC | Automáticas y manuales; "hecha por"; asignación opcional; **estado vacío** | RF-TAR-01/02, D-005 |
| 10 | Precios a confirmar | PC | Precio sugerido con la fórmula de D-013; aviso de **costo desactualizado** (más de 30 días); **precio manual** con margen real bajo el mínimo; etiquetas a reimprimir; **sin acceso** para la vendedora | RF-PRE-05/07/09, RN-PRE-04 a 06, M-10 |
| 11 | Productos y stock | PC | Lista con stock y vencimiento; **ajuste por conteo** con motivo (solo administración); recorrida guiada; novedad con "por qué ofrecerlo" (P2) | RF-VTO-15, RF-VTO-11, RF-NOV-01/02, M-03 |
| 12 | Clientes: ficha y consentimientos | PC | **Leyenda del art. 6**; consentimiento de mensajes y **de etiquetas** por separado; etiquetas **sensibles** marcadas; habituales solo con consentimiento; **borrar etiquetas** y **anonimizar**; proveedores; recompra (P2) | RF-CLI-01 a 11, RN-CLI-04/06, RF-REC-01, RF-MSJ-01, D-022, `08` 2.2 |
| 13 | Cobrar ventas anteriores | PC | Un cobro aplicado a **varias ventas**; **vuelto** en vez de saldo a favor; cobro parcial; anular venta (administración) | CU-02, RF-COB-01 a 03, RF-VEN-08, M-13 |
| 14 | Gastos y pagos | PC | Agenda de pagos a proveedores; gastos por rubro (gasto y pago separados); solo administración | RF-COM-09 a 12 |
| 15 | Registrar un gasto | Celular | La dueña registra un gasto o un pago desde el celular | RF-COM-13 |
| 16 | Cuentas y conciliación Payway | PC | Saldos; importar liquidación con **bruto = neto + deducciones**; asignar y acreditar sin crear ventas ni cobros | RF-PAY-01, F-4 |
| 17 | Reportes | PC | Pérdida por vencimiento (**bajas** y **ventas bajo costo**, RT-11); exportación al contador; objetivos (P2); qué dejar de pedir (P2); asesor IA (P2, solo agregados); auditoría | RF-VTO-10, RF-VEN-10, RF-OBJ-01/02, RF-COM-15, RNF-05 |
| 18 | Configuración | PC | Parámetros del negocio (administración) y del sistema (**solo superadmin**); umbral por categoría con excepción por producto; etiquetas sensibles; descuento por frecuencia (P2) | RF-VTO-03, RF-PRE-05, D-013, RF-FID-01, D-022 |
| 19 | Usuarios y mantenimiento | PC | **Solo superadmin**: usuarios (se desactivan, no se borran), respaldo y restauración trimestral, equipos de Tailscale | `08` 4.2, 7 y 8; D-019, D-023 |
| 20 | Migración desde Loguisoft | PC | Etapas; la **dueña aprueba los saldos** y el **superadmin ejecuta** (RT-14) | RF-MIG-01/02, F-3 |
| 21 | Take away (P2) | PC | Estados con reserva de stock y pago antes de retirar | RF-TKA-01 a 04, M-17 |

**Red-team (RT-04, decisión de Agus): todo tiene pantalla.** Ya no quedan secciones "fuera de los recorridos prototipados". Además se corrigieron: la etiqueta sugerida pasa a "Orgánico" y el tooltip muestra el consentimiento (RT-03); la promoción del budín figura aprobada al 15 %, la misma que cobra el mostrador (RT-13); "Usuarios" ya no aparece para la dueña (RT-14); el inicio cuenta los mismos 3 lotes que vencimientos (RT-28); la baja por merma ya no ofrece "vendido bajo costo" (RT-11).

## Estados cubiertos
- **Vacíos:** inicio sin vencimientos ni tareas; tareas sin pendientes; carrito vacío en el celular.
- **Errores:** recepción sin fecha o con fecha de vencimiento pasada (bloquea; el prototipo muestra el caso "sin fecha" y el de fecha pasada usa el mismo error en el renglón, con el texto "La fecha de vencimiento ya pasó"); cierre de caja con diferencia y sin motivo (bloquea); vendedora en una sección de administración (sin acceso).
- **Advertencias que no bloquean:** lote por vencer o vencido, stock insuficiente, límite de cuenta corriente, promoción bajo costo, costo desactualizado, margen bajo.
- **Confirmaciones:** venta confirmada con vuelto y comprobante; cambio de precio antes de confirmar; recepción confirmada; turno confirmado; baja registrada; pedido enviado.

## Accesibilidad básica
- Las advertencias y errores llevan **ícono y texto**, nunca solo color.
- **Foco visible** en todos los controles; todo se opera con teclado (el lector USB funciona como teclado).
- En el celular, los botones principales miden **al menos 44 px** de alto.
- Contraste del texto sobre el verde y sobre los fondos de aviso pensado para lectura en el mostrador; siempre en tema claro.
- Campos con etiqueta visible; los errores se anuncian (`role="alert"`).

## Decisiones de esta etapa
- **D-014 (decidido, Mati+Agus; ratificado por Mati el 2026-11-05):** prototipo HTML navegable + capturas + enlace; identidad visual tomada del prototipo.
- Se reutilizan la navegación y los componentes del prototipo (D-003) y se registran los cambios en la tabla de navegación de arriba.

## Lo que no se prototipa
- Desde la v3 todas las secciones tienen pantalla, incluida la prioridad 2 (marcada en cada pantalla): números del local, take away, objetivos, recompra, mensajes (botón de WhatsApp en la ficha), fidelización (en Configuración), novedades y asesor IA.
- No se prototipan las pantallas de error técnico (sin conexión, sesión vencida): su comportamiento está en `06` y `08`.

## Supuestos y límites
- Los textos, números y nombres son ficticios y solo sirven para mostrar el comportamiento.
- La cámara del celular se simula: el prototipo no accede a dispositivos.
- Validar con la dueña y la vendedora (pendiente): rapidez real en el mostrador y si el celular alcanza para recibir mercadería.
