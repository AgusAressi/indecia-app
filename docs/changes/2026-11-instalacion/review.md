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
- **El orden de la guía cambió respecto del plan:** Tailscale (sin publicar) va antes del `.env`, porque `PUBLIC_ORIGIN` necesita la dirección `ts.net`. Lo pidió `asesor-infra`.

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
- **`seguridad`: sin bloqueantes.** Corregidos los tres importantes:
  - **permisos de las carpetas:** `icacls` con SID, para que solo los administradores y el sistema puedan modificarlas (evita que otro usuario de la PC escale a SYSTEM a través del servicio);
  - **prueba de `X-Forwarded-For` falseado** en la 10.1, que es la condición para prender `TRUST_PROXY_LOOPBACK`;
  - **las variables de ensayo** se aceptan solo con `-Ensayo`.

  También los menores: línea principal de `main`, rama fija, patrón de versión, `ZeroFreeBSTR`, la URL mal formada sin mostrarla y `-SinServicio` con el servicio ya existente.
- **`revisor`: un bloqueante, corregido.** La sección 14 mandaba a usar `-Volver` cuando el script lo rechaza; ahora distingue según el paso en que falló.
  - **Importantes corregidos:**
    - `/api/ready` en la comprobación de salud;
    - `-Volver` solo si el PR dice que es compatible;
    - "Run unattended" de Tailscale;
    - el mensaje cuando falta el servicio.
  - **Menores:** corregidos.
- **`asesor-infra`: 8 correcciones antes de usar la guía, todas aplicadas:**
  - el puerto 33060 de MySQL y su regla de firewall;
  - "Run unattended";
  - la prueba de reinicio, que pasó a la comprobación final;
  - Tailscale antes del `.env` (lo pide `PUBLIC_ORIGIN`);
  - la clave de BitLocker fuera de `C:`;
  - las verificaciones del cifrado (`Get-BitLockerVolume` y comparar los 48 dígitos), y en el relevamiento, un disco ya cifrado con una clave desconocida;
  - la verificación de la hibernación.

  **Además:** bloqueo con protector de pantalla, hora, `.ssh\config` en ASCII, SIDs, el estado de Funnel, `--env-file=.env`, `Unblock-File`, BitLocker y la BIOS, y pegar el SQL de a una sentencia.

  **Descartado:** el riesgo de que PowerShell 5.1 leyera mal los acentos. El script tiene BOM y el ensayo se corrió con `powershell.exe` 5.1.
- **Segunda pasada:**
  - **`seguridad`:** sin bloqueantes. Aplicados sus dos menores: `-SinServicio` frena si el servicio existe, también con `-Ensayo`, y el 9.5 avisa qué permisos necesita la cuenta propia del servicio.
  - **`revisor`:** encontró un bloqueante nuevo en el XML del servicio. Al escribir el comentario, el `` de la ruta `appspi` se volvió un carácter de control.
    - **Al corregirlo apareció otro:** un comentario XML no puede contener `--`.
    - **Los dos están arreglados.** El XML pasa la validación de un parser y no queda ningún byte de control en los archivos del cambio.
- **Pregunta para Agus (`revisor` I6):** el plan decía fijar la versión y el hash de WinSW en la guía. Como bajarlo desde acá requiere tu permiso, la guía te pide que me pases la versión y el hash antes de usarlo, yo los comparo con la publicada y quedan anotados en la guía.
- **Ensayo de las correcciones** (base nueva):
  - **frena con:** una variable de ensayo sin `-Ensayo`, `-Ensayo` sin `-SinServicio`, `PUBLIC_ORIGIN` fuera de `ts.net`, una rama, una versión inválida, un commit fuera de la línea principal, el respaldo sin SI y `-Volver` a la misma versión o a una anterior sin `-Volver`;
  - **pasa:** la instalación con health y ready, y la vuelta atrás.

## Lo que queda para Agus
- Paso 0 de la guía y la prueba de Serve (9.1) en su PC, antes de ir al local.
- La instalación en la PC del local con datos ficticios, siguiendo la guía.
- Antes de los datos reales: el disco cifrado, F3.8, el respaldo y la cuenta propia del servicio.
