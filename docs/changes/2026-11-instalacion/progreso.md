# OPS-04b · Progreso (para retomar)

> Corte seguro el 17/11/2026 a pedido de Agus (apagaba el equipo). Rama `tp2/ops-04b-instalacion`, sin PR todavía.

## Hecho
- **Código de D-136**, con `apps/api/test/ops.test.ts` (4 tests que pasan):
  - `WEB_DIST` obligatorio con `NODE_ENV=production`;
  - `TRUST_PROXY_LOOPBACK` (confía solo en 127.0.0.1);
  - `SEND_HSTS` (solo en producción);
  - la versión instalada en `/api/health`, leída de `apps/api/version.json` (`src/version.ts`).
- **Scripts:**
  - `scripts/ops/instalar.ps1`: versión aprobada por parámetro; `-Volver`; `-SinServicio` solo para el ensayo; registro en `instalaciones.log`;
  - `scripts/ops/eco-encabezados.mjs`: la prueba de Tailscale Serve;
  - `scripts/ops/indecia-servicio.xml`: la plantilla de WinSW, sin probar con un servicio real;
  - `scripts/ops/usuarios-mysql.sql`: la base y los dos usuarios, sin claves.
- **Hallazgo del ensayo, corregido** (`apps/api/src/database.ts`):
  - **El problema:** con MySQL 8.4, un usuario nuevo (`caching_sha2_password`) no se conectaba desde la app (`ER_CANNOT_RETRIEVE_RSA_KEY`). En la PC del local habría fallado después de cada reinicio de MySQL.
  - **La corrección:** `allowPublicKeyRetrieval` solo si la base está en 127.0.0.1 o localhost.
- **Ensayo, hecho** en un clon de prueba, con `indecia-test-db`, la base `indecia_ensayo_dev`, el usuario de la app `ensayo_app` (solo DML) y el de migraciones `ensayo_migrate`:
  - **Frenan bien:** una versión que no está en `main`, una versión inexistente, `DATABASE_URL` con root y una actualización sin confirmar el respaldo;
  - **Primera instalación:** 22 migraciones con el usuario de migraciones, con una clave con caracteres especiales. La versión queda registrada;
  - **La API instalada,** en producción y con el usuario de solo datos: `/api/health` con la versión, la web con CSP y caché, `no-store` en `/api`. Antes del arreglo de la clave pública, `/api/ready` fallaba;
  - **Actualización sin migraciones:** queda registrada la versión anterior.

## Falta (en este orden)
1. **Rehacer el ensayo:** el clon de prueba está en el scratchpad y no sobrevive al reinicio. Se rehace con un clon `--bare` cuyo `main` es la rama, y el clon con `-b main`.
   - **Comprobaciones:**
     - levantar la versión actual con `ensayo_app` y ver que `/api/ready` da OK;
     - correr los flujos de `verify-procurement` y `verify-cash-commerce` con el usuario de solo datos;
     - comprobar que `CREATE TABLE` con `ensayo_app` falla.
   - **Actualizar a una versión con una migración ficticia:** la versión C, que existe solo en el repo de ensayo.
   - **Volver con `-Volver`:** a la versión anterior, sin migraciones, y la API sigue andando.
2. **Guía** `docs/operacion/instalacion.md`, con los dos agregados de Agus:
   - actualizar y volver;
   - la verificación en dos pasos y la clave de recuperación.
3. **`.env.example`:** ya tiene `TRUST_PROXY_LOOPBACK` y `SEND_HSTS`.
4. **Cierre:** `review.md`, `PLAN_IMPLEMENTACION.md` y `dudas.md` (D-136 hecho).
5. **Revisión y merge:**
   - la verificación completa;
   - `revisor` y `seguridad`, y `asesor-infra` sobre la guía;
   - PR, CI y merge.

## Al retomar
- **El MySQL de prueba:** Docker Desktop abierto y `indecia-test-db` levantado. Si el contenedor está detenido: `docker start indecia-test-db`.
- **Node 24:** `export PATH="$LOCALAPPDATA/nvm/v24.22.1:$PATH"`.
