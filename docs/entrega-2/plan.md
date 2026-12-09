# Entrega 2 del curso · plan

> 03/12/2026 · Prioridad de la Entrega 2 (Agus y Mati, en conjunto). QA-PROC y el PR B de F3.7 quedan en pausa hasta
> que estén terminadas la demo y la función con IA (ver "Pendientes", cambiado el 04/12). Cada paso tiene un plan corto y el ok de Agus antes de crear algo con costo o de publicar.
>
> **Cambio de fecha (Agus, 04/12):** la Entrega 2 cierra el **martes 22/12/2026 a las 23:59** y se entrega el
> **21/12**. Las fechas de la tabla eran objetivos para el 08/12.

| Paso | Qué | Fecha | Estado |
|---|---|---|---|
| 1 | Repo público `indecia-app` con el historial reescrito, sin datos reales | 03/12 | **Publicado el 04/12**, con la regla de `main` activa (ver el informe). Última sincronización: `390b21f` (09/12). Se sincroniza hasta la entrega (21/12) y ahí se etiqueta `entrega-2` |
| 2 | Demo pública con datos ficticios, desplegada desde el repo público | 04/12 | **Plan aprobado el 09/12** (Railway Hobby, D-152). Falta el PR de la demo |
| 3 | Promoción sugerida con IA para lotes que vencen pronto (RF-VTO-07) | 04/12 | Falta el plan corto; pasa por `seguridad` |
| 4 | Evidencia en `docs/entrega-2/evidencia/` (capturas y logs de la demo) | 05/12 | Pendiente |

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

### Sincronización hasta la entrega (21/12)
**Al entregar (21/12, Agus, 09/12):** se etiqueta en el repo público el commit entregado como `entrega-2` y **se frena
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

**Pendiente para después de la entrega (21/12):**
- los correos de prueba con dominios reales (`@gmail.com`, `@hotmail.com`, `@Hotmail.com.ar` y otros de los tests)
  pasan a `@example.com`, en el código (Agus, 04/12).

## Paso 2 · demo (plataforma, topes y condiciones aprobados por Agus el 09/12, D-152)
El detalle técnico de "Cómo queda" es la propuesta de la sesión principal; lo que necesita el ok de Agus está en
"Para confirmar con Agus".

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

### Costo (precios del 04/12)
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
- **Servicios del proyecto `indecia-demo` en Railway** (región US East, la más cercana):
  - `mysql`: la plantilla de MySQL de Railway;
  - `app`: la API y la web compiladas, desde `AgusAressi/indecia-app`, rama `main`;
  - `reinicio`: el mismo repo, con un cron que corre el reinicio y termina.
- **Enlace:** el dominio HTTPS que da Railway (`*.up.railway.app`). No se compra dominio.
- **Semilla de la demo** (`demo:reset`, código nuevo):
  - borra todas las tablas, corre `prisma migrate deploy` y carga datos ficticios: productos, lotes con
    vencimientos cercanos para la función con IA, clientes con nombres de fantasía y correos `@example.com`,
    proveedores, ventas y una caja;
  - crea los usuarios de prueba (Superadmin, Administrador y Vendedor; ver "Para confirmar con Agus") con el
    usuario y la contraseña que lee de variables de Railway, así los nombres de usuario tampoco están en el repo
    público y nadie puede bloquearlos a propósito con intentos fallidos; sin cambio obligatorio en el primer ingreso;
  - **frena** si falta cualquiera de estos controles: `DEMO_MODE=true`; la base de `DATABASE_URL` es la de
    `DEMO_DATABASE_NAME`; la variable `RAILWAY_PROJECT_ID`, que pone Railway, es igual a `DEMO_RAILWAY_PROJECT_ID`;
    el host de la base no es local (`localhost`, `127.*`, `::1`) ni de Tailscale (`*.ts.net`, `100.64.0.0/10`); y
    el nombre de la base no empieza con `indecia`. `railway` es el nombre de cualquier MySQL de la plantilla, así
    que solo no alcanza.
- **Reinicio nocturno:** el servicio `reinicio` corre `demo:reset` todos los días a las **3:00 de Argentina**
  (`0 6 * * *`, porque el cron de Railway va en UTC). Restaura los datos y las contraseñas de los usuarios de prueba.
  Las sesiones abiertas se cierran.
- **Migraciones al desplegar:** `app` corre `prisma migrate deploy` como comando previo al despliegue
  (`railway.json`), para que un PR con una tabla nueva (por ejemplo, el contador de la IA) no arranque sobre el
  esquema viejo hasta el reinicio. `prisma` y `tsx` hoy son `devDependencies`: el PR de la demo resuelve que estén
  en el servicio `reinicio` o que corra código compilado.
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

### Variables del servicio `app` (y de `reinicio`)
| Variable | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `DATABASE_URL` | referencia a la del servicio `mysql` (`${{mysql.MYSQL_URL}}`) |
| `PUBLIC_ORIGIN` | `https://<dominio que da Railway>` |
| `WEB_DIST` | la carpeta de la web compilada (la fija el PR de la demo) |
| `SEND_HSTS` | `true` |
| `TRUST_PROXY_HOPS` | `1` (nueva, en el PR de la demo) |
| `DEMO_MODE` | `true` |
| `DEMO_DATABASE_NAME` | `railway` (el nombre de la base de la plantilla) |
| `VITE_DEMO_MODE` | `true` (la usa la compilación de la web) |
| `DEMO_RAILWAY_PROJECT_ID` | el id del proyecto `indecia-demo` (se ve en Railway) |
| `DEMO_LOGIN_*` y `DEMO_PASSWORD_*`, uno de cada uno por usuario de prueba | los elige Agus; contraseñas de 16 caracteres o más; van también en el texto de la entrega, nunca en el repo |
| `ANTHROPIC_API_KEY` | la clave del workspace `indecia-demo` (paso 3) |

`PORT` y `RAILWAY_PROJECT_ID` las pone Railway. No van `TRUST_PROXY_LOOPBACK`, `TICKET_*` ni ninguna variable del
local. **Son nuevas** (el código no las lee todavía): `TRUST_PROXY_HOPS`, `DEMO_MODE`, `DEMO_DATABASE_NAME`,
`DEMO_RAILWAY_PROJECT_ID`, `VITE_DEMO_MODE`, `DEMO_LOGIN_*` y `DEMO_PASSWORD_*` (PR de la demo) y
`ANTHROPIC_API_KEY` (paso 3).

### Para confirmar con Agus
1. **Usuarios de prueba:** ¿se publica un Superadmin para los profesores, o solo Administrador y Vendedor? El
   Superadmin puede crear usuarios y cambiar contraseñas; en la demo se restaura cada noche, pero durante el día
   cualquiera con esa clave puede dejar afuera a los demás.
2. **Cambio de contraseña:** propuesta: con `DEMO_MODE=true`, los usuarios de prueba no pueden cambiar su contraseña
   (la API responde 403 con un mensaje), así nadie deja afuera a los profesores hasta la noche.

### Orden
1. PR de la demo (código): `demo:reset` con su semilla y sus frenos, `TRUST_PROXY_HOPS`, el aviso de la portada y la
   configuración de Railway en el repo (`railway.json` o equivalente). Pasa por el `revisor` y `seguridad`, con
   prueba del reinicio contra `indecia-test-db`.
2. Sincronización al repo público.
3. Agus crea y configura Railway y Anthropic con la lista ordenada (ver abajo).
4. Primer despliegue: se corre `reinicio` a mano una vez y se prueba en el navegador con los tres usuarios.
5. Paso 3 (función con IA) por otro PR; al mergearlo y sincronizarlo, Railway vuelve a desplegar.

### Al terminar la demo
El **01/02/2027** Agus borra el proyecto de Railway y la clave de Anthropic (o el workspace), para que no se cobre
otro mes. Si la nota todavía no está, se decide antes si se extiende.

### Lista para Agus (Railway y Anthropic, en orden)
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
   (menos `PUBLIC_ORIGIN` y `ANTHROPIC_API_KEY`), con los usuarios y contraseñas elegidos por vos. Hasta el paso 8 el
   despliegue falla con "PUBLIC_ORIGIN required in production": es lo esperado.
8. En *Settings › Networking* de `app`: *Generate Domain*. Copiar el dominio a `PUBLIC_ORIGIN`.
9. Agregar el servicio `reinicio` desde el mismo repo, con las mismas variables de base y de la demo, el comando
   `npm run demo:reset` y el cron `0 6 * * *`.
10. Correr `reinicio` una vez a mano desde Railway, antes de probar `app`, y pasarme el dominio. Yo pruebo la demo en el
    navegador con los usuarios de prueba, sin entrar a tu cuenta de Railway.

**Anthropic** (cuando el PR del paso 3 esté por mergearse)
1. En console.anthropic.com: crear el workspace `indecia-demo`.
2. En el workspace: **límite de gasto de US$5 por mes**.
3. En *Billing*: comprar **US$5** de créditos y dejar **apagada la recarga automática**. Los créditos y la recarga
   son de la organización, no del workspace: si la organización tiene otros usos, se comparten.
4. Crear una clave dentro de `indecia-demo`, con el nombre `indecia-demo-railway`.
5. Pegarla en Railway, en la variable `ANTHROPIC_API_KEY` de `app` (como variable sellada si Railway lo ofrece), sin
   guardarla en otro lado.
