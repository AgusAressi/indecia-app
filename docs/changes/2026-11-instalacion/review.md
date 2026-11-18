# OPS-04b · Primera instalación en la PC servidor · Review

> Rama `tp2/ops-04b-instalacion`. Plan aprobado por Agus el 17/11/2026 (`plan.md`), con dos agregados: versión aprobada por
> parámetro y registrada, y verificación en dos pasos. Paso 2 del orden (D-135). Sin migración de base.

## Qué se hizo
- **D-136 en la API:**
  - **`WEB_DIST` obligatorio** con `NODE_ENV=production`;
  - **`TRUST_PROXY_LOOPBACK=true`:** la IP sale de `X-Forwarded-For` solo si la conexión viene de `127.0.0.1`;
  - **`SEND_HSTS=true`:** HSTS de un año, solo en producción y sin `includeSubDomains`.

  Las dos variables se prenden según la prueba de Serve de la guía (9.1).
- **Versión instalada:** el script deja `apps/api/version.json`, ignorado por git, y `/api/health` informa `commit`, `ref` e `installedAt`.
- **`scripts/ops/instalar.ps1`:**
  - instala solo una versión que esté en `origin/main`, pasada por parámetro;
  - controla todo antes de tocar nada y pide confirmar el respaldo si ya hay una instalación;
  - **orden:** detiene el servicio; checkout, `npm ci`, `prisma generate` y build; migraciones con el usuario de migraciones (la clave se pide y no se guarda); registra la versión; arranca y espera `/api/health` con el commit nuevo;
  - `-Volver` instala una versión anterior sin migraciones;
  - todo queda en `instalaciones.log`.
- **`scripts/ops/usuarios-mysql.sql`:** la base y los dos usuarios, sin claves.
- **`scripts/ops/indecia-servicio.xml`:** la plantilla de WinSW.
- **`scripts/ops/eco-encabezados.mjs`:** la prueba de Serve.
- **Guía `docs/operacion/instalacion.md`:**
  - del relevamiento a la comprobación final, con actualizar, volver y qué hacer si falla;
  - cada paso con "Cómo sé que funcionó" y "Si no funciona";
  - la verificación en dos pasos de la cuenta de Indecia, con códigos y claves en el gestor y en papel.

## Desvíos y por qué
- **`apps/api/src/database.ts`, hallazgo del ensayo:**
  - **El problema:** con MySQL 8.4, un usuario recién creado (`caching_sha2_password`) no podía conectarse desde la app (`ER_CANNOT_RETRIEVE_RSA_KEY`). En desarrollo no aparecía porque el usuario de prueba ya tenía la autenticación en caché; en el local habría fallado después de cada reinicio de MySQL.
  - **La corrección:** `allowPublicKeyRetrieval` solo con la base en la misma PC.
- **El servicio de Windows no se ensayó con un servicio real:** instalar un servicio cambia la configuración de Windows de la PC de desarrollo. La guía lo marca y pide comparar la plantilla con el README de la versión de WinSW.
- **`-SinServicio` también sirve para la primera instalación,** antes de crear el servicio (guía, paso 7).
- **`-Volver` a la misma versión instalada ahora frena:** antes reinstalaba. Salió en el ensayo.

## Verificación (Node 24, datos ficticios)
- **`apps/api/test/ops.test.ts`:**
  - la IP real solo desde el proxy local;
  - HSTS solo si se pide;
  - la versión en `/health`;
  - `readInstalledVersion` con un archivo mal formado;
  - sin `WEB_DIST` en producción, no arranca.
- **Ensayo en esta PC,** con un clon de prueba, `indecia-test-db` y los usuarios `ensayo_app` (solo DML) y `ensayo_migrate`:
  - **frena antes de cambiar nada con:**
    - una versión fuera de `main` o inexistente;
    - root en `DATABASE_URL`;
    - el respaldo sin confirmar;
    - una versión anterior sin `-Volver`;
  - **primera instalación:** las 22 migraciones, con una clave con caracteres especiales;
  - **actualización** sin migración y con una migración ficticia;
  - **vuelta atrás con `-Volver`:** la versión anterior funciona con la base que ya tiene la tabla nueva;
  - **la app en producción con el usuario de solo datos:** `/api/ready` OK, web, `no-store` y login (401 o 403 según corresponde);
  - **los 5 `verify-*.mjs` pasan con el usuario de solo datos,** en bases nuevas migradas con el usuario de migraciones;
  - **`CREATE TABLE` y `DROP TABLE`** con el usuario de la app dan "denied".
- **Verificación completa** (typecheck, `npm test`, build, `verify` y MySQL): el resultado va en la descripción del PR.

## Revisión
- Se completa con `revisor`, `seguridad` y `asesor-infra`.

## Lo que queda para Agus
- Paso 0 de la guía y la prueba de Serve (9.1) en su PC, antes de ir al local.
- La instalación en la PC del local con datos ficticios, siguiendo la guía.
- Antes de los datos reales: el disco cifrado, F3.8, el respaldo y la cuenta propia del servicio.
