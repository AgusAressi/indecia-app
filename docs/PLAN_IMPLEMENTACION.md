# Plan de implementación de Indecia App

**Archivo principal de seguimiento. Actualizado: 21/11/2026.**

> **TP2 (desde el 07/11/2026):** el diseño del TP1 (`docs/tp1/`) es la fuente de verdad y manda sobre este archivo y sobre los documentos 00 a 25. La implementación sigue el plan por fases de [`changes/2026-11-tp2-fase-0/plan.md`](changes/2026-11-tp2-fase-0/plan.md) (brechas en `analisis-brechas.md`, decisiones en `dudas.md`): **Fase 1** cambios al prototipo (F1.1 a F1.6) → **Fase 2** vencimientos (F2.1 a F2.8) → **Fase 3** resto de la tanda 1 (F3.1 a F3.8). Los ítems de este archivo que el TP1 cambia figuran como **Reabierto (TP2 Fx.y)**.

| Fase TP2 | Funcionalidad | Estado |
|---|---|---|
| Fase 0 | Análisis de brechas, plan y dudas | Terminado (07/11/2026) |
| F1.1 | Redondeo del total hacia abajo (RN-VEN-01) | Terminado (07/11/2026), con presentación a 2 decimales que suma el total |
| F1.2 | Turno compartido de la caja menor, apertura con diferencia y estado en cierre | Terminado (07/11/2026), sin desplegar |
| F1.3 | Vuelto con efectivo entregado | Terminado (08/11/2026), sin desplegar |
| F1.4 | Descuento manual con tope y reglas configurables de descuento por medio | Terminado (08/11/2026), sin desplegar; S-1 aceptado por Agus (D-46) |
| F1.5 | Anular venta pagada en un paso (M-13) | Terminado (08/11/2026), sin desplegar |
| F1.6 | Ticket por email a pedido o con consentimiento | Terminado (10/11/2026), sin desplegar; consentimiento en F3.1 |
| UI-14 | Texto base a 14 px (DESIGN.md §3.2), en un PR propio después de UI-T y antes de los componentes, con capturas en escritorio y celular | Terminado (10/11/2026): tokens `--text-base` 14 px y `--text-md` 13 px en todas las reglas de texto base y secundario de 13 y 14 px, campos a 16 px en pantallas táctiles y menú lateral en 13 px; capturas en `docs/changes/2026-11-ui-texto-14/` |
| UI-T | Tokens de DESIGN.md que faltan en `theme.css` (`--radius-lg` de 14 px, que hoy vale 0,5 rem, `--radius-xl`, `--radius-2xl`, `--radius-full` y los demás que marque como nuevos); quitar el respaldo `14px` de `ui/Alert` y revisar `TextInput` | Terminado (10/11/2026, PR #21): tokens en `theme.css`, fondo y contraste mínimo 4,5:1; capturas en `docs/changes/2026-11-ui-tokens/` |
| UI-G1 | Barra lateral al estilo del prototipo (DESIGN.md §4; plan general en `docs/changes/2026-11-interfaz-prototipo/plan.md`, aprobado el 18/11/2026) | Terminado (18/11/2026): barra clara con la sección activa en píldora `ink`, prop `count` lista sin datos, "Clientes y proveedores" y "Gestión"; capturas lado a lado con el prototipo en `docs/changes/2026-11-interfaz-prototipo/g1/` |
| UI-G2 | Encabezado de módulo (DESIGN.md §3.2, §3.6 y §4) | Terminado (18/11/2026): `ModuleHeader` con antetítulo, metadato y ruta, título 28/700 en toda la app, relleno de §3.6 y antetítulos viejos en oración; capturas de todas las secciones en `docs/changes/2026-11-interfaz-prototipo/g2/` |
| UI-G3 | Botones (DESIGN.md §5) | Terminado (18/11/2026): `Button` y botones viejos en píldora, primario `ink`, peligro con borde rojo, tamaño `lg`, 38 px en PC y 44 px en el celular; capturas en `docs/changes/2026-11-interfaz-prototipo/g3/` |
| UI-G4 | Campos y etiquetas (DESIGN.md §5) | Terminado (18/11/2026): `TextInput` con error y buscador en píldora, campos viejos y `select` con el estilo nuevo (38 px; 44 en el celular), `Badge` en píldora; capturas en `docs/changes/2026-11-interfaz-prototipo/g4/` |
| UI-G5 | Tablas y superficies (DESIGN.md §5) | Terminado (18/11/2026): tablas de 18 px con encabezado `surface-2`, paneles viejos como tarjetas de 24 px, modal de 24 px, panel lateral y menús redondeados, 44 px táctiles en filas y menús del celular; capturas en `docs/changes/2026-11-interfaz-prototipo/g5/` |
| UI-G6 | Componentes nuevos, parte 1 (DESIGN.md §5) | Terminado (18/11/2026): `Card`, `KpiCard` (común y destacada), `LockNote` y `EmptyState` en `ui/`, sin estado y en el Playground; los usan los PR de pantalla; capturas en `docs/changes/2026-11-interfaz-prototipo/g6/` |
| UI-G7 | Componentes nuevos, parte 2 (DESIGN.md §5) | Terminado (18/11/2026): `AttentionList` ("Qué pide atención"), `CheckList` y `SegmentedControl` (grupo de radios con teclado, testeado), controlados y en el Playground; capturas en `docs/changes/2026-11-interfaz-prototipo/g7/` |
| UI-P1 | Inicio al estilo del prototipo (DESIGN.md §6) | Terminado (18/11/2026): encabezado con la fecha del local, tareas pendientes como "Qué pide atención" (misma carga) y bienvenida como tarjeta; números, calendario y pendientes de a uno quedan para cuando haya datos; capturas en `docs/changes/2026-11-interfaz-prototipo/p1/` |
| UI-P2 | Vender en escritorio al estilo del prototipo (DESIGN.md §6) | Terminado (18/11/2026): buscador en píldora, renglones con sus avisos y, a la derecha, cliente, total con "Cobrar $…" y fecha del comprobante; sin cambios de lógica; capturas en `docs/changes/2026-11-interfaz-prototipo/p2/` |
| UI-P3 | Cobrar al estilo del prototipo (DESIGN.md §6) | Terminado (19/11/2026): panel de cobro, revisión y ticket con las superficies nuevas, vuelto y "no alcanza" como avisos; el modal de cambio de precio queda pendiente (lógica, carril normal); capturas en `docs/changes/2026-11-interfaz-prototipo/p3/` |
| UI-P4 | Vender en el celular al estilo del prototipo (DESIGN.md §8) | Terminado (19/11/2026): renglones como tarjetas y barra fija con el total y "Cobrar" (48 px); cámara, "Consultar precio", botones − y + y grilla de medios quedan fuera (lógica); capturas en `docs/changes/2026-11-interfaz-prototipo/p4/` |
| UI-P5 | Recibir al estilo del prototipo (DESIGN.md §6, §8) | Terminado (19/11/2026): secciones y productos como tarjetas, encabezado del producto en una línea en el celular y "Confirmar recepción" grande; "costo pendiente" para la vendedora no va (Agus, 19/11/2026; queda como lo dejó F2.2); capturas en `docs/changes/2026-11-interfaz-prototipo/p5/` |
| UI-P6 | Vencimientos de un producto al estilo del prototipo (DESIGN.md §6, §8) | Terminado (20/11/2026): tabla de lotes con marco, "Dar de baja" como botón de peligro, lotes como tarjetas en el celular y formulario de baja con resumen y motivos nuevos; etiquetas del producto, freezar y corregir fecha quedan fuera (lógica); capturas en `docs/changes/2026-11-interfaz-prototipo/p6/` |
| UI-P7 | Compras al estilo del prototipo, con lo que existe hoy (DESIGN.md §6) | Terminado (20/11/2026): encabezado con `ModuleHeader`, pestañas en píldora, medios de pago como tarjetas y CSS de Compras y Gastos con tokens; la sugerencia de compra y los pedidos son de la tanda 2 (D-11; decía "F3.8" por error, corregido el 27/11); capturas en `docs/changes/2026-11-interfaz-prototipo/p7/` |
| UI-P8 | Caja al estilo del prototipo (DESIGN.md §6) | Terminado (20/11/2026): indicador de etapa en el encabezado (la etapa la decide el turno), resumen del turno como tarjetas, diferencia del cierre como aviso y CSS de Caja y Cuentas con tokens; la tabla de efectivo por persona y los movimientos del turno necesitan API; capturas en `docs/changes/2026-11-interfaz-prototipo/p8/` |
| UI-P9 | Tareas al estilo del prototipo (DESIGN.md §6) | Terminado (20/11/2026): filtro Pendientes/Hechas en píldora, tarjetas con radio xl, tareas hechas con el título tachado, "Dar de baja" como botón de peligro y estado vacío como EmptyState; se mantiene la confirmación en lugar de CheckList; "Abrir" y la prioridad quedan como preguntas; capturas en `docs/changes/2026-11-interfaz-prototipo/p9/` |
| UI-C1 | Cierre de la serie de la interfaz (DESIGN.md §11, paso 6) | Terminado (21/11/2026): recorrida final de las 15 secciones en escritorio y celular, dueña y vendedora, sin desborde ni controles táctiles de menos de 44 px; preguntas abiertas de G1 a P9 juntas para que decida Agus; Productos y stock, Ventas (listado), Cobros y Pérdida por mermas, unas 4,5 h, a decidir; pendientes técnicos como PR aparte (pestañas de Compras, `styles.css`, `commerce.css`, `verify-cash-commerce`, "Desc. %"); `DESIGN.md` al día con P5 y G6; `docs/changes/2026-11-interfaz-prototipo/c1/` |
| UI-C1D | Decisiones de Agus sobre C1 (21/11/2026) | Terminado (21/11/2026): DESIGN.md v1.4 (tablas sin sombra, foco verde de 2 px, comparar contra el prototipo HTML); etiquetas verde, amarilla y naranja a 4,5:1; borde de los campos a 3:1 con `--color-border-input`, paneles laterales incluidos; en Vender, la fecha arriba del total y "Caja · turno mañana/tarde" con corte a las 14:00 en Córdoba; la barra lateral se desplaza sola hasta el ítem activo; `docs/changes/2026-11-interfaz-prototipo/c1-decisiones/` |
| UI-VL | Vender con la disposición de Loguisoft (pedido de Agus, 21/11/2026) | Terminado (21/11/2026): datos generales (cliente, condición de venta y fecha) y carga de productos a la izquierda; detalle con el total abajo a la derecha; en escritorio entra en la pantalla sin scroll de la página, con scroll propio en el detalle (medido de 1101 a 1920 px); deja sin efecto el orden de P2; `docs/changes/2026-11-vender-loguisoft/` |
| UI-PA | Productos y stock en escritorio (PR A de 2) | Terminado (21/11/2026): acciones de cada fila en un menú "…" (mismas condiciones de permiso), tabla de 11 a 8 columnas sin perder datos y sin scroll horizontal desde 1280 px, buscador y lista en una tarjeta, `products.css` con tokens; las tarjetas del celular van en el PR B; `docs/changes/2026-11-productos-escritorio/` |
| UI-PB | Productos y stock en el celular (PR B de 2) | Terminado (21/11/2026): cada producto en una tarjeta con sus datos de a dos y el menú "…" en la esquina, sin scroll horizontal (medido a 390 y 320 px); el stock dice "1 unidad"; `docs/changes/2026-11-productos-celular/` |
| UI-C3 | Cobros, Ventas (listado) y Pérdida por mermas | Terminado (24/11/2026): pestañas de Ventas en píldora sin perder el fondo con el mouse encima, el turno de Cobros en una tarjeta con botón, los medios de pago sin `!important`, y los totales de mermas en `KpiCard`; `docs/changes/2026-11-cobros-ventas-mermas/` |
| UI-T1 | Pendientes técnicos (PR 1 de 3) | Terminado (25/11/2026): pestañas de Compras deshabilitadas en gris, "Descuento %" en el carrito (WCAG 2.5.3), focos de `--ring` al contorno de v1.4 y colores de `commerce.css` a tokens; además `.claude/settings.local.json` al `.gitignore` y la regla nueva del carril rápido en `CLAUDE.md`; `docs/changes/2026-11-pendientes-tecnicos/` |
| UI-T2 | Limpieza de `styles.css` y `commerce.css` (pendientes técnicos, PR 2 de 3) | Terminado (25/11/2026): 89 selectores de la capa `legacy` sin uso, buscados también como clases armadas con texto variable; el estilo calculado de 10.133 elementos en 56 pantallas no cambia; `docs/changes/2026-11-limpieza-styles/` |
| UI-T3 | `verify-cash-commerce` al flujo actual de Vender (pendientes técnicos, PR 3 de 3) | Terminado (25/11/2026): el paso con navegador vende desde Vender (lista, cobro en efectivo con vuelto, revisión y ticket) y se corrió de punta a punta con `playwright-core` 1.65.1 temporal y el Chrome instalado; `verify-abm-browser` y `verify-procurement-browser` quedan anotados con textos viejos; `docs/changes/2026-11-verify-cash-commerce-vender/` |
| UI-PRECIO | Vender: modal "Cambió un precio" (RN-VEN-04) | Terminado (26/11/2026): ante un 409 `QUOTE_CHANGED` (o un 400 `TENDERED_INSUFFICIENT` al confirmar) se vuelve a cotizar y, si hay diferencias, el modal muestra precio, total, vuelto o faltante y saldo; "Confirmar con el total nuevo" solo si el cobro sigue cerrando y no cambia el saldo a cuenta corriente; revisado por `revisor` y `seguridad`; `docs/changes/2026-11-cambio-de-precio/`. Un 409 sin diferencias visibles lleva un texto neutro (D-139, 26/11, `docs/changes/2026-11-409-neutro/`) |
| F3.8 · PR A | Sesión (30 min sin uso, 12 h), bloqueo del login (5/20/30, solo fallidos), auditoría de accesos (`AccessEvent`, 1 año), 403 auditados y cierre de sesiones al confirmar la caja (D-24, D-26, CP-SEG-02/05/06) | Terminado (26/11/2026); revisado por `revisor` y `seguridad`; el PR B (usuarios, personas, purga de importaciones y docs) sigue; `docs/changes/2026-11-f3-8-seguridad/` |
| F3.8 · PR B | Usuarios sin borrar, "Cerrar sesiones" y "Reiniciar contraseña" (Administración solo para vendedoras, D-140), auditoría de personas sin valores (D-20), purga de las filas crudas de importación a los 90 días, temporizador de inactividad en la web, docs | Terminado (27/11/2026); revisado por `revisor` y `seguridad`; trazabilidad CP-SEG y lista de salida en `docs/changes/2026-11-f3-8-seguridad/review-pr-b.md` |
| UI-C | Los tres contrastes pendientes de DESIGN.md: "Sin dato", "Sin código" y el texto de ejemplo de los campos | Terminado (11/11/2026): los tres en `text-3` (mínimo 5,09:1); el texto de ejemplo en cursiva con `opacity: 1`; DESIGN.md v1.3; medición y capturas en `docs/changes/2026-11-ui-contrastes/` |
| F2.1 | Tipo de vencimiento y umbrales (RF-VTO-01, RF-VTO-03, RN-VTO-02, CA-VTO-03) | Terminado (13/11/2026), sin desplegar: tipo obligatorio en el rubro y el subrubro hereda (D-85), umbral general 30 días editable (D-86), "no vence" ignora el umbral (D-87); pantalla "Vencimientos por categoría" (A S). D-9 la carga Agus en la pantalla antes de la convivencia. `changes/2026-11-vencimientos-tipos/` |
| F2.2 | Recepción según el TP1, también para la vendedora (RF-VTO-02, RF-COM-08, RN-COM-04, CA-VTO-02, CA-COM-08) | Terminado (16/11/2026), sin instalar: fecha obligatoria salvo "no vence" y nunca pasada; lote interno `INT-…`; la vendedora recibe sin costo y ve solo lo suyo de hoy; costo opcional para A y S y "Cargar costo" pendiente (D-14, D-89 a D-93). Pendiente D-92 (corregir un costo cargado) antes de la tanda 2. `changes/2026-11-recepcion-vencimientos/` |
| F2.3 | Stock por lote y FEFO (RF-VTO-08/09, RN-VTO-01/03, RF-VEN-05, CA-VTO-08) | Terminado (16/11/2026), sin instalar: FEFO con sin fecha primero, faltante sin lote, advertencias, anulación al mismo lote (no reactiva un lote dado de baja), apertura desde el conteo (`openStock`, la usa F3.7), control de consistencia en los verify (D-102 a D-106; D-106 pendiente de ok). `changes/2026-11-stock-lotes-fefo/` |
| F2.4 | Tareas y revisión diaria (RF-TAR-01, RF-VTO-06, CA-VTO-06, CA-TAR-01) | Terminado (16/11/2026), sin instalar: lista compartida (los tres roles crean y marcan hechas; no se reabre), revisión diaria con chequeo cada 15 minutos y ejecución caída a los 15 minutos (D-114, D-115), una tarea por día con los lotes por vencer o vencidos sin avisar. Además D-112 (aviso de faltante con apertura o lote recibido). `changes/2026-11-tareas-revision-diaria/` |
| F2.6 | Baja por merma, informe y ajuste por conteo (RF-VTO-10, RF-VTO-15, CA-VTO-10, CA-VTO-15, CP-SEG-01) | Terminado (17/11/2026), sin instalar: baja por lote para los tres roles (la vendedora sin costo; D-122), costo puesto por el servidor o pendiente (D-16), anulación con movimiento compensatorio (A S), informe mensual de pérdida, "Control de stock" con los faltantes sin lote (D-113) y ajuste por conteo de un producto, un lote o hasta 100 productos (D-17, A S). Además D-121. Pendientes de Agus: D-124 a D-130. `changes/2026-11-bajas-ajustes/` |
| F2.5, F2.7 y F2.8 | Vencimientos: ABM y calendario, recorrida, promociones | Pendiente (tanda 2, D-027) |
| F3.1 · tarea | La auditoría `person.contacts.updated` (`apps/api/src/people.ts`) guarda correo, teléfono y documento completos, antes y después: revisarla junto con la anonimización (CP-SEG-12, D-022). Detectado por `seguridad` en F1.6 | Pendiente (decisión de Agus, 10/11/2026); **pasa a F3.8 PR B** (decisión 4 del plan de F3.8, Agus 26/11): la auditoría deja de guardar valores; la anonimización sigue en F3.1 **Hecho (27/11, F3.8 PR B).** |
| F3.1 PR A | Clientes: ficha, cuenta corriente (habilitar, suspender, límite que avisa), consentimiento de mensajes, DNI único y búsqueda por DNI, alta básica de la vendedora con datos enmascarados (RF-CLI-05, 08 a 11; RN-CLI-04; CA-CLI-09; D-141, D-142) | Terminado (01/12/2026), sin desplegar; lista de salida en `changes/2026-11-f3-1-clientes/review.md`. |
| F3.1 PR B | Anonimización de clientes: `POST /people/{id}/anonymize` (A S), rechazo con deuda, saldo a favor, proveedor o usuario; limpieza de las copias (ticket, cola de correo, respuesta idempotente, histórico, filas crudas) sin tocar la auditoría; después no se edita ni se vende (CP-SEG-12 y 13; `08` 2.2; D-32, D-143) | Terminado (01/12/2026), sin desplegar; ver `changes/2026-11-f3-1-clientes/review-pr-b.md` |
| F3.1 · pendiente | Anonimizar un cliente dado de baja: la API lo permite, pero `/people` no muestra a los borrados, así que no hay camino en la pantalla (D-143, Agus 01/12) | Pendiente |
| F3.7 PR A | Apertura de la convivencia por CLI (`opening:template`, `opening:preview`, `opening:apply`): stock (conteo de la dueña) y saldos de clientes en una sola transacción con un solo corte (D-107), acta determinista firmada por la dueña y aplicada solo con su SHA-256, rechazo con movimientos o cobrables previos (D-108), `--real` con la base `indecia` local, frase y contraseña del Superadmin (RF-MIG-01; D-144) | Terminado (01/12/2026), sin desplegar; ver `changes/2026-12-f3-7-migracion/review.md`. Preguntas abiertas para Agus en el review |
| F3.7 · respaldo | Respaldo cifrado: tarea de Windows, Drive y restauración de prueba (paso 4 del orden; D-80, D-144) | Terminado (02/12/2026), sin instalar (D-146): `respaldo.mjs`, `restaurar.mjs`, `instalar-respaldo.ps1`, `GET /system/backup/status` y aviso en el inicio de A y S. Guía en `operacion/respaldo.md`; la instala Agus, con la primera restauración de prueba **antes del primer `--apply` real**. Ver `changes/2026-12-respaldo-cifrado/review.md` |
| F3.7 PR B | Apertura del corte: proveedores (`SupplierOpening`), cuentas en lote y Payway (PAY-05), con su acta (D-144) | Plan con las decisiones de Agus (D-148) y sus respuestas del 04/12 (D-151): Payway con dos reportes, proveedores con un saldo por proveedor, todo en pesos, cuentas de la convivencia con `active = false`, el corte dentro de `opening:*`. Las cuatro preguntas respondidas el 09/12 (D-152): la deuda vence en la fecha del corte; un estado desconocido de Payway, un saldo negativo de proveedor o un `TID` repetido frenan el corte. Falta el ok del plan; arranca después de la demo y la función con IA. `changes/2026-12-f3-7-migracion/plan-pr-b.md` |
| F3.1 a F3.8 | Clientes, etiquetas de preferencia, listas, producto–proveedor y etiquetas A4, exportación al contador, celular, migración, seguridad | Pendiente; F3.8 terminado (PR A #69 y PR B), salvo la lista de salida de `review-pr-b.md` |
| QA-PROC | `scripts/verify-procurement-browser.mjs` al flujo de F2.2 (la recepción pasó a "Recibir mercadería") | Pendiente. Carril normal, con plan. ~~**Va después de F3.7 y antes del inicio de la convivencia** (Agus, 26/11/2026)~~ **Orden del 09/12 (D-152): primero de los cuatro pendientes, después de la demo y la función con IA, antes de MIG-11 y del PR B de F3.7**: GO-01 exige correr los tres scripts de navegador antes del corte (Agus, 25/11/2026). El plan cubre: recepción por "Recibir mercadería" como vendedora (sin costo) y como administración (con costo); costo pendiente y "Cargar costo"; vincular la recepción a un documento, también más allá del documento 100; pago, reversión y anulaciones, incluido el 409 `RECEIPT_HAS_WRITE_OFFS` de D-127. Hoy el script falla igual en `main` (no está en el CI) |

Este plan reúne alcance, estado, dependencias y condiciones para empezar a trabajar en el local. Los documentos numerados conservan el detalle y la historia de cada decisión; si contienen preguntas antiguas, prevalecen las decisiones confirmadas aquí o una actualización posterior explícita.

Objetivo de puesta en marcha: ~~**1 de diciembre de 2026**~~ **sin fecha fija (D-027, 13/11/2026):** Indecia arranca cuando esté terminado, primero **en convivencia con Loguisoft** (Loguisoft sigue oficial; Indecia se carga con la importación diaria MIG-11) y el corte se hace después de una semana completa sin diferencias en caja y stock. Alcance para el corte: opción B del [cruce de alcance](changes/2026-11-cruce-alcance/cruce.md), sujeto a las pruebas y conciliaciones de este plan. Una sucursal y un depósito en Morteros, Córdoba; ARS; tres personas concurrentes, computadora y celular; aplicación online. Presupuesto recurrente máximo: **tope mensual definido por la dueña**. Las 12 horas semanales de Agustín son una estimación flexible, no una capacidad fija ni garantía de fecha.

## Cómo usar y actualizar este archivo

- **Terminado:** implementado y con evidencia de verificación. No equivale a estar desplegado en producción ni reemplaza aprobación operativa.
- **Parcial:** hay una base, importación o parte del circuito; falta trabajo indicado.
- **En curso:** es el bloque de construcción actual; no debe presentarse como terminado.
- **Pendiente:** todavía no está implementado o verificado.
- **Pospuesto:** se decidió dejarlo para después de la primera versión, conservándolo en el plan.
- **Fuera de alcance inicial:** exclusión solicitada; cualquier incorporación requiere revisar alcance.

Prioridades: **P0** indispensable para reemplazar Loguisoft con seguridad; **P1** alcance requerido que debe planificarse para el lanzamiento o acordarse explícitamente si cambia; **P2** mejora posterior. No desplazar silenciosamente un requisito por falta de tiempo. Cada entrega debe actualizar su estado, evidencia, decisiones pendientes y la próxima acción. Mantener los IDs aunque cambie el orden.

Responsables: Agustín desarrolla y verifica; la dueña valida el circuito del negocio y aprueba saldos/datos; la vendedora participa en pruebas del turno y de permisos de vendedor. El trabajo multiagente se divide por archivos y contratos, con integración y pruebas completas antes de cerrar una etapa.

## Estado actual

| Área | Estado | Evidencia y límite |
|---|---|---|
| Base React/TypeScript, Node/Fastify, Prisma/MySQL | Terminado | Compila, entorno de desarrollo e instalación local verificados. No hay despliegue de producción. |
| Login, sesiones, cambio de contraseña, tres roles y gestión de usuarios | Terminado | Pruebas y navegador; el usuario creó sus tres cuentas en su computadora. Recuperación de contraseña y MFA aún pendientes. |
| Personas | Parcial | 285 personas importadas y confirmadas por el usuario; consulta, búsqueda y email funcionan. ABM operativo implementado; datos fiscales ampliados, listas y estado de cuenta completo pendientes. |
| Perfiles de personas | Terminado | 232 clientes, 139 proveedores, 86 con ambos; cinco alias de origen conservados. Ninguna persona importada crea un usuario de acceso. |
| Catálogo | Parcial | 2.044 productos/SKU importados. Consulta y edición manual de barras disponibles; ABM operativo implementado; faltan variantes/rubros, etiquetas y conciliación física de stock. |
| Clasificación unidad/granel | Terminado | 192 Granel (kg), 1.852 Unidad; coincidencia por ID/código y cantidades intactas. |
| Barras del catálogo inicial | Terminado | Se conservaron 1.415 códigos; los diez productos con códigos compartidos quedaron vacíos. Los duplicados de descripción permanecen separados. |
| Inventario operativo | Parcial | Las ventas descuentan stock mediante movimientos; el saldo provisional suma **stock de origen** y movimientos. La importación no creó movimientos de apertura. Quedan 177 productos Unidad con saldo fraccionado, 221 saldos negativos y 245 cantidades con más de tres decimales. |
| Cuentas, turnos, ventas y cobros | Parcial | Primera versión implementada y probada con MySQL y Chromium; correcciones auditadas e historial básico implementados; falta validación operativa de la dueña y consultas/comprobantes ampliados. Ver [guía](23-cuentas-turnos-ventas-cobros.md) y [correcciones](24-abm-y-correcciones.md). |
| Compras, recepciones, proveedores y gastos/pagos | Terminado técnico | Documentos, ingresos de mercadería, agenda, cuenta corriente y pagos/correcciones probados con datos sintéticos. Aceptación operativa pendiente; guía 25. |
| Saldos, deuda, histórico y liquidaciones reales | Pendiente | Se analizaron muestras; no se migraron saldos ni historial financiero. |
| Identidad visual definitiva | Pendiente | El usuario pidió un plan aparte con logo, tipografía, colores y referencias de otros CRM. La interfaz actual es provisional. |

Los datos y procesos de la computadora de Agustín son independientes de los de la nube. Subir código a GitHub no importa datos ni publica la aplicación en Internet. Los archivos originales, datos personales, costos por producto, liquidaciones, credenciales y respaldos deben permanecer fuera de Git.

## Orden de ejecución

1. **Ahora:** validar operativamente cuentas → turnos → venta/cobros y compra → recepción → pago/gasto; completar observaciones con la dueña y la vendedora.
2. **Siguiente construcción P0:** conciliación Payway/BICA, consultas detalladas de movimientos y conciliación de inventario/aperturas. Compras/proveedores/gastos ya cuentan con primera implementación técnica; falta aceptación operativa y datos reales.
3. **Luego:** listas y promociones configurables, vencimientos, etiquetas e informes; pueden desarrollarse en paralelo donde sus contratos ya estén estables.
4. **En paralelo, con plan propio:** identidad visual y experiencia de uso; infraestructura y respaldo; preparación/ensayo de migración.
5. **Antes del corte:** pruebas del negocio, conciliación de saldos y stock, restauración y ensayo de puesta en marcha.
6. **Después del lanzamiento:** funciones pospuestas y mejoras aprobadas, sin perder trazabilidad histórica.

Las promociones avanzadas **siguen solicitadas**: no se consideran pospuestas. Las campañas concretas se crearán desde la aplicación; no hace falta definirlas ahora para construir el módulo.

## 1. Base, acceso y configuración de empresa

Dependencia para todos los módulos. Cierre: acceso individual, permisos comprobados en servidor y configuración de empresa consistente.

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| BASE-01 | Entorno reproducible, migraciones, instalación local y código versionado | P0 | Terminado |
| BASE-02 | Autenticación, logout, cambio inicial/voluntario de contraseña y revocación | P0 | Terminado |
| BASE-03 | Superadmin configura; administrador accede a gestión financiera; vendedor limitado | P0 | Terminado en los módulos existentes; ampliar pruebas en cada módulo nuevo |
| BASE-04 | Administración de cuentas de usuario, activación, roles y protección del superadmin | P0 | Terminado |
| BASE-05 | Datos de empresa, zona horaria comercial, moneda y configuración global auditada | P0 | Parcial: ARS/zona en diseño; interfaz/configuración pendientes |
| BASE-06 | Recuperación segura de contraseña y procedimiento de pérdida de acceso | P1 | Pendiente |
| BASE-07 | Evaluar MFA para privilegiados y administración de sesiones abiertas | P2 | Pendiente |
| BASE-08 | Revisar auditoría, mensajes de error, límites de intentos y registros sin secretos | P0 | Parcial: autenticación lista; ampliar a dinero y mercadería |

## 2. Personas y relaciones comerciales

Depende de acceso. Cierre: una identidad de persona puede tener varios perfiles, sin mezclar contacto con usuario de acceso ni cliente con proveedor en sus saldos.

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| PER-01 | Importación aprobada, correspondencias externas, cinco duplicados resueltos e idempotencia | P0 | Terminado |
| PER-02 | Listado, búsqueda, perfiles y edición de email | P0 | Terminado |
| PER-03 | Crear/editar persona y contactos completos; documentos y datos fiscales con revisión | P1 | Parcial; ABM de identidad/contacto operativo implementado; datos fiscales ampliados pendientes |
| PER-04 | Alta/baja operativa y autorización individual de cuenta corriente | P0 | Parcial: dato/importación existente; interfaz y validación en venta pendientes |
| PER-05 | Asignar lista de precios a cliente | P1 | Pendiente; importados sin lista confirmada |
| PER-06 | Cuenta corriente de cliente: movimientos, deuda, cobros y saldo a fecha | P0 | Parcial; ventas/deudas/cobros por API y cobros en pantalla; falta estado de cuenta completo |
| PER-07 | Cuenta corriente de proveedor, vencimientos y pagos | P0 | Parcial; documentos, agenda, pagos y cuenta corriente operativos; aperturas/histórico reales pendientes |
| PER-08 | Email marketing: preferencias, campañas, bajas y evaluación de integración | P2 | Pendiente; solo email de contacto disponible, sin suscripciones automáticas |

## 3. Catálogo, inventario y etiquetas

Depende de maestros. Cierre: el stock operativo puede explicarse desde apertura y movimientos, sin volver a descontar ventas históricas importadas.

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| PROD-01 | Catálogo, rubros/subrubros por ruta, marcas y referencias originales | P0 | Terminado en importación/consulta |
| PROD-02 | Clasificación por archivo aprobado: 192 kg y 1.852 unidades | P0 | Terminado |
| PROD-03 | Consulta y edición manual de barras con unicidad, sin sobrescribir en reimportación | P0 | Terminado |
| PROD-04 | Crear/editar producto, variantes, rubros/subrubros, marca, precios y estado | P1 | Parcial; ABM de código/nombre/marca/modalidad/precio/estado listo; variantes y gestión de rubros pendientes |
| PROD-05 | Generar códigos internos con control de colisión y probar lector | P1 | Pendiente; no presentarlos como certificación GS1 |
| INV-01 | Conciliar saldos heredados: negativos, unidades fraccionadas y precisión de kg | P0 | Pendiente; no redondear ni convertir sin regla aprobada |
| INV-02 | Definir y crear apertura de inventario operativo con fecha/corte y aprobación | P0 | Mecanismo listo en TP2 F2.3 (`openStock`: desde el conteo de la dueña, idempotente; desde la apertura `sourceStock` deja de sumarse, D-102/D-103). Carga real en F3.7 |
| INV-03 | Movimientos por venta, recepción y ajuste, con idempotencia y concurrencia | P0 | Parcial; venta y recepción idempotentes, correcciones compensatorias; TP2 F2.6 suma la baja por merma y el ajuste por conteo (idempotentes, con el SKU bloqueado). Apertura conciliada pendiente (F3.7) |
| INV-04 | Mantener política inicial que permite stock negativo; activar bloqueo cuando se concilie | P0 | Confirmado en negocio; implementación pendiente |
| INV-05 | Lotes, fecha de vencimiento y cantidad por lote en recepciones | P1 | Reabierto (TP2 F2.2): fecha obligatoria salvo *no vence*, no pasada; lote opcional con lote interno (RF-VTO-02) |
| INV-06 | Existencias actuales sin vencimiento: estado desconocido y carga manual progresiva | P1 | Pendiente; no fabricar fechas |
| INV-07 | Consulta/alertas de próximos vencimientos y base para promociones | P1 | Pendiente |
| INV-08 | Definir selección física de lote, propuesta FEFO y reglas de vencido/desconocido | P1 | Terminado en TP2 F2.3 (16/11/2026): FEFO automático, sin fecha primero, vencidos con advertencia |
| ETQ-01 | Obtener/revisar artefacto actual de etiquetas A4 y formatos de hoja | P1 | Pendiente |
| ETQ-02 | Impresión A4, barras, precio por 100 g para granel y pruebas de tamaño/lector | P1 | Pendiente; precio del sistema por kg |

## 4. Bloque actual: cuentas y turnos de caja

Depende de acceso. Precede a ventas/cobros. Cierre: cada saldo y movimiento tiene origen y autor; el vendedor opera su turno sin recibir saldos de bancos, caja mayor o pendientes globales.

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| CTA-01 | Configurar caja menor, caja mayor, MP, BICA y pendientes Payway | P0 | Terminado; configuración explícita por superadmin; no crea cuentas reales automáticamente |
| CTA-02 | Registrar aperturas/saldos con fecha y conciliación; no inventar saldos reales | P0 | Parcial; apertura explícita con fecha implementada; conciliación y carga real pendientes |
| CTA-03 | Transferencias entre cajas y bancos como dos efectos vinculados, sin venta/gasto ficticio | P0 | Terminado; dos movimientos vinculados, permisos y reintentos probados |
| CTA-04 | Consultar cuentas/movimientos y limitar información sensible por rol | P0 | Parcial; saldos protegidos y opciones sin saldos para vendedor; consulta detallada de movimientos pendiente |
| TUR-01 | Abrir turno con responsable y fondo real; impedir aperturas incompatibles | P0 | Terminado (TP2 F1.2): un solo turno en la caja menor en el que vende cualquiera; apertura con diferencia y motivo; cierre en dos pasos (RF-CAJ-04/05, M-14) |
| TUR-02 | Movimientos de efectivo del turno y efectivo esperado | P0 | Terminado; efectivo esperado incluye cobros, transferencias y diferencias |
| TUR-03 | Cerrar contando solo efectivo, registrar diferencias con motivo y conservar fondo variable | P0 | Terminado; diferencias con motivo permitidas a ambas en su turno |
| TUR-04 | Traspaso manual a caja mayor y entrega/recepción de fondo entre turnos | P0 | Terminado; cierre con retiro explícito solo administración/superadmin y apertura siguiente por fondo retenido |
| TUR-05 | Confirmación inmutable para vendedor; correcciones privilegiadas auditadas | P0 | Terminado; cierre original inmutable y corrección compensatoria en turno actual con auditoría |
| TUR-06 | Reintentos/doble clic, concurrencia de cierre/cobro y comprobante/resumen de turno | P0 | Parcial; reintentos y concurrencia probados, resumen actual disponible; comprobante imprimible pendiente |

Reglas confirmadas: la dueña y la vendedora comparten la misma caja física. Ambas pueden registrar diferencias con motivo al cerrar su propio turno. Los retiros a caja mayor corresponden a la dueña/administración y al superadmin, no al vendedor. EFECTIVO de la hoja representa **caja mayor**; no es fondo de caja menor. Cuentas activas: **MP y BICA**; BNA se conserva histórica, no se activa por defecto. MP recibe transferencias. Payway recibe débito/crédito/QR y acredita en BICA. Abrir un turno no genera un ingreso comercial nuevo.

Aceptación del bloque: abrir → registrar movimientos → contar → explicar diferencia autorizada → transferir excedente → retener fondo → confirmar. Después, vendedor no edita el turno; una transferencia se registra una sola vez aunque se reintente. La dueña aprueba un turno realista de mañana y otro de tarde antes de considerar listo el circuito.

## 5. Bloque actual: venta y cobros

Depende de cuentas/turnos, catálogo clasificado y criterio de inventario. Cierre: venta, stock y cobro se confirman de forma consistente y cada deuda pendiente puede explicarse.

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| VTA-01 | Carrito por búsqueda/lector, unidades enteras y kg manual con tres decimales | P0 | Parcial; búsqueda, carrito, unidad entera y kg con tres decimales implementados; prueba de lector físico pendiente |
| VTA-02 | Precio calculado en servidor, instantáneas históricas y total a pesos enteros | P0 | Terminado (TP2 F1.1): redondeo una vez, siempre hacia abajo (RN-VEN-01) |
| VTA-03 | Cliente o consumidor final; impedir deuda si cuenta corriente no habilitada | P0 | Terminado; deuda solo para cliente habilitado |
| VTA-04 | Confirmar venta y movimientos de stock una sola vez, tolerando reintentos | P0 | Terminado; transacción e idempotencia probadas con MySQL |
| VTA-05 | Ventas del día del vendedor y ventas completas para administrador/superadmin | P0 | Parcial; API limita vendedor a sus ventas del día; pantalla de consulta histórica pendiente |
| VTA-06 | Recuperar venta anterior únicamente para cobrar con datos mínimos autorizados | P0 | Terminado; búsqueda mínima de deuda para cobro, sin abrir historial sensible |
| COB-01 | Cobro inmediato/parcial y varios cobros por venta | P0 | Terminado; cobros parciales y múltiples probados |
| COB-02 | Efectivo, transferencia, débito, crédito y QR; combinación de medios | P0 | Terminado; medios combinados, tarjetas/QR a pendiente Payway |
| COB-03 | Un cobro aplicado a varias ventas del mismo cliente, sin duplicar ingreso | P0 | Terminado; aplicaciones a varias deudas del mismo cliente |
| COB-04 | Control de aplicaciones concurrentes, saldos y sobreaplicación | P0 | Terminado; carrera concurrente y sobreaplicación verificadas |
| COB-05 | Anticipos/sobrantes y saldos a favor | P2 | Pospuesto: primera versión sin anticipos/sobrantes; rechazar sobreaplicaciones, no descartar dinero implícitamente |
| COB-06 | Referencias y estados de verificación de pagos externos | P0 | Parcial; referencia y pendiente Payway registrados; verificación externa/conciliación pendiente |
| VTA-07 | Corrección mínima de errores de venta/cobro mediante operaciones auditadas | P0 | Terminado (TP2 F1.5): anular una venta pagada en un paso (M-13); el cobro de consumidor final se corrige anulando la venta |

Aceptación: probar venta por unidad y granel, descuento elegible, pago mixto, deuda habilitada, cobro parcial y cancelación de varias ventas; desconectar/reintentar sin duplicados; cobrar una venta anterior sin editar su turno cerrado; tres sesiones concurrentes sin perder movimientos. Si falla una escritura, no dejar venta/cobro/stock parcialmente confirmados.

## 6. Listas de precios, descuentos y promociones

Depende de catálogo/clientes y motor de cálculo de venta. **Alcance solicitado para la aplicación, no pospuesto.**

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| PRE-01 | Listas con descuento/recargo, vigencia, asignación a clientes y estados activos | P1 | Pendiente; captura analizada, sin asignaciones importadas |
| PRE-02 | Mayor descuento elegible por renglón, sin acumulación | P0 | Parcial; mayor de lista/manual/efectivo implementado por renglón; integrar promociones avanzadas |
| PRE-03 | Descuento especial/manual por venta y permisos/límites auditados | P1 | Terminado (TP2 F1.4): tope configurable para la vendedora (15 %, D-40) y motivo obligatorio (RF-PRE-04) |
| PRE-04 | Promociones configurables por días, vigencia y productos/categorías | P1 | Pendiente; campañas se cargarán desde la app |
| PRE-05 | Resolver superposición, empates, recargos y descuento por medio en pago mixto | P0 | Reabierto (TP2 F1.4): reglas configurables por día, % y monto mínimo para efectivo/transferencia (D-5 de la Fase 0); recargos pendientes (F3.3) |
| PRE-06 | Vista previa del precio final y explicación del ajuste aplicado | P1 | Parcial; vista previa y origen de descuento disponibles; ampliar a promociones avanzadas |

Aceptación: una regla fuera de alcance no compite aunque su porcentaje sea mayor; no se acumulan descuentos; cambios de reglas no alteran ventas anteriores; un recargo al cliente no se confunde con comisión Payway.

## 7. Compras, proveedores, gastos y pagos

Depende de personas, inventario y cuentas. **Primera implementación técnica disponible; validación operativa pendiente.**

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| COMP-01 | Registrar documento/deuda de proveedor con monto y vencimiento | P0 | Terminado; documento con referencia única, total y vencimiento; sin efecto en stock/caja |
| COMP-02 | Agenda de pagos y consulta de cuenta corriente proveedor | P0 | Terminado; agenda de vencimientos y cuenta corriente paginada con saldo efectivo |
| COMP-03 | Recepción manual por productos, cantidades, costos, lote y vencimiento | P0 | Reabierto (TP2 F2.2): la vendedora recibe sin costo (pendiente de costo); fecha obligatoria y no pasada (RF-COM-08, RF-VTO-02) |
| COMP-04 | Vincular recepción y documento sin duplicar ingreso de stock o deuda | P0 | Terminado; vínculo posterior auditado sin volver a crear deuda ni stock |
| COMP-05 | Pagos parciales/combinados y aplicación a obligaciones de proveedor | P0 | Terminado; pagos parciales/combinados y multideuda, con concurrencia e idempotencia |
| GAS-01 | Rubros/subrubros de gastos y registro de gasto | P1 | Terminado; rubros/subrubros y gastos devengados, con contraparte opcional |
| GAS-02 | Pago de gasto, vencimiento, cuenta de origen y comprobante/referencia | P1 | Parcial; pago, vencimiento, cuentas y referencias implementados; comprobante imprimible/adjuntos pendientes |
| GAS-03 | Distinguir gasto, compra, pago, transferencia y retiro de efectivo | P0 | Terminado; movimientos y orígenes diferenciados en API/libro de cuentas |
| GAS-04 | Correcciones auditadas y permisos sobre obligaciones/pagos | P0 | Terminado; correcciones compensatorias, motivos y permisos administrativos |

Aceptación: una compra puede generar deuda y una recepción física vinculada; recibir no vuelve a crear deuda y pagar no vuelve a crear gasto. Los totales pendientes se concilian por proveedor/documento. El retiro de banco a caja no aumenta ventas ni gastos.

## 8. Tarjetas, QR y conciliación bancaria

Depende de cuentas/cobros. Se prepara el mecanismo ahora; los pendientes reales de apertura se migran el día anterior al uso en el local.

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| PAY-01 | Comisiones y plazos con vigencia por Payway: débito, crédito/cuotas y QR | P0 | Pendiente; no generalizar las dos muestras recibidas. **PAY-01 a 04: tanda 2 (D-027)** |
| PAY-02 | Separar bruto, arancel, IVA/retenciones/otros conceptos y neto | P0 | Pendiente |
| PAY-03 | Liquidaciones y acreditación en BICA que cancela pendiente, sin nueva venta/cobro | P0 | Pendiente |
| PAY-04 | Importación/registro repetible y conciliación con detalle y extracto bancario | P0 | Pendiente |
| PAY-05 | Apertura de pendientes heredados sin ventas ficticias | P0 | Pendiente de implementación/ensayo; datos reales en víspera |
| PAY-06 | Incidencias de diferencias, acreditaciones parciales y referencias faltantes | P1 | Pendiente |

Aceptación: bruto = neto + deducciones con ajustes explícitos; conservar centavos bancarios; no deduplicar solo por fecha/importe. Extracto confirma acreditación real. No considerar autorizado un descuento o una tasa porque apareció una sola vez en una muestra.

## 9. Dashboards, objetivos y exportación

Depende de datos transaccionales confiables. Primero definir métricas y fecha comercial; no construir gráficos con saldos duplicados o confundir cobros con ventas.

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| REP-01 | Ventas del mes, comparación mes anterior y avance/faltante de objetivo | P1 | Pendiente |
| REP-02 | Gastos del mes, comparación y objetivo/presupuesto | P1 | Pendiente |
| REP-03 | Productos: stock, movimiento, rotación y vencimientos según datos disponibles | P1 | Pendiente |
| REP-04 | Definir períodos comparables, devoluciones/correcciones y objetivo mensual editable | P1 | Pendiente |
| REP-05 | Reportes/exportaciones con los mismos permisos que la API | P0 | Pendiente |
| REP-06 | Proyección y recomendaciones para el mes siguiente | P2 | Pendiente; decidir método/evidencia antes de presentarlas como predicción |

Aceptación: cada cifra puede rastrearse a sus operaciones y compararse contra reporte de control. El vendedor no obtiene costos, saldos o historial general mediante gráficos/exportaciones.

## 10. Identidad visual y experiencia de uso (plan aparte)

Puede avanzar con prototipos mientras se estabilizan los contratos funcionales. No cambiar reglas financieras por decisiones de diseño.

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| UX-01 | Reunir logo, tipografías, colores y CRM de referencia | P1 | Pendiente |
| UX-02 | Definir navegación por rol, componentes y estados de pantalla | P1 | Parcial: base provisional disponible |
| UX-03 | Prototipar y validar mostrador: rapidez, búsqueda/lector, teclado y pagos | P0 | Pendiente de prueba operativa |
| UX-04 | Diseño definitivo responsive, accesibilidad y mensajes útiles | P1 | Pendiente |
| UX-05 | Validación con la dueña y la vendedora en computadora/celular | P0 | Parcial: pruebas técnicas; aprobación de circuitos nuevos pendiente |

## 11. Migración, integridad y conservación del histórico

La regla de trabajo se mantiene: analizar fuente → propuesta/mapeo → aprobación → dry-run → importación → conciliación. No subir originales a Git ni inferir identidades por nombre.

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| MIG-01 | Maestros de personas/productos y correspondencias de origen | P0 | Terminado para archivos aprobados |
| MIG-02 | Inventario de exportaciones de casi dos años, cobertura y formatos | P0 | Parcial; muestras no demuestran histórico completo |
| MIG-03 | Resolver seis códigos vendidos ausentes del catálogo y referencias de perfiles descartados | P0 | Pendiente antes del histórico afectado |
| MIG-04 | Mapear e importar ventas/cobros, compras/pagos y relaciones, sin doble contabilización | P0 | Pendiente; **antes del corte**, durante la convivencia, y si entra en diciembre, mejor (D-79 de dudas). No duplicar lo que ya importó MIG-11 (D-78 de dudas). **Condición (D-143, Agus 01/12):** el importador del historial respeta a los clientes anonimizados: no vuelve a cargar sus nombres (ni en `HistoricalSale.customerName` ni en las filas crudas) |
| MIG-05 | Google Sheets: analizar estructura, clasificar entradas/salidas y relacionar acreditaciones | P0 | Parcial: XLSX analizado; integración/importador y conciliación pendientes; **antes del corte**, si se puede en diciembre (D-79 de dudas) |
| MIG-06 | Decidir conexión Google Sheets/Drive o exportación final; evitar copiar credenciales | P1 | Pendiente; herramientas de conexión no disponibles en las sesiones anteriores |
| MIG-07 | Conciliar aperturas de clientes, proveedores, cuentas, stock y Payway por separado | P0 | Pendiente; no se migraron esos saldos todavía |
| MIG-08 | Ensayar importación completa, repetición y reporte de rechazos/incidencias | P0 | Parcial: maestros repetibles; transacciones pendientes |
| MIG-09 | Definir acceso/retención de Loguisoft tras baja y conservar originales recuperables | P0 | Pendiente |
| MIG-10 | Corte, delta posterior y plan de vuelta sin pérdida/doble escritura | P0 | Pendiente; con la convivencia, el corte es dejar Loguisoft después de una semana sin diferencias (D-64 de dudas) |
| MIG-11 | **Importación diaria desde Loguisoft durante la convivencia** (D-61 a D-63 de dudas): ventas del día con renglones y cobros, incluidos los cobros a cuenta; idempotente por origen y número de Loguisoft; por la misma lógica de dominio que una venta (stock, lotes, caja), sin inserciones directas; conserva el número de Loguisoft y no consume el punto 0002; dry-run con informe de rechazos; la corre Agus al final del día. Comparación semanal de caja y stock. **Regla de la convivencia (D-148, punto 6):** en Indecia solo se cargan recepciones (con F2.2, D-94) y bajas por merma (D-122), y las dos se cargan también en Loguisoft; en Indecia no se cargan documentos de compra, gastos ni pagos (si los hay, la apertura del corte se rechaza) | P0 | Pendiente. Muestras ficticias en `changes/2026-11-importacion-diaria/` (detalles y cobros del día). **D-70 a D-77 con datos** (D-151, 04/12): cobros de contado y a cuenta desde el listado de cobros del día (separados por `CondicionVenta`, cruzados con la venta por `NroComprobante`). **Propuesta de Agus para el plan de MIG-11:** cada caja o cuenta (`VENTAS`, `BICA`, `MERCADO PAGO`) se mapea a un medio de importación, con `VENTAS` como "contado sin detalle"; una caja desconocida se rechaza y se informa; la caja se compara por total cobrado y por caja o cuenta. El plan evalúa separar tarjeta y efectivo de `VENTAS` con Payway, sin darlo por hecho. Sin notas de crédito en el local. Falta el plan. Depende de F2.3 (lotes y FEFO) |

Objetivo: conservar toda la información útil para operación e informes. El histórico puede cargarse en fases solo si se acuerda expresamente y se preservan cobertura y referencias. Las ventas históricas para reportes no vuelven a descontar stock ni generar cobros sobre aperturas.

**Pendientes Payway:** ~~fecha objetivo de exportación/importación real **30/11/2026**, el día anterior al inicio previsto.~~ **La apertura (PAY-05) se hace en el corte**, al dejar Loguisoft (D-64 de dudas); PAY-01 a 04 pasan a la tanda 2 (D-027). No pedir el archivo real ahora como condición para diseñar. Ensayar antes con datos de prueba y coordinar hora de corte; operaciones posteriores requieren delta.

## 12. Infraestructura, seguridad operativa y lanzamiento

Se puede preparar en paralelo. Tener GitHub, una PC funcionando o un entorno publicado no equivale a tener producción respaldada.

| ID | Trabajo | Prioridad | Estado |
|---|---|---|---|
| OPS-01 | Elegir hosting/dominio, base y presupuesto total con impuestos y respaldos | P0 | Pendiente; máximo tope mensual definido por la dueña, sin proveedor elegido |
| OPS-02 | Evaluar PC vieja frente a hosting: recursos, energía, internet y mantenimiento | P1 | Pendiente; no seleccionada como producción |
| OPS-03 | Producción y pruebas separadas; secretos privados; HTTPS y TLS verificado a DB remota | P0 | Pendiente |
| OPS-04 | Despliegue repetible, migraciones controladas y verificación de salud | P0 | Parcial: CI/base local. OPS-04a terminado (17/11/2026): la API sirve la web compilada (`WEB_DIST`) y queda bajo `/api`. OPS-04b terminado en el repo (18/11/2026): script de instalación por versión aprobada, guía `docs/operacion/instalacion.md`, D-136; ensayado en la PC de desarrollo. Falta que Agus lo instale en la PC del local con datos ficticios |
| OPS-05 | Copias cifradas fuera del servidor, retención y responsables | P0 | Pendiente |
| OPS-06 | Restauración ensayada, tiempo de recuperación y pérdida tolerable definidos | P0 | Pendiente; copia sin restauración no cumple |
| OPS-07 | Monitoreo/alertas, errores sin datos sensibles y procedimiento de incidente | P0 | Parcial: logs/redacción; operación pendiente |
| OPS-08 | Actualización de dependencias y política de acceso de producción | P1 | Parcial: auditorías puntuales; mantenimiento por definir |
| QA-01 | Pruebas de transacciones, concurrencia, reintentos, exactitud decimal y permisos | P0 | Parcial: base/maestros; ampliar a dinero/stock |
| QA-02 | Tres usuarios simultáneos, caída/reintento de red, móvil, lector e impresión | P0 | Parcial: maestros/móvil; circuitos completos pendientes |
| QA-03 | Jornada simulada: compra/recepción → venta → cobro → cierre → acreditación → reportes | P0 | Pendiente |
| QA-04 | Manual corto, capacitación y aprobación operativa por la dueña | P0 | Parcial: instalación/documentación; operación pendiente. **Contenido pendiente del manual (convivencia, D-94, D-122, D-148):** las recepciones y las bajas por merma se cargan en los dos sistemas (Loguisoft e Indecia); en Indecia no se cargan documentos de compra, gastos ni pagos |
| GO-01 | Ensayo de corte, conciliación aprobada y decisión de puesta en marcha. **Antes del corte, correr los tres scripts de navegador** (`verify-cash-commerce` con `FINANCIAL_BROWSER_MODULE`, `verify-abm-browser` y `verify-procurement-browser`, cada uno después de su par sin navegador, contra el MySQL de prueba; Agus, 25/11/2026) | P0 | Pendiente |
| GO-02 | Seguimiento de primeros turnos y resolución de incidencias | P0 | Pendiente |

## 13. Funciones pospuestas y exclusiones explícitas

| ID | Función | Estado y tratamiento |
|---|---|---|
| EMP-01 | Legajo básico y vínculos de empleado | Pendiente; no crear empleados a partir de personas por su nombre |
| EMP-02 | Asistencia, ingreso/egreso y horas extra | Pendiente de prioridad/alcance; no está funcionando por tener una entidad en el modelo |
| EMP-03 | Liquidación completa por sueldo mensual/horas y registro de pagos | Pospuesto por acuerdo para después de asegurar operación inicial |
| FUT-01 | Campañas de email marketing | Pendiente de plan posterior; email de contacto no implica autorización ni campaña activa |
| FUT-02 | Automatizaciones analíticas/predictivas y otras mejoras | Pendiente de objetivos y aprobación |
| EXC-01 | Facturación fiscal integrada | Fuera de alcance inicial; se gestiona con contadores |
| EXC-02 | Devoluciones, cambios y anulaciones comerciales completas | Fuera de alcance inicial por pedido; no elimina necesidad de corregir errores auditadamente |
| EXC-03 | Operación sin conexión | Fuera del objetivo actual: aplicación online |

## Decisiones del bloque actual y pendientes restantes

Estas decisiones no deshacen lo ya confirmado. Las respuestas recibidas se registran a continuación. Las propuestas restantes no se consideran aprobadas por silencio.

| ID | Decisión por cerrar | Confirmado y límite actual |
|---|---|---|
| DEC-01 | Redondear una vez el total y tratar exactamente medio peso | **Modificado por el TP1 (RN-VEN-01):** redondear solo el total, siempre hacia abajo. Antes: HALF_UP |
| DEC-02 | Mayor descuento por renglón o por total/alcance | Confirmado: mayor elegible por producto/renglón, sin acumular; desempates equivalentes y recargos pendientes de detalle |
| DEC-03 | Misma caja física para ambos turnos y entrega del fondo | Confirmado: misma caja física y fondo variable; concretar entrega/aceptación del fondo sin doble apertura |
| DEC-04 | Facultades del vendedor para diferencias y retiros a caja mayor | Confirmado: ambas registran diferencias con motivo en cierre propio; solo la dueña/administración y superadmin retiran a caja mayor |
| DEC-05 | Anticipos, sobrantes, límites de crédito y descuento por medio con pago mixto | Confirmado: primera versión sin anticipos/sobrantes; descuento de efectivo/transferencia solo con pago completo en esos medios. Límites de crédito aún por definir |
| DEC-06 | Corrección mínima de errores tras confirmar venta/cobro/turno | Confirmado e implementado: administrador/superadmin revierte cobros/pagos, anula ventas/documentos/gastos y compensa recepciones/turnos, con motivo y originales intactos |
| DEC-07 | Tasas/planes/plazos y conciliación de Payway | Medios/procesador/destino confirmados; muestra no es tarifario completo |
| DEC-08 | Apertura de inventario y precisión de saldos fraccionarios por unidad/kg | Fuente exacta conservada; no autoriza redondeo o ajuste automático |

## Calendario de trabajo y decisión de salida

No hay estimación validada de todas las horas restantes. El calendario es un orden de hitos, no una promesa de finalizar cada módulo en una semana. Al cerrar el bloque actual, reestimar con Agustín y la dueña disponibilidad real, tareas P0 y alcance P1. Registrar cualquier cambio de prioridad en este archivo.

| Hito | Ventana objetivo orientativa | Condición para pasar |
|---|---|---|
| H1: base y maestros | Ya ejecutado en desarrollo/local | Mantener regresiones y datos originales |
| H2: cuentas/turnos/venta/cobros | Prioridad inmediata de noviembre | Recorrido completo, permisos y pruebas del dinero/stock |
| H3: compras/gastos/promociones/etiquetas/reportes | Después de H2, con tareas independientes en paralelo | Circuitos conciliables y decisiones restantes resueltas |
| H4: ensayo de migración, producción y aceptación | Antes de la última semana/corte; ajustar según avance real | Datos de prueba conciliados, restauración y operación practicadas |
| H5: convivencia | Sin fecha fija (D-027); unas 4 semanas antes del corte, a principios de enero; en diciembre solo se construye (D-149); calendario por horas de Agus en el [cruce](changes/2026-11-cruce-alcance/cruce.md) | Apertura de stock aprobada por la dueña, prueba del script con datos del día (D-82), disco cifrado, respaldo cifrado y F3.8 (D-80) |
| H6: corte (dejar Loguisoft) | Después de una semana completa sin diferencias en caja y stock; fuera de la semana de fiestas y preferentemente con un cambio de mes (D-81) | Historial cargado (D-79), restauración probada (D-80), jornada simulada la semana anterior (D-82), cumplimiento de las condiciones siguientes y apertura de Payway (PAY-05) |

### Condiciones obligatorias para empezar en el local

- [ ] Productos/personas completos para operar, referencias e incidencias críticas resueltas.
- [ ] Stock de apertura y saldos por cuenta/cliente/proveedor/Payway conciliados y aprobados por la dueña.
- [ ] Venta por unidad/kg, descuentos y cobros producen importes correctos y no duplican efectos con reintentos.
- [ ] Turnos/caja, movimientos y transferencias están practicados con fondo, retiros y diferencias.
- [ ] Permisos comprobados en interfaz, API, búsquedas, reportes y exportaciones; turnos confirmados no editables por vendedor.
- [ ] Compras/deudas/pagos y circuito mínimo de gastos necesarios para la operación están resueltos.
- [ ] Histórico/importaciones no duplican ingresos, deudas ni stock de las aperturas.
- [ ] Producción HTTPS y base privada preparadas, respaldos recuperables y restauración probada.
- [ ] la dueña y Agustín aprobaron una jornada simulada; la vendedora probó su turno y permisos.
- [ ] Corte, delta, responsables, vuelta a Loguisoft y atención de incidentes definidos.

Si falta una condición P0, no declarar listo el reemplazo total. Agustín y la dueña deberán decidir más dedicación, alcance operativo explícitamente revisado, transición gradual conservando Loguisoft o cambio de fecha. La fecha por sí sola no aprueba riesgos ni elimina tareas.

## Registro de actualización

| Fecha | Cambio | Evidencia/estado |
|---|---|---|
| 01/11/2026 | Consolidación de plan maestro y alcance completo | Base/acceso/maestros implementados; clasificación documentada; cuentas/turnos→venta/cobros es el bloque en curso |
| 01/11/2026 | Reglas monetarias y caja confirmadas por el usuario | Total HALF_UP una vez; mayor descuento por renglón; caja compartida; diferencias con motivo de ambas; retiros a mayor solo administración; sin anticipos en primera versión; descuento por medio solo si todo el pago califica |
| 18/11/2026 | OPS-04b: instalación en la PC servidor (script por versión aprobada con registro y vuelta atrás, servicio WinSW, dos usuarios de MySQL, Tailscale Serve) y D-136 (IP real tras Serve, HSTS, `WEB_DIST` obligatorio). Hallazgo del ensayo: clave pública RSA de MySQL 8.4 | typecheck, `npm test`, build, 5 `verify-*.mjs` (también con un usuario de solo datos), tests de MySQL; ensayo de instalar, actualizar con migración y volver. Sin migración; `changes/2026-11-instalacion/review.md` |
| 17/11/2026 | D-132 ("Cargar costo" a mano solo en bajas de lotes de conteo y de apertura) y D-137 (`no-store` en toda respuesta de `/api`) | typecheck, `npm test`, build, 5 `verify-*.mjs`, tests de MySQL. Sin migración; `changes/2026-11-bajas-ajustes/review-d132-d137.md` |
| 17/11/2026 | OPS-04a: la API sirve la web compilada con el prefijo `/api` (`06` §2, un solo proceso), sin dependencias nuevas | typecheck, `npm test` (API 175, web 142), build, 5 `verify-*.mjs`, arranque compilado y navegador; `changes/2026-11-servir-web/review.md` |
| 17/11/2026 | TP2 F2.6, ajustes de Agus: D-126 (costo del lote de conteo y "Cargar costo" A S), D-127 (409 al anular una recepción con bajas), D-129 ("No aplica" en lotes y tareas) y D-130b | typecheck, `npm test` (API 171, web 142), build, 5 `verify-*.mjs`, tests de MySQL (24) y navegador. Sin migración; `changes/2026-11-bajas-ajustes/review-d126-d130.md` |
| 17/11/2026 | TP2 F2.6: baja por merma, informe de pérdida, control de stock y ajuste por conteo (RF-VTO-10, RF-VTO-15; D-16, D-17, D-113, D-121, D-122) | typecheck, `npm test` (API 169 + 8 de MySQL omitidos; web 141), build, 5 `verify-*.mjs` (con bajas y conteo concurrentes), tests de MySQL (22) y navegador; migración y rollback ida y vuelta. Migración aditiva `202611160003_write_offs_counts`; `changes/2026-11-bajas-ajustes/review.md` |
| 16/11/2026 | TP2 F2.4: tareas y revisión diaria (RF-TAR-01, RF-VTO-06; D-112, D-114, D-115) | typecheck, `npm test`, build, 5 `verify-*.mjs` (con dos revisiones simultáneas), tests de MySQL y navegador; `changes/2026-11-tareas-revision-diaria/review.md` |
| 16/11/2026 | TP2 F2.3: stock por lote y FEFO (RF-VTO-08/09, RN-VTO-01/03, RF-VEN-05; D-102 a D-106) | typecheck, `npm test`, build, 5 `verify-*.mjs` con consistencia y concurrencia de lotes, tests de MySQL, ensayo de migración y navegador; `changes/2026-11-stock-lotes-fefo/review.md` |
| 16/11/2026 | TP2 F2.2: recepción según el TP1, también para la vendedora (RF-VTO-02, RF-COM-08, RN-COM-04; D-89 a D-94) | typecheck, `npm test`, build, 5 `verify-*.mjs`, tests de MySQL y navegador con datos ficticios; `changes/2026-11-recepcion-vencimientos/review.md` |
| 13/11/2026 | TP2 F2.1: tipo de vencimiento y umbrales (RF-VTO-01/03, RN-VTO-02; D-85 a D-87) | typecheck, `npm test`, build, 5 `verify-*.mjs`, `expiry-db.test` y navegador con datos ficticios; `changes/2026-11-vencimientos-tipos/review.md` |
| 13/11/2026 | Decisiones de puesta en marcha con Mati (D-027; D-60 a D-83 de dudas): convivencia con Loguisoft, MIG-11 nuevo, opción B sin fecha fija, MIG-04/05 en diciembre, PAY-01 a 04 en la tanda 2 | Docs; sin código |

| 01/11/2026 | Primera versión integrada de cuentas, turnos, venta y cobros | 42 pruebas, typecheck/build, circuito MySQL y Chromium correctos. Saldos reales sin cargar; pendientes detallados por ID y en guía 23. |

Al terminar cada entrega agregar una fila breve con IDs cerrados, comandos/pruebas ejecutados y limitaciones. Un plan marcado como completado debe corresponder a comportamiento comprobable, no solo a tablas de base o pantallas creadas.

| 02/11/2026 | ABM de cuentas/personas/productos/usuarios y correcciones auditadas | BICA conserva apertura al cambiar tipo sin operaciones; borrado lógico; reversión/anulación/ajuste compensatorios. Pruebas y límites en guía 24. |

| 03/12/2026 | Entrega 2 del curso (prioridad hasta el 08/12; QA-PROC y F3.7 PR B en pausa): repo público `indecia-app` con el historial de `main` reescrito sin datos reales (D-150), scripts `scripts/publicar/` y sincronización por reescritura completa determinista | Plan en `entrega-2/plan.md`; informe enmascarado para Agus; el repo se crea privado y se hace público solo con su ok. **Pendiente después del 08/12:** la dirección del local (leyenda de consentimiento) pasa a configuración de la instalación, para que el código no la tenga (D-150) |
| 03/12/2026 | Docs: decisiones de Agus sobre F3.7 PR B (D-148: cuentas nuevas desde el corte, Payway con cuenta nueva, un solo corte y acta) y plan actualizado; regla de la convivencia en MIG-11 y QA-04 (D-94, D-122, D-148); supuestos del cruce y convivencia desde principios de enero (D-149) | Sin código. `changes/2026-12-f3-7-migracion/plan-pr-b.md`, `changes/2026-11-cruce-alcance/cruce.md` |
| 03/12/2026 | Test de migración: base vacía, todas las migraciones y exactamente las dos reglas de descuento sembradas (D-5, D-41); `ticket-db` autónomo y en el CI | Sin migración. `npm test`, `migrations-db`, `ticket-db` y `opening-db` en base recién migrada. `changes/2026-12-test-semilla-y-ticket-db/` |
| 03/12/2026 | `verify-auth` intermitente: 15 s de espera en todas las transacciones de auth (P2028 → 503 con 20 logins en paralelo) y dos rondas con orden forzado para la carrera reinicio/ascenso | Sin migración. `npm test`, typecheck, build, 20 de 20 corridas de `verify-auth` con carga y los cinco `verify-*`. `changes/2026-12-verify-auth-intermitente/` |
| 03/12/2026 | Tests que venden sin depender del día de la semana: ayudante `disablePaymentMethodDiscountRules` en todas las pruebas que venden con la fecha de hoy y regla en `CLAUDE.md` y en el `revisor` | Sin migración. `npm test`, typecheck, build y todos los tests de MySQL y `verify-*` con una regla de todos los días cargada. `changes/2026-12-tests-sin-dia-de-semana/` |
| 04/12/2026 | Docs: datos de Loguisoft y Payway para MIG-11 y F3.7 PR B (D-151: cobros del día con la caja o cuenta, Payway con dos reportes, un saldo por proveedor, signo, moneda, cuentas y CLI), cierre de D-9 (tipos de vencimiento por rubro, los carga Agus desde la pantalla) y muestras ficticias; Entrega 2 con cierre el 22/12 | Docs; sin código |
| 09/12/2026 | Docs: plan de la demo de la Entrega 2 (Railway Hobby con tope y alerta, workspace de IA con límite, semilla y reinicio nocturno, aviso en la portada), respuestas del PR B de F3.7, orden de los PR siguientes y etiqueta `entrega-2` al entregar (D-152) | Docs; sin código. `entrega-2/plan.md` |
| 09/12/2026 | Demo de la Entrega 2 (D-152, D-153): bloqueo de cuentas en `DEMO_MODE`, `TRUST_PROXY_HOPS`, `demo:reset` con frenos y semilla ficticia, aviso en la portada, configuración de Railway y job de CI del reinicio | `changes/2026-12-demo/`; sin migraciones. Lo despliega Agus en Railway con la lista de `entrega-2/plan.md` |
| 22/12/2026 | Docs: despliegue real de la demo en la prueba gratuita de Railway (Agus, 22/12): `reinicio` configurado a mano en *Settings*, verificación en el navegador y los valores a cargar antes de que `railway.json` deje de funcionar el 01/01/2027 | Docs; sin código. `entrega-2/plan.md` |
| 02/12/2026 | Respaldo: aviso amarillo `PARTIAL_OK` (llegó a Drive, falló la copia local o el borrado de las viejas) y avisos graves en rojo (D-147). `06` v1.12 (4.9) | Sin migración. `npm test`, typecheck, build y navegador |
| 02/12/2026 | TP2 F3.7 · respaldo cifrado (D-146): scripts de respaldo y restauración, tarea de Windows, `GET /system/backup/status` y aviso en el inicio. `06` v1.11 (4.9); guía `operacion/respaldo.md` | Sin migración de base. `npm test` (244+211+58), typecheck, build y los cinco `verify-*` |
| 02/12/2026 | TP2 F3.7, ajustes del acta (D-145): clientes sin cuenta corriente en sección aparte para la dueña, aviso de la coma en la planilla, rechazo del producto inactivo contado; leyenda con ", Morteros, Córdoba" | `npm test` (233+205), typecheck, build, `opening-db` |
| 01/12/2026 | TP2 F3.7 PR A: apertura de stock y de saldos de clientes por CLI con acta (D-144). `06` v1.10 (4.2); job de CI `migration-integration` | Sin migración de base. `npm test` (233+205), typecheck, build, los cinco `verify-*` y `opening-db` |
| 01/12/2026 | TP2 F3.1 PR B: anonimización de clientes (CP-SEG-12 y 13, D-143). `06` v1.9 (4.8); job de CI `customers-integration` | Migración aditiva `202612010001_f3_1_anonymization`. `npm test` (220+205), typecheck, build, los cinco `verify-*`, `customers-db` y `anonymize-db` (con concurrencia real) en MySQL de prueba; navegador con `playwright-core` 1.65.1 temporal. Ver `changes/2026-11-f3-1-clientes/review-pr-b.md` |
| 01/12/2026 | TP2 F3.1 PR A: clientes con cuenta corriente suspendida y límite, consentimiento de mensajes, DNI único normalizado, búsqueda por DNI y alta de la vendedora. `06` v1.8 (4.7) | Migración `202611280001_f3_1_customers` (control previo `precheck.sql`). `npm test` (217+199), typecheck, build, `customers-db.test.ts` y los cinco `verify-*` en MySQL de prueba; `verify-abm-browser` y el navegador de `verify-cash-commerce` con `playwright-core` 1.65.1 temporal. Ver `changes/2026-11-f3-1-clientes/review.md` |
| 08/11/2026 | TP2 cambio chico: consultas de ventas acotadas para administración (D-36, índice `Sale(businessDate, id)`) y punto de venta 0002 (D-34) | `npm test`, typecheck; verificación completa en el MySQL de prueba. Migración aditiva `202611080003_sale_business_date_index`. |
| 10/11/2026 | TP2 F1.6, ajuste D-59: el correo guardado al vender queda inmutable (`TicketEmail.saleRecipient`) y el destino de cada envío va aparte; después de un envío a otro correo, el cliente sigue recibiendo el ticket completo | `ticket-db.test.ts` (MySQL), relleno de la migración con datos plantados, `npm test`, typecheck, build, `verify-*.mjs`. Migración aditiva `202611100003_ticket_email_sale_recipient`. |
| 10/11/2026 | TP2 F1.6, ajuste D-59: cuenta como correo del cliente solo el guardado al vender; a cualquier otro, aunque coincida con la ficha actual, el ticket sale sin datos del cliente | `ticket-db.test.ts` (MySQL), typecheck, `npm test`, build, `verify-*.mjs`. Sin migración. `changes/2026-11-ticket-email/review.md`. |
| 10/11/2026 | TP2 F1.6: ticket por email solo a pedido (RF-CLI-10): casilla "Enviar el ticket por email" sin marcar, con el correo enmascarado (`emailHint`, D-022); `sendTicketEmail` en `POST /sales`; `ticketEmailEnabled` (envío apagado, D-29 (dudas)); estados `NOT_REQUESTED` y `NO_RECIPIENT`. `06` v1.6 (4.6) y `03` v1.20. Consentimiento en F3.1. Sin desplegar | Migración de datos `202611100001_ticket_email_not_requested` (los `PENDING` no pedidos pasan a `NOT_REQUESTED`). Verificación: ver `changes/2026-11-ticket-email/review.md`. |
| 10/11/2026 | TP2 docs: lo implementado y decidido en la Fase 1 llevado al diseño del TP1 (`03` v1.19, `04` v1.4, `05` v1.8, `06` v1.5, `08` v1.5), con las decisiones citadas como "D-xx (dudas)" y lo futuro marcado con su fase; D-54 | Revisión del `revisor` contra el código. Sin código ni migraciones. |
| 10/11/2026 | TP2 resumen del reintento: "pagos cargados" en lugar de "total"; el aviso de un pendiente que no se puede reintentar muestra operación, importe (si se puede leer) y hora | `npm test` (API 124, web 70), typecheck, build; los 5 `verify-*.mjs` y los 3 tests de MySQL; navegador (aviso de revisar con importe). `changes/2026-11-pool-confirmacion/review.md`. |
| 09/11/2026 | TP2 pool y confirmación: un 503 por pool timeout no registra nada y el reintento con la misma clave no duplica (probado con el pool ocupado); la pantalla guarda el reintento pendiente atado al usuario y sobrevive al login y a la recarga (solo ids e importes); `verify-shared-shift` reintenta ante 503 | `npm test` (API 124, web 67), typecheck, build; `verify-*.mjs` y tests de MySQL en `indecia-test-db`; `verify-shared-shift` 20 de 20; navegador (mismo usuario y otro usuario tras un 401; resumen antes de reintentar). Pool: `database.ts` sin cambios (D-53). Componente nuevo `ui/Alert`. `changes/2026-11-pool-confirmacion/`. |
| 08/11/2026 | TP2 D-44: búsqueda por número de comprobante sin período (coincidencia exacta, ventas del sistema), botón "Dejar a cuenta corriente" (sin descuento por medio si queda saldo) y mensaje de D-42 con saldos iniciales | `npm test` (API 123, web 46), typecheck, build; los 5 `verify-*.mjs` y los 2 tests de MySQL en `indecia-test-db`; navegador (venta con saldo, venta entera a cuenta, búsqueda "2-1" sin período, cliente sin cuenta, celular). Sin migración. Búsqueda exacta también en el histórico (punto de venta 0001) y filtros ignorados avisados y desactivados (D-52). `changes/2026-11-busqueda-cuenta-corriente/`. |
| 08/11/2026 | TP2 F1.5, ajuste D-50/D-51: revertir solo el cobro de una venta con descuento por medio de pago pide anular la venta (409 `PAYMENT_METHOD_DISCOUNT_NEEDS_CANCEL`); las pruebas con la fecha de hoy ya no dependen del día de la semana | `npm test`, typecheck, build; los 5 `verify-*.mjs` en `indecia-test-db`, también con una regla de todos los días cargada. Sin migración; `changes/2026-11-reversion-descuento-medio/`. |
| 08/11/2026 | TP2 F1.4 + F1.5: descuentos (tope, motivo, reglas por medio por día, fecha del comprobante por rol) y anulación pagada en un paso | `npm test` (121+40), typecheck, build; los 5 `verify-*.mjs` y los 2 tests de MySQL en `indecia-test-db`; migración y rollback ida y vuelta; navegador (reglas, venta con fecha anterior y descuento del jueves, anulación pagada con vuelto). Migración aditiva `202611080004_discounts_parameters`; `changes/2026-11-descuentos-anulacion/`. |
| 08/11/2026 | TP2 F1.3: vuelto con efectivo entregado (RF-COB-03, D-7) | `npm test`, typecheck, build; `verify-cash-commerce` (vuelto en venta, mixto y cobro, CHECK) y los demás scripts en el MySQL de prueba; navegador. Migración aditiva `202611080001_payment_tendered`; despliegue y reversión en `docs/changes/2026-11-vuelto/`. |
| 07/11/2026 | TP2 F1.2: turno compartido de la caja menor (TUR-01) | `npm test` (101+27), typecheck, build; `verify-shared-shift.mjs` (nuevo, en CI) y los demás scripts MySQL sobre bases desechables; migración y rollback probados. Despliegue: `changes/2026-11-turno-compartido/` (precheck, rollback). |
| 07/11/2026 | TP2 F1.1: total redondeado hacia abajo (VTA-02) | `npm test` (96+25), tests MySQL, typecheck, build y `verify-cash-commerce.mjs` contra un MySQL desechable. Presentación a 2 decimales con filas derivadas en venta, revisión, ticket, correo y detalle; redondeo positivo oculto; aserción vieja del script corregida. |
| 07/11/2026 | TP2 Fase 0: análisis de brechas de la tanda 1, plan por fases y decisiones D-1 a D-25 | `changes/2026-11-tp2-fase-0/`. Reabiertos VTA-02, VTA-07, TUR-01, PRE-03, PRE-05, INV-05, COMP-03; DEC-01 modificado. Sin cambios de código. |

| 02/11/2026 | COMP-01/02/03/04/05 y GAS-01/03/04 implementados; GAS-02 parcial | Documento, recepción y pago separados; deuda, agenda, cuenta corriente, costos/lotes y correcciones auditadas. Pruebas MySQL/Chromium y límites en guía 25; aceptación y aperturas reales pendientes. |
