# Indecia App

Monorepositorio con frontend y backend. El trabajo se hace en un repositorio privado.

Copia pública para el curso: [AgusAressi/indecia-app](https://github.com/AgusAressi/indecia-app), con el historial de `main` reescrito sin datos reales (D-150, [plan](docs/entrega-2/plan.md)).

Base de desarrollo del nuevo CRM de Indecia: React + TypeScript + Vite, API Node.js + Fastify y MySQL 8.4 con Prisma. Monorepositorio npm con `apps/web`, `apps/api` y [documentación](docs/README.md).

Incluye acceso por roles, personas y productos importables, cuentas, turnos de caja, ventas y cobros en primera versión. La interfaz es provisional; quedan módulos y validación operativa antes del uso en producción. Cada instalación conserva sus propios datos; no se crean usuarios ni saldos reales automáticamente.

**Seguimiento:** [plan completo de implementación](docs/PLAN_IMPLEMENTACION.md).

**Nueva entrega:** [cuentas, turnos, ventas y cobros: actualización y prueba local](docs/23-cuentas-turnos-ventas-cobros.md).

Guía para tu computadora: [instalación y primer acceso](docs/17-instalacion-local.md).

## Preparación local

Requiere Node 24.19 (`nvm use` si se utiliza nvm), npm y Docker con Compose. Usar el checkout existente; cada tarea cloud ya está aislada, no hace falta crear worktrees.

```sh
npm ci
npm run setup:local
npm run db:up
npm run db:generate
npm run db:validate
npm run db:migrate
npm run dev
```

`setup:local` genera contraseñas de desarrollo aleatorias en `.env` y la URL en `apps/api/.env`. Conserva archivos existentes y no muestra valores. Ambos están ignorados por Git. Si ya hay configuración, revisar su compatibilidad con Compose; el helper no cambia credenciales de un volumen existente. No usarlo para generar credenciales de producción.

**Configuración verificada:** el acceso oficial a Prisma está habilitado. Cliente generado, esquema validado y migración inicial aplicada y repetida sin cambios pendientes en MySQL de desarrollo. Ver [evidencia](docs/15-validacion-entorno.md).

MySQL se vincula solo a loopback, puerto 3306; API 3001 y Vite 5173. Usar peticiones locales para verificar. Vite reenvía `/api` al backend. `GET /health` prueba proceso; `GET /ready` prueba conexión y tabla Role, sin revelar credenciales. La preparación del esquema no garantiza los circuitos de negocio.

```sh
npm run typecheck
npm test
npm run build
npm run db:stop
```

`npm run build` genera artefactos en `apps/*/dist`; no publica nada. Detener `npm run dev` con Ctrl+C. `db:stop` conserva datos; no ejecutar `docker compose down -v` salvo que se quiera borrar expresamente la base local.

## Estructura

- `apps/web`: interfaz inicial responsive en español y estado real de conexiones.
- `apps/api`: comprobaciones de salud, esquema relacional y restricciones locales propuestas.
- `scripts`: configuración local y arranque de ambos procesos.
- `compose.yaml`: MySQL de desarrollo con volumen persistente.
- `.github/workflows/ci.yml`: validación de esquema, tipos, pruebas y compilación; no desplegada ni ejecutada en GitHub todavía.

No subir exportaciones de Loguisoft, liquidaciones, datos personales, contraseñas o respaldos a Git. La carga real de pendientes Payway se hace el día anterior al uso en el local. El esquema y la base técnica no reemplazan las pruebas operativas con la dueña.

## Primer acceso y roles

Después de preparar MySQL y aplicar migraciones, crear el primer superadmin desde una terminal interactiva:

```sh
npm run auth:bootstrap
```

El comando pide usuario y contraseña sin mostrarla. No admite contraseñas por argumento ni crea usuarios automáticamente. Solo funciona antes de que exista cualquier usuario. Al ingresar, se exige cambiar la contraseña inicial. Luego el superadmin crea las cuentas de la dueña (Administrador) y la vendedora (Vendedor) desde **Usuarios y accesos**, asignando contraseñas iniciales por un medio privado.

- Superadmin: administra cuentas, roles y configuración global.
- Administrador: permisos financieros, sin administrar cuentas ni configuración global.
- Vendedor: permisos operativos, sin información financiera sensible ni historial general.

La sesión dura ocho horas, utiliza cookie HttpOnly y se revoca al salir, cambiar contraseña, desactivar la cuenta o modificar su rol. Los permisos se validan en backend; los filtros de ventas propias y datos sensibles se incorporarán al implementar cada módulo. La recuperación de contraseña olvidada todavía no está implementada.

PUBLIC_ORIGIN debe coincidir exactamente con el origen del navegador; el valor local es http://127.0.0.1:5173. Producción requiere HTTPS y NODE_ENV=production para cookie Secure; el adaptador actual de base sigue limitado a desarrollo local.

`npm run test:integration` comprueba autenticación y autorización contra MySQL local con cuentas sintéticas que elimina al finalizar. Solo admite base local cuyo nombre termine en `_dev`; no usar sobre producción. Ver [diseño y evidencia de accesos](docs/16-autenticacion-permisos.md).

## Personas

Listado de clientes/proveedores con búsqueda, perfiles y edición de email, protegido por roles. La [guía de importación aprobada](docs/19-personas-importacion-aprobada.md) explica cómo cargar el archivo privado en tu computadora sin subir datos a GitHub.

## Productos

Catálogo con modalidades Unidad/Granel (kg), stock de origen y edición manual de barras para administrador/superadmin. [Importación aprobada y pasos locales](docs/21-productos-importacion-aprobada.md). No se convierte unidad/granel ni se habilitan ventas por inferencia.

Clasificación posterior del catálogo: [192 Granel (kg) y1.852 Unidad](docs/22-clasificacion-unidad-granel.md), sin convertir cantidades ni precios.

[ABM y correcciones auditadas](docs/24-abm-y-correcciones.md).

[Compras, recepciones, proveedores y gastos/pagos](docs/25-compras-recepciones-proveedores-gastos-pagos.md).

## Cómo se desarrolló
El sistema se construyó con PRs chicos, cada uno con su plan y su revisión en `docs/changes/` (flujo descrito en
[CLAUDE.md](CLAUDE.md)). Las descripciones de los PR no viajan al repo público, así que esta lista apunta a esos
documentos, que son la evidencia del trabajo conjunto. Fecha de merge en hora de Argentina.

Las capturas de pantalla viejas (`docs/changes/**/capturas*`) se sacaron de todo el historial del repo público porque
podían tener datos reales, y por eso algunos `review.md` tienen enlaces a imágenes que no están. La evidencia de la
Entrega 2 es nueva y usa solo datos ficticios.

| Fecha | PR (título) | Plan y revisión |
|---|---|---|
| 02/11/2026 | 1 · Recuperar ABM y correcciones auditadas conservando aperturas e historial | [24-abm-y-correcciones.md](docs/24-abm-y-correcciones.md) |
| 02/11/2026 | 2 · Implementar compras, recepciones, proveedores y gastos/pagos | [25-compras-recepciones-proveedores-gastos-pagos.md](docs/25-compras-recepciones-proveedores-gastos-pagos.md) |
| 07/11/2026 | 3 · feat(web): UI estilo Twenty, histórico de ventas y tickets (PR 0 de 4) | [2026-11-ui-estilo-twenty/review.md](docs/changes/2026-11-ui-estilo-twenty/review.md), [2026-11-ui-unificacion/review.md](docs/changes/2026-11-ui-unificacion/review.md), [2026-11-ventas/plan.md](docs/changes/2026-11-ventas/plan.md) |
| 07/11/2026 | 4 · docs(tp2): preparación del TP2 y Fase 0 (PR 1 de 4) | [2026-11-tp2-fase-0/plan.md](docs/changes/2026-11-tp2-fase-0/plan.md) |
| 07/11/2026 | 5 · feat(ventas): F1.1 redondeo hacia abajo y 2 decimales (PR 2 de 4) | [2026-11-redondeo/plan.md](docs/changes/2026-11-redondeo/plan.md), [2026-11-redondeo/review.md](docs/changes/2026-11-redondeo/review.md) |
| 07/11/2026 | 6 · feat(caja): F1.2 turno compartido de la caja menor y conteo a ciegas (PR 3 de 4) | [2026-11-tp2-fase-0/plan.md](docs/changes/2026-11-tp2-fase-0/plan.md), [2026-11-turno-compartido/plan.md](docs/changes/2026-11-turno-compartido/plan.md), [2026-11-turno-compartido/review.md](docs/changes/2026-11-turno-compartido/review.md) |
| 07/11/2026 | 7 · chore: normaliza los finales de línea a LF con .gitattributes | — |
| 07/11/2026 | 8 · feat(cobros): F1.3 vuelto con efectivo entregado (RF-COB-03) | [2026-11-vuelto/plan.md](docs/changes/2026-11-vuelto/plan.md), [2026-11-vuelto/review.md](docs/changes/2026-11-vuelto/review.md) |
| 07/11/2026 | 9 · fix(cobros): ajuste de F1.3 — lo entregado cubre lo que falta, advertencia de vuelto y entregado vacío (D-37 a D-39) | [2026-11-vuelto/review.md](docs/changes/2026-11-vuelto/review.md) |
| 07/11/2026 | 10 · feat(ventas): consultas de administración acotadas a un año y punto de venta 0002 (D-36, D-34) | [2026-11-consultas-ventas/plan.md](docs/changes/2026-11-consultas-ventas/plan.md) |
| 08/11/2026 | 11 · feat(ventas): descuentos con tope y reglas por medio, y anulación pagada en un paso (F1.4 + F1.5) | [2026-11-descuentos-anulacion/plan.md](docs/changes/2026-11-descuentos-anulacion/plan.md), [2026-11-descuentos-anulacion/review.md](docs/changes/2026-11-descuentos-anulacion/review.md), [2026-11-tp2-fase-0/plan.md](docs/changes/2026-11-tp2-fase-0/plan.md) |
| 08/11/2026 | 12 · fix(ventas): revertir un cobro con descuento por medio de pago pide anular la venta (D-51) | [2026-11-descuentos-anulacion/review.md](docs/changes/2026-11-descuentos-anulacion/review.md), [2026-11-reversion-descuento-medio/plan.md](docs/changes/2026-11-reversion-descuento-medio/plan.md), [2026-11-reversion-descuento-medio/review.md](docs/changes/2026-11-reversion-descuento-medio/review.md) |
| 08/11/2026 | 13 · docs(ventas): consulta de control previo de ventas trabadas entre D-51 y D-42 | [2026-11-reversion-descuento-medio/review.md](docs/changes/2026-11-reversion-descuento-medio/review.md) |
| 09/11/2026 | 14 · feat(ventas): búsqueda por número sin período y botón "Dejar a cuenta corriente" (D-44) | [2026-11-busqueda-cuenta-corriente/plan.md](docs/changes/2026-11-busqueda-cuenta-corriente/plan.md), [2026-11-busqueda-cuenta-corriente/review.md](docs/changes/2026-11-busqueda-cuenta-corriente/review.md) |
| 10/11/2026 | 15 · fix(ventas): reintento seguro ante 503 por pool timeout en la confirmación | [2026-11-pool-confirmacion/plan.md](docs/changes/2026-11-pool-confirmacion/plan.md), [2026-11-pool-confirmacion/review.md](docs/changes/2026-11-pool-confirmacion/review.md) |
| 10/11/2026 | 16 · feat(ventas): "pagos cargados" en el resumen y operación, importe y hora en el aviso de revisar | [2026-11-pool-confirmacion/review.md](docs/changes/2026-11-pool-confirmacion/review.md) |
| 10/11/2026 | 17 · docs(tp1): lleva al diseño lo implementado y decidido en la Fase 1 del TP2 | — |
| 10/11/2026 | 18 · feat(ventas): ticket por email solo a pedido (F1.6, RF-CLI-10) | [2026-11-ticket-email/plan.md](docs/changes/2026-11-ticket-email/plan.md), [2026-11-ticket-email/review.md](docs/changes/2026-11-ticket-email/review.md) |
| 10/11/2026 | 19 · fix(ventas): el ticket completo sale solo al correo guardado al vender (D-59) | [2026-11-ticket-email/review.md](docs/changes/2026-11-ticket-email/review.md), [2026-11-tp2-fase-0/plan.md](docs/changes/2026-11-tp2-fase-0/plan.md) |
| 10/11/2026 | 20 · fix(ventas): el correo guardado al vender queda inmutable (D-59) | [2026-11-ticket-email/review.md](docs/changes/2026-11-ticket-email/review.md) |
| 10/11/2026 | 21 · feat(ui): tokens de DESIGN.md en theme.css y fondo de la app (UI-T) | [2026-11-ui-tokens/plan.md](docs/changes/2026-11-ui-tokens/plan.md), [2026-11-ui-tokens/review.md](docs/changes/2026-11-ui-tokens/review.md) |
| 11/11/2026 | 22 · feat(ui): texto base a 14 px con tokens y campos a 16 px en celular (UI-14) | [2026-11-ui-texto-14/plan.md](docs/changes/2026-11-ui-texto-14/plan.md), [2026-11-ui-texto-14/review.md](docs/changes/2026-11-ui-texto-14/review.md) |
| 12/11/2026 | 23 · feat(ui): contraste mínimo 4,5:1 en "Sin dato", "Sin código" y texto de ejemplo (UI-C) | [2026-11-ui-contrastes/plan.md](docs/changes/2026-11-ui-contrastes/plan.md), [2026-11-ui-contrastes/review.md](docs/changes/2026-11-ui-contrastes/review.md) |
| 12/11/2026 | 24 · docs(claude): carril rápido para cambios solo visuales | — |
| 13/11/2026 | 25 · docs(puesta-en-marcha): decisiones de H0, MIG-11 y calendario nuevo | — |
| 13/11/2026 | 26 · docs(puesta-en-marcha): respuestas al PR #25 y calendario con corte en cambio de mes | [2026-11-cruce-alcance/review.md](docs/changes/2026-11-cruce-alcance/review.md) |
| 13/11/2026 | 27 · feat(vencimientos): tipo de vencimiento y umbrales (F2.1) | [2026-11-vencimientos-tipos/plan.md](docs/changes/2026-11-vencimientos-tipos/plan.md), [2026-11-vencimientos-tipos/review.md](docs/changes/2026-11-vencimientos-tipos/review.md) |
| 16/11/2026 | 28 · feat(compras): recepción según el TP1, también para la vendedora (F2.2) | [2026-11-recepcion-vencimientos/plan.md](docs/changes/2026-11-recepcion-vencimientos/plan.md), [2026-11-recepcion-vencimientos/review.md](docs/changes/2026-11-recepcion-vencimientos/review.md) |
| 16/11/2026 | 29 · feat(compras): tope de fecha, reintento pendiente y recepción sin motivo (D-95 a D-97) | [2026-11-recepcion-ajustes/review.md](docs/changes/2026-11-recepcion-ajustes/review.md) |
| 16/11/2026 | 30 · fix(compras): reintento de recepción ajeno borrado al cambiar de usuario y fecha en el aviso (D-100, D-101) | [2026-11-pendiente-recepcion/review.md](docs/changes/2026-11-pendiente-recepcion/review.md) |
| 16/11/2026 | 31 · feat(stock): stock por lote y FEFO (F2.3) | [2026-11-stock-lotes-fefo/plan.md](docs/changes/2026-11-stock-lotes-fefo/plan.md), [2026-11-stock-lotes-fefo/review.md](docs/changes/2026-11-stock-lotes-fefo/review.md) |
| 16/11/2026 | 32 · fix(stock): sin aviso de faltante en productos sin apertura (D-109) | [2026-11-stock-sin-apertura/review.md](docs/changes/2026-11-stock-sin-apertura/review.md) |
| 16/11/2026 | 33 · feat(tareas): lista de tareas y revisión diaria de vencimientos (F2.4) | [2026-11-tareas-revision-diaria/plan.md](docs/changes/2026-11-tareas-revision-diaria/plan.md), [2026-11-tareas-revision-diaria/review.md](docs/changes/2026-11-tareas-revision-diaria/review.md) |
| 16/11/2026 | 34 · fix(tareas): auditar Reintentar, "no vence" sin aviso y fecha acotada (D-118 a D-120) | [2026-11-tareas-ajustes/review.md](docs/changes/2026-11-tareas-ajustes/review.md) |
| 17/11/2026 | 35 · feat(stock): baja por merma, informe de pérdida y ajuste por conteo (F2.6) | [2026-11-bajas-ajustes/plan.md](docs/changes/2026-11-bajas-ajustes/plan.md), [2026-11-bajas-ajustes/review.md](docs/changes/2026-11-bajas-ajustes/review.md) |
| 17/11/2026 | 36 · fix(stock): costo de bajas de conteo, cargar costo pendiente y no aplica (D-126 a D-130) | [2026-11-bajas-ajustes/review-d126-d130.md](docs/changes/2026-11-bajas-ajustes/review-d126-d130.md) |
| 17/11/2026 | 37 · feat(ops): la API sirve la web compilada con el prefijo /api (OPS-04a) | [2026-11-servir-web/plan.md](docs/changes/2026-11-servir-web/plan.md), [2026-11-servir-web/review.md](docs/changes/2026-11-servir-web/review.md) |
| 17/11/2026 | 38 · fix(stock): costo a mano solo en conteo y apertura, y no-store en la API (D-132, D-137) | [2026-11-bajas-ajustes/review-d132-d137.md](docs/changes/2026-11-bajas-ajustes/review-d132-d137.md) |
| 18/11/2026 | 39 · feat(ops): primera instalación en la PC servidor y D-136 (OPS-04b) | [2026-11-instalacion/plan.md](docs/changes/2026-11-instalacion/plan.md), [2026-11-instalacion/review.md](docs/changes/2026-11-instalacion/review.md) |
| 18/11/2026 | 40 · docs(ui): plan general de la interfaz al estilo del prototipo | [2026-11-interfaz-prototipo/plan.md](docs/changes/2026-11-interfaz-prototipo/plan.md) |
| 18/11/2026 | 41 · feat(ui): barra lateral al estilo del prototipo (G1) | [2026-11-interfaz-prototipo/g1/review.md](docs/changes/2026-11-interfaz-prototipo/g1/review.md) |
| 18/11/2026 | 42 · feat(ui): encabezado de módulo al estilo del prototipo (G2) | [2026-11-interfaz-prototipo/g2/review.md](docs/changes/2026-11-interfaz-prototipo/g2/review.md) |
| 18/11/2026 | 43 · feat(ui): botones al estilo del prototipo (G3) | [2026-11-interfaz-prototipo/g3/review.md](docs/changes/2026-11-interfaz-prototipo/g3/review.md) |
| 18/11/2026 | 44 · feat(ui): campos y etiquetas al estilo del prototipo (G4) | [2026-11-interfaz-prototipo/g4/review.md](docs/changes/2026-11-interfaz-prototipo/g4/review.md) |
| 18/11/2026 | 45 · feat(ui): tablas y superficies al estilo del prototipo (G5) | [2026-11-interfaz-prototipo/g5/review.md](docs/changes/2026-11-interfaz-prototipo/g5/review.md) |
| 18/11/2026 | 46 · feat(ui): tarjetas, tarjetas de número, bloqueo por rol y estado vacío (G6) | [2026-11-interfaz-prototipo/g6/review.md](docs/changes/2026-11-interfaz-prototipo/g6/review.md) |
| 18/11/2026 | 47 · feat(ui): Qué pide atención, lista para tildar y selector segmentado (G7) | [2026-11-interfaz-prototipo/g7/review.md](docs/changes/2026-11-interfaz-prototipo/g7/review.md) |
| 18/11/2026 | 48 · feat(ui): Inicio al estilo del prototipo (P1) | [2026-11-interfaz-prototipo/p1/review.md](docs/changes/2026-11-interfaz-prototipo/p1/review.md) |
| 19/11/2026 | 49 · feat(ui): Vender en escritorio al estilo del prototipo (P2) | [2026-11-interfaz-prototipo/p2/review.md](docs/changes/2026-11-interfaz-prototipo/p2/review.md) |
| 19/11/2026 | 50 · feat(ui): Cobrar al estilo del prototipo (P3) | [2026-11-interfaz-prototipo/p3/review.md](docs/changes/2026-11-interfaz-prototipo/p3/review.md), [2026-11-interfaz-prototipo/plan.md](docs/changes/2026-11-interfaz-prototipo/plan.md) |
| 19/11/2026 | 51 · feat(ui): Vender en el celular al estilo del prototipo (P4) | [2026-11-interfaz-prototipo/p4/review.md](docs/changes/2026-11-interfaz-prototipo/p4/review.md) |
| 19/11/2026 | 52 · feat(ui): Recibir al estilo del prototipo (P5) | [2026-11-interfaz-prototipo/p5/review.md](docs/changes/2026-11-interfaz-prototipo/p5/review.md) |
| 20/11/2026 | 53 · feat(ui): Vencimientos de un producto al estilo del prototipo (P6) | [2026-11-interfaz-prototipo/p6/review.md](docs/changes/2026-11-interfaz-prototipo/p6/review.md) |
| 20/11/2026 | 54 · feat(ui): Compras al estilo del prototipo (P7) | [2026-11-interfaz-prototipo/p7/review.md](docs/changes/2026-11-interfaz-prototipo/p7/review.md) |
| 20/11/2026 | 55 · feat(ui): Caja al estilo del prototipo (P8) | [2026-11-interfaz-prototipo/p8/review.md](docs/changes/2026-11-interfaz-prototipo/p8/review.md) |
| 20/11/2026 | 56 · feat(ui): Tareas con filtro en píldora, tarjetas y tareas hechas tachadas (P9) | [2026-11-interfaz-prototipo/p9/review.md](docs/changes/2026-11-interfaz-prototipo/p9/review.md) |
| 21/11/2026 | 57 · docs(ui): cierre de la serie de interfaz con recorrida final y preguntas abiertas (C1) | [2026-11-interfaz-prototipo/c1/review.md](docs/changes/2026-11-interfaz-prototipo/c1/review.md), [2026-11-interfaz-prototipo/p5/review.md](docs/changes/2026-11-interfaz-prototipo/p5/review.md) |
| 21/11/2026 | 58 · feat(ui): decisiones de C1: contraste de etiquetas y campos, turno en Vender y barra al ítem activo | [2026-11-interfaz-prototipo/c1-decisiones/review.md](docs/changes/2026-11-interfaz-prototipo/c1-decisiones/review.md) |
| 21/11/2026 | 59 · feat(ui): Vender con la disposición de Loguisoft, sin scroll de la página en escritorio | [2026-11-vender-loguisoft/review.md](docs/changes/2026-11-vender-loguisoft/review.md) |
| 21/11/2026 | 60 · feat(ui): Productos con menú de acciones por fila y tabla de 8 columnas en escritorio | [2026-11-productos-escritorio/review.md](docs/changes/2026-11-productos-escritorio/review.md) |
| 21/11/2026 | 61 · feat(ui): Productos en tarjetas en el celular y stock en singular para una unidad | [2026-11-productos-celular/review.md](docs/changes/2026-11-productos-celular/review.md) |
| 25/11/2026 | 62 · feat(ui): Cobros, Ventas (listado) y Pérdida por mermas | [2026-11-cobros-ventas-mermas/review.md](docs/changes/2026-11-cobros-ventas-mermas/review.md) |
| 25/11/2026 | 63 · fix(ui): pendientes técnicos (PR 1 de 3) | [2026-11-pendientes-tecnicos/review.md](docs/changes/2026-11-pendientes-tecnicos/review.md) |
| 25/11/2026 | 64 · refactor(ui): limpieza de styles.css y commerce.css (PR 2 de 3) | [2026-11-limpieza-styles/review.md](docs/changes/2026-11-limpieza-styles/review.md) |
| 25/11/2026 | 65 · test(ventas): verify-cash-commerce al flujo actual de Vender (PR 3 de 3) | [2026-11-verify-cash-commerce-vender/plan.md](docs/changes/2026-11-verify-cash-commerce-vender/plan.md), [2026-11-verify-cash-commerce-vender/review.md](docs/changes/2026-11-verify-cash-commerce-vender/review.md) |
| 26/11/2026 | 66 · test(abm): verify-abm-browser a las pantallas actuales y "código de barras" en Vender | [2026-11-verify-abm-browser/review.md](docs/changes/2026-11-verify-abm-browser/review.md) |
| 26/11/2026 | 67 · feat(ventas): modal "Cambió un precio" al confirmar una venta (RN-VEN-04) | [2026-11-cambio-de-precio/plan.md](docs/changes/2026-11-cambio-de-precio/plan.md), [2026-11-cambio-de-precio/review.md](docs/changes/2026-11-cambio-de-precio/review.md) |
| 26/11/2026 | 68 · fix(ventas): texto neutro cuando el 409 no muestra diferencias (D-139) | [2026-11-409-neutro/review.md](docs/changes/2026-11-409-neutro/review.md) |
| 27/11/2026 | 69 · feat(seguridad): F3.8 PR A, sesión, bloqueo, auditoría de accesos y cierre con la caja | [2026-11-f3-8-seguridad/plan.md](docs/changes/2026-11-f3-8-seguridad/plan.md), [2026-11-f3-8-seguridad/review-pr-a.md](docs/changes/2026-11-f3-8-seguridad/review-pr-a.md) |
| 27/11/2026 | 70 · feat(seguridad): F3.8 PR B, usuarios, auditoría de personas, purga de importaciones y temporizador | [2026-11-f3-8-seguridad/plan.md](docs/changes/2026-11-f3-8-seguridad/plan.md), [2026-11-f3-8-seguridad/review-pr-b.md](docs/changes/2026-11-f3-8-seguridad/review-pr-b.md), [2026-11-interfaz-prototipo/c1/review.md](docs/changes/2026-11-interfaz-prototipo/c1/review.md), [2026-11-interfaz-prototipo/p7/review.md](docs/changes/2026-11-interfaz-prototipo/p7/review.md) |
| 01/12/2026 | 71 · feat(clientes): cuenta corriente, consentimiento, DNI único y alta de la vendedora (F3.1, PR A) | [2026-11-f3-1-clientes/plan.md](docs/changes/2026-11-f3-1-clientes/plan.md), [2026-11-f3-1-clientes/review.md](docs/changes/2026-11-f3-1-clientes/review.md) |
| 01/12/2026 | 72 · feat(clientes): anonimización del cliente (F3.1, PR B) | [2026-11-f3-1-clientes/plan-pr-b.md](docs/changes/2026-11-f3-1-clientes/plan-pr-b.md), [2026-11-f3-1-clientes/review-pr-b.md](docs/changes/2026-11-f3-1-clientes/review-pr-b.md) |
| 01/12/2026 | 73 · feat(clientes): domicilio del responsable en la leyenda del art. 6 | [2026-11-f3-1-clientes/review.md](docs/changes/2026-11-f3-1-clientes/review.md), [2026-12-leyenda-domicilio/review.md](docs/changes/2026-12-leyenda-domicilio/review.md) |
| 02/12/2026 | 74 · feat(migracion): apertura de stock y de saldos de clientes con acta (F3.7, PR A) | [2026-12-f3-7-migracion/plan.md](docs/changes/2026-12-f3-7-migracion/plan.md), [2026-12-f3-7-migracion/review.md](docs/changes/2026-12-f3-7-migracion/review.md) |
| 02/12/2026 | 75 · feat(migracion): ajustes del acta de apertura y localidad en la leyenda (D-145) | [2026-12-f3-7-ajustes-acta/review.md](docs/changes/2026-12-f3-7-ajustes-acta/review.md), [2026-12-f3-7-migracion/review.md](docs/changes/2026-12-f3-7-migracion/review.md) |
| 02/12/2026 | 76 · feat(respaldo): respaldo cifrado diario, restauración de prueba y aviso en el inicio (D-146) | [2026-12-f3-7-migracion/review.md](docs/changes/2026-12-f3-7-migracion/review.md), [2026-12-respaldo-cifrado/plan.md](docs/changes/2026-12-respaldo-cifrado/plan.md), [2026-12-respaldo-cifrado/review.md](docs/changes/2026-12-respaldo-cifrado/review.md) |
| 02/12/2026 | 77 · feat(respaldo): aviso amarillo si falla la copia local o el borrado de las viejas, y graves en rojo (D-147) | [2026-12-respaldo-aviso-leve/plan.md](docs/changes/2026-12-respaldo-aviso-leve/plan.md), [2026-12-respaldo-aviso-leve/review.md](docs/changes/2026-12-respaldo-aviso-leve/review.md) |
| 03/12/2026 | 79 · test(ventas): ningún test que vende depende del día de la semana | [2026-12-tests-sin-dia-de-semana/review.md](docs/changes/2026-12-tests-sin-dia-de-semana/review.md) |
| 03/12/2026 | 78 · fix(auth): verify-auth intermitente, 15 s en las transacciones de auth y orden forzado | [2026-12-verify-auth-intermitente/plan.md](docs/changes/2026-12-verify-auth-intermitente/plan.md), [2026-12-verify-auth-intermitente/review.md](docs/changes/2026-12-verify-auth-intermitente/review.md) |
| 03/12/2026 | 80 · test(migraciones): semilla exacta de descuentos y ticket-db autónomo | [2026-12-test-semilla-y-ticket-db/review.md](docs/changes/2026-12-test-semilla-y-ticket-db/review.md) |
| 03/12/2026 | 81 · docs(migracion): registra D-148 y D-149 y el borrador del PR B de F3.7 | [2026-12-f3-7-migracion/plan-pr-b.md](docs/changes/2026-12-f3-7-migracion/plan-pr-b.md) |
