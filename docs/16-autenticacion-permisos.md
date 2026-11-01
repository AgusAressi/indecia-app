# Inicio de sesión y permisos implementados

## Entrega

Login y logout, restauración de sesión al recargar, cambio de contraseña y cambio obligatorio de contraseña inicial. Gestión de usuarios por superadmin: crear cuentas, cambiar rol y activar/desactivar con revisión previa. No existe registro público ni cuentas predeterminadas. Bootstrap inicial por terminal interactiva sin mostrar contraseña; solo se permite antes de existir usuarios.

Roles SUPERADMIN, ADMIN y SELLER con mapa explícito de permisos. SUPERADMIN administra usuarios y configuración; ADMIN tiene acceso financiero sin esas dos capacidades; SELLER tiene operaciones y ámbitos propios del día/cobro de venta, sin permisos financieros generales. El guard del servidor deniega rutas sin permiso declarado por defecto, salvo health/readiness/login y endpoints explícitos de sesión. La interfaz usa los permisos devueltos por el servidor para mostrar navegación, sin selector ficticio de roles.

Los ámbitos sales.read.own.today y sales.read.for.payment son capacidades definidas; los filtros por vendedor, fecha y campos se implementarán junto con los endpoints de ventas. No se afirma que existan módulos financieros o de venta todavía.

## Sesiones y seguridad

Contraseñas Argon2id (64 MiB, tres iteraciones, paralelismo uno); mínimo 12 y máximo 128 caracteres. Sesiones opacas aleatorias de 256 bits, persistiendo solo hash del token, expiración absoluta de ocho horas y revocación. Cookie HttpOnly, SameSite Strict, Secure en producción. No se guardan tokens en localStorage/sessionStorage. El token CSRF queda en memoria del cliente; mutaciones exigen Origin exacto y token CSRF salvo login, que exige Origin.

Cada solicitud autenticada consulta rol/estado actual. Contraseña nueva revoca sesiones anteriores y crea una nueva; cambio de rol/estado revoca sesiones. Administración privilegiada revalida actor en transacción y protege el último superadmin activo; no permite autodesactivación o autodegradación. Se auditan creación/cambio de cuenta, inicio de sesión y cambio de contraseña, sin credenciales.

Límites persistentes en MySQL: cinco intentos por usuario y treinta por IP por ventana de quince minutos, incluidos los exitosos; contraseña actual tiene límites separados. IP de conexión directa, sin confiar indiscriminadamente en cabeceras de proxy. Un proxy de producción requiere definición explícita. Mensajes de credenciales incorrectas genéricos, errores internos sin SQL/secretos y cabeceras sensibles redactadas en logs.

## Datos y migración

Migración aditiva 202611010001_auth: User.mustChangePassword, Session y LoginThrottle, con índices y FK. No se alteró la migración inicial ni se borraron datos previos. No se crearon cuentas reales de Agustín, la dueña o la vendedora. Cada uno elegirá su contraseña; no solicitarlas en chat.

## Verificación

- Typecheck y build frontend/backend pasan.
- Seis pruebas backend (dos de salud y cuatro de autenticación) y dos frontend pasan.
- Integración con MySQL real: los tres roles, prohibiciones de administrador/vendedor, protección por defecto, CSRF/Origin, token hash, cambio inicial y revocación de otras sesiones, logout, caducidad, cambios de rol/estado y límites de login. Cuentas sintéticas y sesiones eliminadas al finalizar.
- Chromium real vía proxy Vite: login, cambio obligatorio, sesión al recargar, creación de vendedor por superadmin, logout y login del vendedor, navegación restringida y vista móvil de 390 px sin desbordamiento horizontal. Se comprobó cookie HttpOnly y ausencia de almacenamiento persistente del cliente. Capturas locales fuera del repositorio, sin usuarios reales.
- Revisión independiente corrigió creación de claves de rate-limit tras bloquear una IP; no quedaron hallazgos bloqueantes detectados en esa revisión.
- npm audit de la instalación actual informó cero avisos; no es garantía permanente.

CI quedó configurada para migrar MySQL efímero y ejecutar pruebas integradas; no se ejecutó GitHub Actions desde esta sesión. Todo está en el checkout local, sin commit/push ni publicación.

## Límites restantes

Recuperación de contraseña olvidada, MFA, invitaciones por correo y sesiones listables/revocables individualmente no forman parte de esta entrega. El primer acceso requiere bootstrap manual seguro; no se inventaron credenciales. Hosting/HTTPS y configuración TLS de MySQL remoto se resolverán en la etapa de despliegue, antes de producción.
