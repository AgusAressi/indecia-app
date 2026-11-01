# API de Indecia App

Autenticación inicial implementada; todavía sin endpoints de negocio. No usar para operar ventas ni exponer como aplicación de producción.

Desde la raíz, instalar con `npm ci`; configurar `apps/api/.env` con una `DATABASE_URL` privada para MySQL 8.4 y no subirla a Git. Prisma 7 usa `prisma.config.ts` y carga ese archivo al ejecutar sus comandos desde este workspace. Los scripts `dev` y `start` del workspace cargan el archivo local de forma explícita. El adaptador `@prisma/adapter-mariadb` permite ejecutar el cliente sin motores nativos descargados.

La configuración actual del adaptador solo admite URL MySQL sin parámetros ni fragmentos para desarrollo local; los rechaza en vez de ignorar silenciosamente opciones TLS. Antes de conectar una base remota/producción implementar y probar TLS verificado y configuración del proveedor. No usar la configuración local como configuración segura de producción.

- `npm run db:generate -w @indecia/api`: cliente Prisma.
- `npm run db:validate -w @indecia/api`: validar esquema.
- `npm run db:migrate -w @indecia/api`: aplicar migraciones existentes; no borra ni reinicia datos. La migración inicial debe generarse y probarse antes de declarar la base preparada.
- `npm run build -w @indecia/api` y `npm test -w @indecia/api`.
- `GET /health`: proceso vivo. `GET /ready`: conexión a MySQL y tabla Role disponible. Solo respuesta genérica ante fallo, sin URL ni credenciales. No garantiza migraciones futuras completas ni circuitos comerciales.

Esquema inicial: acceso (rol/usuario), personas, clientes/proveedores, catálogo, listas de precios, stock/lotes, recepciones, ventas, cobros con componentes y aplicaciones, cuentas/turnos, aperturas, pendientes de procesador y liquidaciones. IDs BigInt y Decimal requieren DTO explícito antes de exponerlos por API. Cantidades en kg a tres decimales; no hay política de descuentos/redondeo implementada.

Faltan políticas por registro de futuros módulos comerciales, promociones configurables, deuda/pago a proveedores y gastos, importador, reglas transaccionales y toda interfaz de operación. El esquema no constituye implementación de esos flujos. Invariantes entre filas (suma componentes/aplicaciones, saldo impago, lotes correctos, turno único abierto, vigencias de precio, conciliación y monedas compatibles) requerirán servicios transaccionales y pruebas; CHECK solo cubre condiciones locales. No hay usuarios predeterminados, contraseñas, datos reales ni seed automático.

## Estado de migraciones

Acceso a motores oficiales verificado, cliente generado y esquema validado por Prisma CLI 7.10.1. Migración `202610310001_initial` aplicada en MySQL 8.4 de desarrollo y repetida sin cambios pendientes. Contiene 38 tablas operativas y 30 restricciones CHECK. Los CHECK están integrados en migration.sql; no hay archivo complementario a ejecutar manualmente.

Desde raíz: `npm run db:generate`, `npm run db:validate` y `npm run db:migrate`. No regenerar ni editar una migración ya aplicada; cualquier cambio posterior se agrega en una nueva migración. No usar reset sobre datos existentes. Ver [validación integrada](../../docs/15-validacion-entorno.md).

## Autenticación y permisos

- `POST /auth/login` con login/password; `GET /auth/me` devuelve usuario, permisos y token CSRF; `POST /auth/logout` revoca sesión.
- `POST /auth/password` con currentPassword/newPassword cambia la contraseña, revoca sesiones previas y entrega una sesión nueva. Contraseña inicial debe cambiarse antes de acceder al resto.
- Solo SUPERADMIN: GET/POST `/admin/users`, PATCH `/admin/users/:id` para rol/activo. ADMIN no administra usuarios ni configuración global. SELLER no recibe finance.read ni acceso general a históricos. Cada futura ruta de negocio debe declarar config.permission; las rutas nuevas sin política se rechazan por defecto. Los permisos de lectura propia/del día requieren filtros de servicio cuando esos módulos existan.
- Usuario en minúsculas, 3–64 caracteres ASCII alfanuméricos y `._@+-`. Contraseñas de 12–128 caracteres, hash Argon2id (64 MiB, 3 iteraciones, 1 hilo), salt aleatorio. No se devuelven hashes.
- Sesiones opacas aleatorias de 256 bits, guardadas solo como SHA-256 en base, duración absoluta de 8 horas. Cookie HttpOnly, SameSite=Strict, Secure en producción; sin localStorage. La sesión comprueba usuario activo y rol actual en cada solicitud. Cambio de contraseña/rol o baja revoca sesiones. No hay usuarios ni contraseñas predeterminadas.
- Toda mutación exige Origin igual a PUBLIC_ORIGIN. Las mutaciones autenticadas además requieren x-csrf-token de `/auth/me` o login. Configurar PUBLIC_ORIGIN exacto, por defecto http://127.0.0.1:5173 solo en desarrollo. Producción exige HTTPS explícito y NODE_ENV=production. No habilitar trustProxy ni CORS indiscriminado.
- Intentos de login persistidos por IP y login normalizado: ventana 15 minutos, máximo 30 por IP y 5 por cuenta; también cuentan éxitos. Cambio de contraseña tiene su ventana separada. Se eliminan ventanas de más de 24 h al consumir intentos; una IP bloqueada no crea nuevas claves de cuenta. Este límite puede requerir ajuste en una red compartida al probar varias cuentas.
- Errores genéricos sin datos de conexión; logs sin cuerpos y con cookies/tokens redactados. Eventos de bootstrap, login exitoso, cambio de contraseña y gestión de usuarios auditados.

### Primer superadmin

Después de migrar, ejecutar desde raíz `npm run auth:bootstrap -w @indecia/api` en una terminal interactiva. Pide usuario y contraseña oculta, no acepta secretos en argumentos ni crea credenciales por defecto. Solo funciona antes de existir cualquier usuario. Al ingresar se obliga a cambiar la contraseña; después el superadmin crea las otras cuentas desde la interfaz. No hay recuperación pública de contraseña en esta entrega; registrar un procedimiento administrativo separado antes de producción.
