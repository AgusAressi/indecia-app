# Validación del entorno publicado

Comprobación posterior a la publicación, sin publicar nuevos cambios ni modificar selección de repositorios. Este resultado reemplaza los bloqueos históricos documentados en 14-base-tecnica.md. Hora de Argentina: 31/10/2026; instantes UTC del entorno: 01/11/2026.

## Resultados confirmados

- Política de red vigente y aplicada incluye binaries.prisma.sh. Descarga oficial con verificación conservada; Prisma CLI genera cliente 7.10.1 y valida esquema sin errores.
- MySQL 8.4 local arrancó saludable. Migración inicial revisada y aplicada: 38 tablas de aplicación, además del historial de migraciones Prisma; 30 CHECK locales. Segunda aplicación: sin migraciones pendientes. Archivo SQL guardado en apps/api/prisma/migrations/202610310001_initial/migration.sql.
- Typecheck y compilación de ambos workspaces pasaron después de generar cliente. Dos pruebas de API pasaron, ninguna omitida.
- Arranque integrado npm run dev verificado. API /health y /ready devolvieron 200. Frontend devolvió HTML con 200 y su proxy /api/ready devolvió 200. Son comprobaciones HTTP locales, no prueba visual de navegador ni prueba de negocio.
- MySQL aceptó una lista con descuento 10% y rechazó 101% con error de CHECK 3819. La transacción se revirtió; no se conservaron esos registros de prueba.

## Límites

Entorno de desarrollo preparado para continuar programación. No hay autenticación ni operación comercial completa, no se migraron datos reales, no se desplegó producción ni se subió código a GitHub. Otros invariantes entre filas requieren servicios transaccionales y pruebas futuras. Ninguna aprobación operativa de la dueña se presume.

## Repetición

En el checkout existente: npm ci; npm run setup:local; npm run db:up; npm run db:generate; npm run db:validate; npm run db:migrate; npm run typecheck; npm test; npm run build; npm run dev. Conservar archivos .env privados y volumen de MySQL. No recrear migración inicial ni reaplicar los borradores históricos.

La configuración guardada del entorno todavía puede contener texto histórico sobre el bloqueo. Para el estado actual prevalecen este documento y README; no se reescribieron ni publicaron los ajustes durante esta comprobación.
