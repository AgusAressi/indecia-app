# Base técnica implementada y estado de validación

**Registro histórico:** el bloqueo se resolvió; ver [validación posterior](15-validacion-entorno.md).

Fecha de trabajo: 31/10/2026, hora de Argentina. El entorno puede registrar instantes UTC del 01/11. Este documento actualiza las referencias anteriores a documentación sin código.

## Implementado

Workspace npm con versiones fijadas y lockfile. Node 24.19, React/React DOM 19.2, TypeScript 5.9.3, Vite 7.3.7, Fastify 5.12.7 y Prisma 7.10.1 con adaptador MariaDB compatible con MySQL. MySQL 8.4.7 local mediante Compose. Estas herramientas concretan la propuesta técnica para esta primera base; no se contrató hosting ni se desplegó producción.

Interfaz responsive inicial, navegación de módulos informativa y estados de API/base; sin datos ficticios ni operaciones de negocio. API limitada a health/readiness; sin autenticación ni endpoints financieros. Configuración local ignorada con credenciales generadas fuera de Git. Esquema de núcleo comercial, inventario, cobros, cuentas y aperturas; no representa implementación de todos los módulos.

Se conservan las reglas pendientes de redondeo/descuentos y no se codifican decisiones comerciales sin acuerdo. Falta implementar sesiones/permisos, promociones, venta transaccional, importadores, compras/deuda/gastos y demás interfaces.

## Evidencia

- Instalación npm y reinstalación reproducible con npm ci realizadas; manifiestos y lockfile presentes.
- Frontend: TypeScript y compilación pasan tras instalación limpia. Backend: la compilación inicial pasó con artefactos generados previos; después de npm ci, typecheck falla por cliente Prisma aún no generado (sin export PrismaClient). La compilación reproducible del backend queda bloqueada hasta db:generate, no se declara validada.
- Dos pruebas de API verifican liveness independiente, readiness positiva/negativa, repetición de chequeo y ausencia de credenciales en error.
- Vite arrancó y devolvió HTML de Indecia App mediante petición local. No se ejecutó prueba visual de navegador ni se afirma circuito operativo.
- MySQL local inició saludable; consulta real SELECT 1 respondió correctamente y se verificó que hay cero tablas de aplicación. No está migrado.
- Auditoría npm posterior a actualización: cero avisos en el registro consultado. No garantiza ausencia futura de vulnerabilidades.
- Prisma CLI generate/validate bloqueados por HTTP 403 del proxy al dominio oficial de motores. No se omitió verificación TLS ni de checksum. La validación alternativa getDMMF con WASM oficial 7.10.1 aceptó los 38 modelos; no equivale a aplicar migración en MySQL.

## Bloqueo y continuación

Se guardó en borrador acceso a `binaries.prisma.sh`, preservando presets y sin agregar secretos. El usuario debe revisar/guardar ajustes y publicar el entorno para aplicar configuración. Un borrador guardado no prueba acceso de red efectivo.

Después de que se habilite, ejecutar desde raíz `npm run db:generate` y `npm run db:validate`. Generar la migración inicial desde esquema vacío con Prisma, revisar restricciones complementarias, aplicarla con `npm run db:migrate` y comprobar idempotencia repitiendo deploy. No usar reset ni db push para simular una migración revisada. Iniciar API y verificar `/health`, `/ready` y proxy Vite; añadir verificación real de restricciones en base local. Registrar los resultados antes de declarar lista esta etapa.

Todo permanece en el checkout local, sin commit/push ni publicación en GitHub. Archivos originales de usuarios permanecen fuera del checkout. No se migraron datos reales.

Se guardaron install_script (npm ci y configuración local) y start_skill (arranque, comprobaciones y bloqueo actual) en borrador de entorno. La persistencia fue confirmada; no se aplicaron ni publicaron automáticamente. Las migraciones y el arranque integrado siguen pendientes de acceso al motor oficial.
