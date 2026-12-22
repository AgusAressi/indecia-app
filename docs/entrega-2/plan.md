# Entrega 2 del curso · plan

> 03/12/2026 · Prioridad de la Entrega 2 (Agus y Mati, en conjunto). QA-PROC y el PR B de F3.7 quedan en pausa hasta
> que estén terminadas la demo y la función con IA (ver "Pendientes", cambiado el 04/12). Cada paso tiene un plan corto y el ok de Agus antes de crear algo con costo o de publicar.
>
> **Cambio de fecha (Agus, 04/12):** la Entrega 2 cierra el **martes 22/12/2026 a las 23:59** y se entrega el
> **22/12** (antes, 21/12). Las fechas de la tabla eran objetivos para el 08/12.

| Paso | Qué | Fecha | Estado |
|---|---|---|---|
| 1 | Repo público `indecia-app` con el historial reescrito, sin datos reales | 03/12 | **Publicado el 04/12**, con la regla de `main` activa (ver el informe). Lo entregado es el commit de la etiqueta `entrega-2`; la sincronización anterior fue `763c3d5` (10/12). Se sincroniza hasta la entrega (22/12) y ahí se etiqueta `entrega-2` |
| 2 | Demo pública con datos ficticios, desplegada desde el repo público | 04/12 | **Plan aprobado el 09/12** (Railway Hobby, D-152 y D-153). **Desplegada el 22/12** en la prueba gratuita de Railway (ver "Despliegue real (22/12)") |
| 3 | Promoción sugerida con IA para lotes que vencen pronto (RF-VTO-07) | 04/12 | **No entra en la entrega del 22/12** (Agus: no apurarla sin revisión completa). Todavía no hay código: falta el plan corto y pasa por `seguridad` |
| 4 | Evidencia en `docs/entrega-2/evidencia/` (capturas y logs de la demo) | 05/12 | **Tomada el 22/12** con los tres usuarios (ver `evidencia/README.md`). Agus aprobó las 10 capturas el 22/12 |

## Paso 1 · repo público con el historial reescrito (D-150)

**Aprobado por Agus el 03/12/2026, con las tres recomendaciones.**
- Nombre: `indecia-app`.
- Se publica **solo `main`**: los mismos commits, en el mismo orden y con sus fechas de autor y de commit.
  - Las demás ramas no se publican.
  - Los PRs y sus descripciones no viajan. Los mensajes "Merge pull request #N" quedan como texto, y en el repo
    público esos números no llevan a nada. La sección "Cómo se desarrolló" del README apunta a los `plan.md` y
    `review.md`.
- **Qué cambia la reescritura** (`scripts/publicar/`, con `git filter-branch`, que viene con git):
  1. Se sacan de todo el historial las carpetas `capturas*` de `docs/changes/`. Las primeras se sacaron contra la base
     local con la importación real, y revisarlas una por una sería mirar datos reales.
  2. En los cinco archivos que corrigió `65e0c2e` (D-31: cifras reales del histórico de Loguisoft y el correo del
     negocio), cada línea vieja se reemplaza por la nueva de ese commit, en todas las versiones anteriores.
  3. Los autores y committers que no son `noreply` pasan a "Agustin Aressi" con su dirección `noreply` de GitHub.
     Los merges hechos por GitHub (`noreply@github.com`) quedan como están.
- **Los valores reales nunca se escriben en ningún archivo del repo.** `preparar_mapa.py` los toma del historial
  privado mientras corre (el diff de `65e0c2e` y los autores) y los guarda en un JSON temporal fuera del repo.
- **Control** (`control.py`), sobre cada versión de cada archivo y sobre los mensajes y autores:
  - secretos;
  - los valores que quitó `65e0c2e` y los correos de autor;
  - correos que no sean de dominios de ejemplo;
  - CUIT, con su dígito verificador;
  - DNI y teléfonos;
  - nombres de personas fuera de tests, scripts, semillas y muestras.

  Todo sale enmascarado. El informe está en [`informe-historial.md`](informe-historial.md).
- **Después del ok de Agus sobre el informe:** se crea `indecia-app` **privado** y se sube `main`. Agus lo mira, y
  solo con otro ok se hace público.

### Sincronización hasta la entrega (22/12)
**Al entregar (22/12; regla de Agus del 09/12):** se etiqueta en el repo público el commit entregado como `entrega-2` y **se frena
la sincronización hasta que haya nota**. La etiqueta se crea con un push común de esa sola etiqueta (`git push origin
refs/tags/entrega-2`), sin tocar `main`. Es una etiqueta anotada (`git tag -a`) y la sube la sesión principal
(pedido de Agus del 09/12). Mientras no haya nota no se corre `sincronizar.sh --subir`, así lo que ven
los profesores (el repo y la demo, que se despliega desde `main`) es lo entregado.

El repo privado sigue siendo donde se trabaja. Al público pasa lo que ya está mergeado en `main`, con
`bash scripts/publicar/sincronizar.sh <carpeta> [--subir]`. `<carpeta>` va fuera de cualquier repo y de OneDrive: el
script lo controla. Hace esto, y cualquier paso que falle corta con `FRENAR` y no sube nada:
1. **Reescribe `main` completa desde cero** (`reescribir.sh`). Es determinista: la misma entrada da los mismos
   hashes, y se comprobó con dos corridas sobre la misma `main`. Los valores reales salen de `mapa.json` y del archivo
   local de nombres; el control usa una clave local (`~/.indecia-publicar/clave-control`) para comparar hallazgos sin
   escribir sus valores. Si aparece un correo de autor que no estaba hasta
   `2e33c8e` (por ejemplo, de Mati), frena en lugar de ponerlo a nombre de Agus.
2. **Continuidad:** lo publicado tiene que ser ancestro de la `main` reescrita (`git merge-base --is-ancestor`). Si
   no lo es, subirlo pediría un `push --force`: **se frena y se le avisa a Agus.**
3. **Control con diferencia:** corre `control.py` y lo compara con `docs/entrega-2/control-aprobado.json`, que es el
   control aprobado y está enmascarado. Frena ante cualquier hallazgo, nombre, autor o **binario nuevo**. Un binario
   se compara por su hash, así que toda imagen nueva frena, también las de la evidencia (paso 4). Para aprobar
   algo nuevo, Agus lo mira y se actualiza `control-aprobado.json` en un PR.
4. **Push común**, solo con `--subir`: avance rápido, nunca `-f` ni `+`. Para la segunda ronda del 04/12, ver
   "Lo que sigue" en el informe.
5. **Al terminar**, se borran el clon privado y `mapa.json`, que tiene los valores reales.

**Control en cada PR del privado (Agus, 10/12).** El 09/12 la sincronización frenó por 6 falsos positivos del PR de la
demo (#88) que ya estaban mergeados: hosts de Tailscale inventados en tests, nombres de variables con forma de
contraseña y dos contraseñas ficticias. Para que un hallazgo se corrija en la rama y no en el historial:
- **CI:** el job `control-publicacion` corre `scripts/publicar/control_pr.py` sobre lo que agrega cada PR (líneas
  nuevas, binarios nuevos y mensajes de commit) con las reglas que no usan valores reales (`reglas.py`, compartidas
  con `control.py`). Un tipo de los que nunca se aprueban, o un `secreto:`, hace fallar el CI; los demás tipos salen
  como aviso, porque la sincronización va a frenar hasta que Agus los apruebe. Los valores ficticios que ya están
  aprobados se listan en `reglas.py` (`FICTICIOS_APROBADOS`), porque el CI no tiene la clave del control.
- **Solo en la sincronización:** las reglas que necesitan los valores reales (`mapa.json`: datos quitados, nombres
  reemplazados, montos y dirección) y la comparación con el control aprobado por id.
- **Lo que ya entró al historial** se saca con `reemplazos/indice.json` y `reemplazo_blob`: una sola versión de un
  archivo se reemplaza por la versión corregida que ya está en el privado. Solo para versiones posteriores a lo
  publicado: antes, a mano, se comprueba que el archivo no existía con ese valor en lo publicado
  (`git log <commit privado de lo publicado> -- <archivo>` vacío o sin el valor), y la continuidad de
  `sincronizar.sh` garantiza que lo publicado no cambia de hash. Así se sacaron los 6 del #88 (`8d27580`).
- Para verificar un PR así antes del merge, `ORIGEN_RAMA=<rama> sincronizar.sh <carpeta>` (sin `--subir`, que lo
  rechaza) reescribe esa rama y corre el control completo.

**En el repo público:** una regla (ruleset) sobre `main` que bloquee el force push y el borrado, para que no dependa
solo del script. GitHub no permite rulesets en un repo privado con el plan gratuito, así que se crea inmediatamente
después de hacerlo público, en la misma corrida (Agus, 04/12).

Se publica antes de cada despliegue de la demo y al cerrar la entrega. La reescritura completa tarda unos 22 minutos
en Windows (`filter-branch` corre una vez por commit), así que se corre en segundo plano.

Las capturas de la evidencia salen del navegador del panel o de Playwright, en PNG sin datos de cámara ni de
ubicación. Igual frenan la sincronización hasta que Agus las apruebe.

**Decisiones del 04/12 (con el ok de la dueña):** ver el informe. Los reemplazos de la dirección, los nombres, el costo
de Loguisoft y las cifras de `docs/11` y `docs/12` corren dentro de la reescritura. Los nombres se leen de
`~/.indecia-publicar/nombres.json`, un archivo local fuera del repo que no se publica: sin él, la reescritura frena.

**Pendientes que arrancan cuando estén terminadas la demo (paso 2) y la función con IA (paso 3)** (Agus, 04/12; si
algo se cruza, la entrega tiene prioridad):
- MIG-11 (importación diaria);
- el PR B de F3.7 (apertura del corte);
- QA-PROC;
- la dirección del local pasa a configuración de la instalación, para que el código no la tenga.

**Orden (aprobado por Agus el 09/12):** QA-PROC, MIG-11, la dirección a configuración y el PR B de F3.7, siempre
después de la demo y la función con IA.

**Pendiente para después de la entrega (22/12):**
- los correos de prueba con dominios reales (`@gmail.com`, `@hotmail.com`, `@Hotmail.com.ar` y otros de los tests)
  pasan a `@example.com`, en el código (Agus, 04/12).

## Paso 2 · demo (plataforma, topes y condiciones aprobados por Agus el 09/12, D-152)
El detalle técnico de "Cómo queda" es la propuesta de la sesión principal; los usuarios de prueba y el bloqueo de
cuentas los decidió Agus el 09/12 (ver "Usuarios de prueba (Agus, 09/12)").

Se despliega **desde el repo público** (Agus, 03/12) en **Railway Hobby**, con un tope de gasto de **US$20 por mes**
y una alerta a los **US$12**. Agus crea las cuentas, carga los pagos y configura los topes; la sesión principal no
crea cuentas ni ingresa datos de pago.

**Condiciones de Agus (04/12 y 09/12):**
- solo datos ficticios, con una semilla propia de la demo;
- el enlace anda al menos hasta el **31/01/2027**;
- nada toca la PC del local, Tailscale ni la base real;
- la clave de IA va solo en la demo, en un workspace `indecia-demo` de Anthropic con límite de US$5 por mes y
  créditos **sin recarga automática**;
- un límite de uso por usuario en la sugerencia con IA;
- el reinicio nocturno restaura también las contraseñas de los usuarios de prueba, y la portada avisa que la demo se
  reinicia todas las noches.

### Despliegue real (22/12)
Las tarjetas de Agus no pudieron pagar el plan Hobby, así que la demo quedó en la **prueba gratuita de Railway** (Trial)
de una cuenta nueva (Agus, 22/12). Lo de esta sección manda sobre lo anterior del paso 2 donde no coincide.
- **Plan:** Trial, **30 días o US$5 de crédito**, lo que pase primero (desde el 22/12). No hay suscripción, tope de
  US$20 ni alerta de US$12. Agus pidió que ande **un par de días, hasta la corrección**: la condición de que el enlace
  ande hasta el 31/01/2027 ya no se cumple y, si hiciera falta más tiempo, se decide antes de que venza el crédito.
- **Nombres en Railway:** el proyecto se llama `indecia-app`, el servicio de la app `indecia-app` y el de la base
  `MySQL` (con mayúsculas), así que la referencia es `DATABASE_URL=${{MySQL.MYSQL_URL}}`. La región quedó en EU West.
- **`reinicio` se configuró a mano**, en *Settings*, porque Railway ya no deja activar *Config as Code* en servicios
  nuevos y `railway.json` se aplica solo a todo servicio del repo (por eso el primer intento arrancó la app y se cayó
  por `PUBLIC_ORIGIN`). Valores: *Custom Start Command* `npm run demo:reset`, *Cron Schedule* `0 6 * * *`, sin
  healthcheck y *Restart Policy* `Never` (con cron, Railway no reinicia). `railway.reinicio.json` queda sin uso.
- **Primer reinicio:** corrido a mano con *Run now* el 22/12; terminó bien (COMPLETED) en unos 7 minutos.
- **Verificado en el navegador (22/12):** con el Superadmin, Inicio, Productos (16 productos `DEMO-…`), Ventas
  (3 ventas, una fiada), Usuarios (los tres de prueba) y el bloqueo: "Cerrar sesiones" responde "En la demo no se
  pueden modificar usuarios."; con el Administrador, Cuentas con saldos y "Contraseñas de vendedoras"; sin errores
  en la consola. La Vendedora y el aviso de la portada, verificados el 22/12
  (capturas 01 a 05 de `evidencia/`).
- **Resultado de "A verificar en el primer despliegue":** `NPM_CONFIG_INCLUDE=dev`, `WEB_DIST`, `MYSQL_URL` por la red
  privada y las migraciones previas al despliegue andan (la app compila, migra, sirve la web y entra). El salto de
  `X-Forwarded-For` se probó el 22/12 desde una sola red (`evidencia/x-forwarded-for.txt`): con una IP falsa fija, el
  tope de 5 no saltó en 7 intentos, así que la app no parece tomar la IP que manda el cliente. Sin encabezado tampoco
  saltó: la IP que ve la app parece variar entre pedidos. En la demo no se puede contar con los topes por IP; si las IP
  del proxy son pocas, el de 30 podría ser compartido y bloquear a varios a la vez. **Sin hacer:** mirar la IP
  auditada, probar desde otra red y probar los topes de 30 por IP y 20 por usuario. `TRUST_PROXY_HOPS` queda en 1.
- **Healthcheck:** `/health` lo contesta la web (200 con el HTML), no la API; el de la API es `/api/health`, que
  responde bien. No frena la demo: se corrige con un PR después de la entrega.
- **`railway.json` deja de funcionar el 01/01/2027** (aviso de Railway: *Config as Code is deprecated*; los archivos
  existentes andan hasta esa fecha). Si la demo sigue después del 31/12, antes de esa fecha Agus carga a mano en
  *Settings* del servicio `indecia-app`: *Custom Build Command* `npm run db:generate && npm run build`,
  *Pre-deploy Command* `npm run db:deploy -w @indecia/api`, *Custom Start Command* `node apps/api/dist/server.js`,
  *Healthcheck Path* `/health` y *Restart Policy* `On Failure` con 3 reintentos, con *Builder* Railpack (los mismos
  valores de `railway.json`). En `reinicio`, *Custom Build Command* `npm run db:generate` (el de
  `railway.reinicio.json`): hoy compila con el de `railway.json`, y sin ese archivo Railpack usaría su build por
  defecto, que puede no generar el cliente de Prisma. Antes de esa fecha conviene mirar en *Settings* de `reinicio`
  qué campos dicen que vienen del archivo (pre-deploy, healthcheck) y anotarlo acá. Después se puede borrar
  `railway.json` (y `railway.reinicio.json`) por un PR.
- **Al terminar:** Agus borra el proyecto de Railway (no hay suscripción que cancelar). El aviso de respaldos de
  Inicio (D-146) se ve en la demo; sigue como decisión pendiente de Agus.

### Costo (precios del 04/12)

*Reemplazado en lo que no coincida por "Despliegue real (22/12)": se planeó para Railway Hobby.*
| Concepto | USD | ARS aprox. (techo) |
|---|---|---|
| Railway Hobby: suscripción de US$5 con US$5 de uso incluidos; uso estimado de la app y MySQL | ~8 a 12 por mes | ~$19.900 a $29.800 por mes |
| Tope de Railway (al llegar, Railway apaga los servicios) | 20 por mes | ~$49.700 por mes |
| Créditos de Anthropic (compra mínima, una vez) | 5 | ~$12.400 |

Pesos con el dólar BNA vendedor ($1.645), IVA de servicios digitales (21%) y percepción del 30% (a cuenta de
Ganancias; no se cobra si el resumen se paga con dólares propios): unos $2.484 por dólar. Es un techo: no está
confirmado que los dos proveedores estén en la lista de ARCA ni la alícuota de Ingresos Brutos de Córdoba. Hasta el
31/01/2027 son dos meses de Railway, entre US$16 y US$24.

### Cómo queda

*Reemplazado en lo que no coincida por "Despliegue real (22/12)": se planeó para Railway Hobby.*
- **Servicios del proyecto `indecia-demo` en Railway** (región US East, la más cercana):
  - `mysql`: la plantilla de MySQL de Railway;
  - `app`: la API y la web compiladas, desde `AgusAressi/indecia-app`, rama `main`;
  - `reinicio`: el mismo repo, con un cron que corre el reinicio y termina.
- **Enlace:** el dominio HTTPS que da Railway (`*.up.railway.app`). No se compra dominio.
- **Semilla de la demo** (`demo:reset`, código nuevo):
  - borra todas las tablas, corre `prisma migrate deploy` y carga datos ficticios: productos, lotes con
    vencimientos cercanos para la función con IA, clientes con nombres de fantasía y correos `@example.com`,
    proveedores, ventas y una caja;
  - crea los usuarios de prueba (Superadmin, Administrador y Vendedor; ver "Usuarios de prueba (Agus, 09/12)") con el
    usuario y la contraseña que lee de variables de Railway, así los nombres de usuario tampoco están en el repo
    público y nadie puede bloquearlos a propósito con intentos fallidos; sin cambio obligatorio en el primer ingreso;
  - **frena** si falta cualquiera de estos controles: `DEMO_MODE=true`; la base de `DATABASE_URL` es la de
    `DEMO_DATABASE_NAME`; la variable `RAILWAY_PROJECT_ID`, que pone Railway, es igual a `DEMO_RAILWAY_PROJECT_ID`;
    el host de la base es de la red privada de Railway (`*.railway.internal`) y no es local ni de Tailscale; y
    el nombre de la base no empieza con `indecia`. `railway` es el nombre de cualquier MySQL de la plantilla, así
    que solo no alcanza.
- **Reinicio nocturno:** el servicio `reinicio` corre `demo:reset` todos los días a las **3:00 de Argentina**
  (`0 6 * * *`, porque el cron de Railway va en UTC). Restaura los datos y las contraseñas de los usuarios de prueba.
  Las sesiones abiertas se cierran. Si el reinicio falla después del borrado, la demo queda sin datos hasta la
  corrida siguiente o una a mano: Agus activa en Railway el aviso por email de falla del servicio `reinicio`.
- **Migraciones al desplegar:** `app` corre `prisma migrate deploy` como comando previo al despliegue
  (`railway.json`), para que un PR con una tabla nueva (por ejemplo, el contador de la IA) no arranque sobre el
  esquema viejo hasta el reinicio. `prisma` y `tsx` son `devDependencies`: se instalan con
  `NPM_CONFIG_INCLUDE=dev`.
- **Portada:** con `VITE_DEMO_MODE=true`, el inicio de sesión muestra un aviso fijo: es una demo con datos
  ficticios, se reinicia todas las noches a las 3 (hora de Argentina) y lo que se cargue se borra.
- **Correo apagado:** sin `TICKET_EMAIL_ENABLED` ni datos de SMTP; el ticket por email queda sin enviar.
- **Logs:** los de Fastify (pino) ya salen en JSON con método, ruta, código HTTP y milisegundos, sin cookies ni
  encabezados de sesión. Se revisa que no salgan datos personales; se ven en la pestaña de logs de Railway y de ahí
  salen los de la evidencia (paso 4).
- **IP del cliente detrás del proxy de Railway:** hoy la app solo confía en un proxy local
  (`TRUST_PROXY_LOOPBACK`), así que en Railway todos los pedidos llegarían con la IP del proxy y el límite de
  intentos de inicio de sesión sería uno solo para todos. El PR de la demo suma `TRUST_PROXY_HOPS` (cantidad de
  proxies en los que se confía), que solo se usa en la demo; pasa por `seguridad`. **Que Railway agregue exactamente
  un salto no está verificado:** se comprueba en el primer despliegue, registrando `request.ip` desde dos redes
  distintas. Con un número equivocado, el límite vuelve a ser uno para todos o la IP se puede falsear.
- **Límite de la IA (paso 3), propuesta:** **20 sugerencias por usuario por día** y **200 por día en toda la demo**.
  El costo por sugerencia se confirma con el precio vigente de Haiku 5.5 en el plan del paso 3 (la estimación
  del 04/12, US$0,0002, puede estar baja: con US$0,0015 por sugerencia, 200 por día todos los días son unos US$9 por
  mes). Si no entra en los US$5, se baja el tope diario; el límite del workspace corta igual. Se cuentan en la base, se reinician con el
  reinicio nocturno, y al pasarlo la pantalla dice cuándo se puede volver a pedir. Va en el plan del paso 3.

### Variables de los servicios `app` y `reinicio`
| Variable | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `DATABASE_URL` | referencia a la del servicio `mysql` (`${{mysql.MYSQL_URL}}`) |
| `PUBLIC_ORIGIN` | `https://<dominio que da Railway>` |
| `WEB_DIST` | `/app/apps/web/dist` (Railpack compila en `/app`; a verificar en el primer despliegue) |
| `NPM_CONFIG_INCLUDE` | `dev`: con `NODE_ENV=production`, `npm ci` no instalaría `prisma`, `tsx`, TypeScript ni Vite, que hacen falta para compilar, migrar y reiniciar (a verificar en el primer despliegue) |
| `SEND_HSTS` | `true` |
| `TRUST_PROXY_HOPS` | `1` (nueva, en el PR de la demo) |
| `DEMO_MODE` | `true` |
| `DEMO_DATABASE_NAME` | `railway` (el nombre de la base de la plantilla) |
| `VITE_DEMO_MODE` | `true` (la usa la compilación de la web) |
| `DEMO_RAILWAY_PROJECT_ID` | el id del proyecto `indecia-demo` (se ve en Railway) |
| `DEMO_LOGIN_SUPERADMIN`, `DEMO_PASSWORD_SUPERADMIN`, `DEMO_LOGIN_ADMIN`, `DEMO_PASSWORD_ADMIN`, `DEMO_LOGIN_SELLER`, `DEMO_PASSWORD_SELLER` | los elige Agus; contraseñas de 16 caracteres o más; van también en el texto de la entrega, nunca en el repo |
| `ANTHROPIC_API_KEY` | la clave del workspace `indecia-demo` (paso 3) |

`PORT` y `RAILWAY_PROJECT_ID` las pone Railway. No van `TRUST_PROXY_LOOPBACK`, `TICKET_*` ni ninguna variable del
local. **Son nuevas:** `TRUST_PROXY_HOPS`, `DEMO_MODE`, `DEMO_DATABASE_NAME`, `DEMO_RAILWAY_PROJECT_ID`,
`VITE_DEMO_MODE`, `DEMO_LOGIN_*` y `DEMO_PASSWORD_*` (PR de la demo) y `ANTHROPIC_API_KEY` (paso 3).

**Por servicio (mínimo privilegio):** `DEMO_DATABASE_NAME`, `DEMO_RAILWAY_PROJECT_ID`, `DEMO_LOGIN_*` y
`DEMO_PASSWORD_*` van **solo en `reinicio`**; `PUBLIC_ORIGIN`, `WEB_DIST`, `SEND_HSTS`, `TRUST_PROXY_HOPS`, `HOST`,
`VITE_DEMO_MODE` y `ANTHROPIC_API_KEY` **solo en `app`**; `NODE_ENV`, `DATABASE_URL`, `DEMO_MODE` y
`NPM_CONFIG_INCLUDE` en los dos. No se cargan como variables compartidas del proyecto.

### Usuarios de prueba (Agus, 09/12)
- **Se publica un Superadmin**, además de Administrador y Vendedor, para que los profesores vean usuarios,
  anonimización, configuración y auditoría.
- **Con `DEMO_MODE=true`, la API rechaza toda acción sobre cuentas de usuario, sea de quien sea:** crear,
  desactivar, cambiar el rol o el usuario, reiniciar la contraseña, cerrar sesiones y cambiar la propia contraseña.
  Responde 403 `DEMO_USERS_LOCKED` con "En la demo no se pueden modificar usuarios.", y la pantalla lo muestra. Los
  GET siguen andando: la lista de usuarios se ve.
- Lo demás se puede tocar, porque lo restaura el reinicio nocturno.
- `seguridad` revisa que no quede ningún camino que deje afuera a otro usuario.
- El servicio `reinicio` **no lleva `ANTHROPIC_API_KEY`**.

### Orden
1. PR de la demo (código): `demo:reset` con su semilla y sus frenos, `TRUST_PROXY_HOPS`, el aviso de la portada y la
   configuración de Railway en el repo (`railway.json` o equivalente). Pasa por el `revisor` y `seguridad`, con
   prueba del reinicio contra `indecia-test-db`.
2. Sincronización al repo público.
3. Agus crea y configura Railway y Anthropic con la lista ordenada (ver abajo).
4. Primer despliegue: se corre `reinicio` a mano una vez y se prueba en el navegador con los tres usuarios.
5. Paso 3 (función con IA) por otro PR; al mergearlo y sincronizarlo, Railway vuelve a desplegar.

### Al terminar la demo

*Reemplazado en lo que no coincida por "Despliegue real (22/12)": se planeó para Railway Hobby.*
El **01/02/2027** Agus borra el proyecto de Railway y la clave de Anthropic (o el workspace) y **cancela la
suscripción Hobby de Railway**, para que no se cobre otro mes. Si la nota todavía no está, se decide antes si se extiende.

### Lista para Agus (Railway y Anthropic, en orden)

*Reemplazado en lo que no coincida por "Despliegue real (22/12)": se planeó para Railway Hobby.*
**Railway**
1. Crear la cuenta en railway.com con GitHub (la de `AgusAressi`).
2. Suscribirse al plan **Hobby** y cargar la tarjeta.
3. En *Workspace Settings › Usage*: **alerta por email a los US$12** y **límite duro de US$20** (al llegar, Railway
   apaga los servicios).
4. Darle a Railway acceso al repo **`AgusAressi/indecia-app` solamente** (no a todos los repos, y nunca al privado
   `Indecia`).
5. Crear el proyecto `indecia-demo`, región US East.
6. Agregar la base: *New › Database › MySQL*; renombrar el servicio a `mysql`.
7. Agregar el servicio `app`: *New › GitHub Repo › indecia-app*, rama `main`. Cargar las variables de la tabla
   (menos `PUBLIC_ORIGIN` y `ANTHROPIC_API_KEY`; `DEMO_RAILWAY_PROJECT_ID` es el id del proyecto, en *Settings*), con los usuarios y contraseñas elegidos por vos. Hasta el paso 8 el
   despliegue falla con "PUBLIC_ORIGIN required in production": es lo esperado.
8. En *Settings › Networking* de `app`: *Generate Domain*. Copiar el dominio a `PUBLIC_ORIGIN`.
9. Agregar el servicio `reinicio` desde el mismo repo, con sus variables (ver "Por servicio"), y en
   *Settings › Config-as-code* poner la ruta `railway.reinicio.json` (trae el comando `npm run demo:reset`, el cron
   `0 6 * * *` y sin reinicios automáticos). El servicio `app` usa `railway.json`, que Railway toma solo: compila,
   corre las migraciones antes de cada despliegue y arranca la API con la web.
10. Correr `reinicio` una vez a mano desde Railway, antes de probar `app`, y pasarme el dominio. Yo pruebo la demo en el
    navegador con los usuarios de prueba, sin entrar a tu cuenta de Railway.

**Anthropic** (cuando el PR del paso 3 esté por mergearse). Los créditos se compran en la organización personal de
Agus, no en la de la cooperativa (Agus, 09/12).
1. En console.anthropic.com: **verificar el nombre de la organización** (la personal) antes de comprar o crear nada.
2. Crear el workspace `indecia-demo`.
3. En el workspace: **límite de gasto de US$5 por mes**.
4. En *Billing*: comprar **US$5** de créditos y dejar **apagada la recarga automática**. Los créditos y la recarga
   son de la organización, no del workspace: si la organización tiene otros usos, se comparten.
5. Crear una clave dentro de `indecia-demo`, con el nombre `indecia-demo-railway`.
6. Pegarla en Railway, en la variable `ANTHROPIC_API_KEY` del servicio `app` (no en `reinicio`), como variable
   sellada si Railway lo ofrece, sin guardarla en otro lado.

### A verificar en el primer despliegue
La lista es la previa al despliegue; el resultado está en "Despliegue real (22/12)".
- que Railway instale las dependencias de desarrollo con `NPM_CONFIG_INCLUDE=dev` y que `WEB_DIST` sea la carpeta
  correcta;
- que `MYSQL_URL` de la plantilla no traiga parámetros (`?…`), porque `createDatabase` los rechaza, y que la conexión
  por la red privada (`*.railway.internal`) ande: en `DEMO_MODE` se permite pedir la clave pública RSA solo en esa red;
- que Railway agregue un solo salto en `X-Forwarded-For` (`request.ip` desde dos redes distintas) y que un pedido
  con `X-Forwarded-For: 198.51.100.99` falso no quede auditado con esa IP. `TRUST_PROXY_HOPS` no se sube de 1 sin
  comprobar que hay más proxies: con un salto de más, el cliente elige su IP;
- que el comando previo al despliegue (`preDeployCommand`) corra las migraciones.

Si algo de esto falla, se corrige con un PR chico y se vuelve a desplegar; ninguna de estas cosas toca datos reales.

### Riesgos aceptados de la demo (Agus, 22/12)
Agus aceptó los dos el 22/12. Van en el texto de la entrega.
- **Tope de intentos de ingreso:** con 20 intentos fallidos de un usuario en 15 minutos, desde cualquier IP, ese
  usuario queda bloqueado 15 minutos, aun con la contraseña correcta (F3.8, decisión 6). Hace falta conocer el
  usuario, que va solo en el texto de la entrega. Alternativa: en `DEMO_MODE`, quitar el tope por usuario y dejar los
  de IP; hoy no sirve, porque en Railway los de IP no son confiables (ver "Despliegue real (22/12)").
- **Cierre de caja:** cierra las sesiones de la vendedora y de quien cierra (F3.8, decisión 1). En la demo, la
  cuenta compartida desconecta a los demás profesores que estén como vendedora; pueden volver a entrar. Va en el
  texto de la entrega.
