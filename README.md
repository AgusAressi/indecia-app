# Indecia App

Repositorio: [AgusAressi/Indecia_front](https://github.com/AgusAressi/Indecia_front), antes llamado Indecia. Actualmente contiene frontend y backend; la carpeta local puede seguir llamándose Indecia.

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
