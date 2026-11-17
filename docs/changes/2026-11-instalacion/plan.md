# OPS-04b · Primera instalación en la PC servidor, con datos ficticios · Plan

> Estado: **aprobado por Agus el 17/11/2026** con las tres recomendaciones (git clone con deploy key de solo lectura, WinSW,
> clave de migraciones pedida en cada instalación), más dos agregados:
> (1) el script instala una versión aprobada (commit o etiqueta por parámetro, que esté en `main`) y registra la versión
> instalada (`/api/health` y `apps/api/version.json`); la guía explica actualizar y volver a la anterior;
> (2) en la guía, la cuenta de Indecia (Tailscale, Drive y, si es Home, la clave de recuperación del disco) con
> verificación en dos pasos obligatoria; códigos de respaldo y clave de recuperación en el gestor de contraseñas y en papel. Paso 2 del orden aprobado (D-135). Rama `tp2/ops-04b-instalacion`.
> Carril normal: toca el arranque, la autenticación (IP del cliente) y la base, así que revisan `revisor` y `seguridad`.
> `asesor-infra` revisa la guía antes de que la uses.

## Para qué
- **Qué deja:** Indecia instalado en la PC servidor del local como servicio de Windows. Se entra por `https://<pc>.<tailnet>.ts.net` con Tailscale Serve, sin puertos abiertos (D-019), y con dos usuarios de MySQL (D-136).
- **Datos:** **solo ficticios.** Ningún dato real entra hasta que estén:
  - F3.8;
  - el respaldo cifrado (paso 4 del orden);
  - el disco cifrado (D-80).
- **Qué no cubre:**
  - el respaldo y la restauración (paso 4);
  - la importación diaria de Loguisoft (MIG-11);
  - la contingencia por red local (prioridad 2, D-024);
  - el correo de tickets (queda apagado).

## Quién hace qué
| Quién | Qué |
|---|---|
| **Yo, en el repo** | Los cambios de código de D-136, el script de instalación y actualización, la guía (`docs/operacion/instalacion.md`) y el ensayo de todo en esta PC contra el MySQL de prueba |
| **Vos, en la PC del local** | El paso 0 (relevamiento) y la guía, paso por paso. Ningún agente se conecta a esa PC (CLAUDE.md, regla 2) |
| **Vos, en tu PC, antes de ir al local** | La prueba de Tailscale Serve (paso 3): ver qué encabezados manda, con tu propia cuenta de Tailscale |

---

## Paso 0 · Qué relevar en la PC servidor (antes de instalar nada)
Son unos 15 minutos y no se cambia nada en la PC. Anotá los resultados y pasámelos; con eso cierro la guía.

**Cómo abrir PowerShell:** botón Inicio → escribí `PowerShell` → clic derecho → "Ejecutar como administrador". Algunos comandos piden administrador y lo marco con **(admin)**.

| Qué | Cómo verlo | Qué buscamos |
|---|---|---|
| **Edición de Windows** | Configuración → Sistema → Información → "Especificaciones de Windows". O en PowerShell: `Get-ComputerInfo -Property WindowsProductName, OsVersion, OsArchitecture` | **Pro** o **Home**; 64 bits; Windows 10 o 11 |
| **TPM** | **(admin)** `Get-Tpm`. O `Win + R` → `tpm.msc` | `TpmPresent: True` y `TpmReady: True`; versión 2.0 en `tpm.msc` |
| **BitLocker / cifrado** | **(admin)** `manage-bde -status C:`. En Home, ver "Cifrado de dispositivo" (abajo) | Si el comando existe y qué dice en "Estado de conversión" |
| **Cifrado de dispositivo (Home)** | `Win + R` → `msinfo32` → abajo de todo, "Compatibilidad con cifrado de dispositivo". También Configuración → Privacidad y seguridad → "Cifrado de dispositivo" | Si dice "Cumple los requisitos" o el motivo por el que no |
| **Memoria** | Configuración → Sistema → Información → "RAM instalada" | 8 GB o más es cómodo; 4 GB funciona justo (MySQL + Node + navegador) |
| **Disco** | **(admin)** `Get-PhysicalDisk \| Select FriendlyName, MediaType, Size`. Espacio libre: Explorador → Este equipo | SSD o HDD; al menos 20 GB libres |
| **¿Queda prendida?** | Preguntarle a la dueña; mirar si alguien la apaga al cerrar | D-027 supone que sí |
| **Suspensión** | `powercfg /a` (estados disponibles) y Configuración → Sistema → Energía → "Pantalla, suspensión e hibernación" | Cuánto tarda en suspenderse; si hay hibernación |
| **Reinicios por actualizaciones** | Configuración → Windows Update → Opciones avanzadas → "Horas activas" | Que no reinicie en horario del local |
| **Cuentas de Windows** | Configuración → Cuentas → Otros usuarios | Quién la usa, si tiene contraseña y si la cuenta es administrador |
| **Red** | ¿Cable o wifi? | Cable es más estable |
| **Corte de luz** | ¿Tiene UPS? En el BIOS, "Restore on AC power loss" (solo si sabés entrar; si no, lo dejamos) | Que vuelva a prender sola después de un corte |
| **Otros programas** | ¿Ya hay un MySQL o algo en el puerto 3306 o 3001? `netstat -ano \| findstr ":3306 :3001"` | Que estén libres |

### Si es Windows Home (el cifrado del disco es condición de D-80)
Windows Home **no trae BitLocker completo**. Hay tres caminos, y la decisión es tuya (tiene costo):
1. **"Cifrado de dispositivo"**, si `msinfo32` dice que cumple los requisitos.
   - **Qué es:** el mismo cifrado de BitLocker, con menos opciones. No cuesta nada.
   - **Condición:** pide iniciar sesión con una cuenta Microsoft, y la clave de recuperación se guarda en esa cuenta. Tendría que ser la cuenta de Indecia (D-27), no la personal de nadie.
2. **Pasar a Windows Pro** (licencia paga, no sé el precio actual; lo averiguás al comprar).
   - **Qué da:** BitLocker completo, con la clave de recuperación guardada donde elijas (papel, gestor de contraseñas).
3. **VeraCrypt** (gratis, de código abierto).
   - **Contra:** cifra el disco del sistema, pero **pide una contraseña cada vez que la PC arranca**. Después de un corte de luz, la PC queda frenada hasta que alguien la escribe, y el sistema no vuelve solo.
   - **No lo recomiendo para un servidor desatendido.**

**Recomiendo:** (1) si la PC lo soporta; si no, (2). En los dos casos, **la clave de recuperación se guarda fuera de la PC**, en tu gestor de contraseñas y en papel en un lugar seguro. Sin esa clave, una falla del TPM deja el disco ilegible y solo queda el respaldo.

**Qué protege y qué no:**
- **Protege:** con el TPM, la PC se desbloquea sola al arrancar. Así protege si se roban **el disco**.
- **No protege:** si se roban **la PC entera** y alguien conoce la contraseña de Windows. Por eso la cuenta de Windows lleva contraseña y la pantalla se bloquea sola.

**Cuándo cifrar:** antes del primer dato real. Para esta instalación con datos ficticios no hace falta, pero conviene hacerlo ya: cifrar un disco lleno tarda más.

---

## Cambios en el código (los hago yo)
1. **`WEB_DIST` obligatorio en producción (D-136.4).**
   - Con `NODE_ENV=production`, la API no arranca sin `WEB_DIST`, igual que pasa hoy sin `PUBLIC_ORIGIN`. Si falta, dice cuál falta.
   - **Por qué:** así no queda una instalación que responde la API pero no la web.
2. **IP real detrás de Tailscale Serve (D-136.1).**
   - **El problema:** el login limita los intentos por IP. Detrás de Serve, todo llegaría desde `127.0.0.1` y compartiría un solo límite: un celular con la contraseña mal bloquearía a todos.
   - **El cambio:** una variable `TRUST_PROXY_LOOPBACK=true`. Con ella, Fastify toma la IP de `X-Forwarded-For` **solo si la conexión viene de `127.0.0.1`**, es decir, de Serve; de nadie más.
   - **Sin la variable**, todo queda como hoy.
   - **Cuándo se prende:** solo si el paso 3 confirma que Serve manda ese encabezado. **No sé si lo manda**, y no lo invento: la prueba lo dice.
3. **HSTS (D-136.3).**
   - **Qué es:** un encabezado que le dice al navegador "a este sitio, siempre por HTTPS".
   - **Qué se hace:** con la prueba del paso 3 (`curl -I`) se ve si Serve ya lo agrega. Si no, la API lo pone **solo con `NODE_ENV=production`**, con `max-age` de un año y sin `includeSubDomains` ni `preload`, porque el dominio `ts.net` no es nuestro.
4. **Usuario de la app sin permisos de estructura (D-136.2).** La app no crea ni cambia tablas mientras corre: lo revisé, no hay SQL de estructura en `apps/api/src`. Lo pruebo levantando la API y los `verify` de flujo con un usuario con solo `SELECT, INSERT, UPDATE, DELETE` en el MySQL de prueba. Si algo falla por permisos, lo arreglo en el código, no agregando permisos.
5. **Script de instalación y actualización** (`scripts/ops/instalar.ps1`, PowerShell, porque la PC es Windows). Hace, en orden, y se frena en el primer error con un mensaje claro:
   1. **Controla:**
      - Node 24;
      - que el servicio de MySQL esté corriendo;
      - que exista `apps/api/.env` con las variables de producción;
      - que **no** haya datos reales sin respaldo (en esta etapa: pregunta "¿Hiciste el respaldo?" si la base ya tiene ventas).
   2. **Dependencias y build:** `npm ci` y `npm run build`.
   3. **Migraciones:** `prisma migrate deploy` con el **usuario de migraciones**.
      - Su contraseña se pide en el momento y no se guarda en ningún archivo.
      - Las migraciones van antes que el código nuevo.
   4. **Reinicio:** reinicia el servicio de Indecia.
   5. **Salud:** consulta `http://127.0.0.1:3001/api/ready` hasta que responda, o falla a los 60 s.

   Lo ensayo entero en esta PC contra el MySQL de prueba, en otro puerto, antes de dártelo.
6. **El servicio de Windows.** Recomiendo **WinSW**, un `.exe` de licencia MIT con un `.xml` de configuración. Lo que hace:
   - arranca Indecia con Windows sin que nadie inicie sesión;
   - lo reinicia si se cae;
   - guarda los logs en archivos que rota solos.

   **La versión exacta y su hash los fijo al armar la guía.** No los pongo de memoria.

   **Alternativas:**
   - **NSSM:** sin versión estable nueva hace años.
   - **`node-windows`:** suma una dependencia de npm.
   - **Una tarea programada "al iniciar":** no reinicia bien si el proceso se cae.
7. **`.env.example` de producción:** se suman `TRUST_PROXY_LOOPBACK` y el comentario de los dos usuarios. Sigue sin valores.

## La guía para vos (`docs/operacion/instalacion.md`)
**Cómo está escrita:**
- en pasos cortos, con qué hace cada uno y por qué;
- con la forma de comprobar que salió bien: **"Cómo sé que funcionó"**;
- con qué hacer si no: **"Si no funciona"**.

**Ninguna contraseña va en la guía, en el repo ni en el chat.** Van en tu gestor de contraseñas.

1. **Preparación**
   - Usuario de Windows con contraseña; bloqueo de pantalla automático.
   - Horas activas de Windows Update fuera del horario del local.
2. **Que no se suspenda**
   - Configuración → Sistema → Energía → suspensión "Nunca" (enchufada).
   - O **(admin)** `powercfg /change standby-timeout-ac 0` y `powercfg /hibernate off`.
   - **Cómo sé que funcionó:** `powercfg /a` ya no lista la hibernación, y la PC sigue prendida a la mañana.
3. **Node 24**
   - El instalador `.msi` LTS de nodejs.org, la misma versión mayor que `.nvmrc`.
   - **Cómo sé que funcionó:** `node -v` muestra `v24.…`.
4. **MySQL 8.4 LTS**
   - **Instalación:** el instalador `.msi` de MySQL Server, como servicio de Windows con arranque automático.
   - **Que no se pueda entrar desde otra PC:** `bind-address=127.0.0.1` en `my.ini`.
   - **Root:** contraseña larga, en el gestor de contraseñas.
   - **Cómo sé que funcionó:**
     - `Get-Service MySQL*` dice `Running`;
     - `netstat -ano | findstr :3306` muestra `127.0.0.1:3306`, no `0.0.0.0`.
5. **La base y los dos usuarios (D-136.2)**
   - **Qué hacés:** te dejo el SQL listo, sin contraseñas. Lo pegás en el cliente `mysql` como root y escribís vos las contraseñas.
   - **Base:** `indecia`.
   - **`indecia_app`@`localhost`:** con `SELECT, INSERT, UPDATE, DELETE` sobre `indecia.*`. Es el usuario de la app, el que va en `.env`.
   - **`indecia_migrate`@`localhost`:** con los permisos de estructura sobre `indecia.*` (`CREATE, ALTER, DROP, INDEX, REFERENCES` además de los de datos). Lo usa solo el script de instalación, y su contraseña no se guarda en la PC.
   - **Cómo sé que funcionó:** `SHOW GRANTS FOR 'indecia_app'@'localhost';` lista solo esos cuatro permisos.
6. **El código**
   - Lo copiás a `C:\Indecia` (la forma está en la pregunta 1).
   - Escribís `apps/api/.env` desde el `.env.example`, con:
     - `NODE_ENV=production`;
     - `HOST=127.0.0.1`;
     - `PUBLIC_ORIGIN`;
     - `WEB_DIST`;
     - `DATABASE_URL` con `indecia_app`.
7. **El servicio de Windows (WinSW)**
   - Corre con una cuenta sin privilegios de administrador (el detalle va en la guía).
   - **Cómo sé que funcionó:**
     - `Get-Service Indecia` dice `Running`;
     - `curl http://127.0.0.1:3001/api/health` responde `ok`;
     - después de reiniciar la PC, sigue `Running` sin que nadie inicie sesión.
8. **Instalar con el script:** `scripts/ops/instalar.ps1`.
   - **Superadmin:** se crea con `npm run auth:bootstrap`, con una contraseña de prueba.
   - **Datos ficticios:** los de los `verify`, cargados por un script que los marca como ficticios.
9. **Tailscale y Serve (D-019, D-67)**
   - **Instalación:** Tailscale en la PC, con la cuenta de Indecia.
   - **En la consola de Tailscale:**
     - **MagicDNS y certificados HTTPS** activados;
     - **"Disable key expiry" para esta PC**, para que no se desconecte sola a los meses.
   - **Publicación:** `tailscale serve --bg 3001`.
   - **Funnel, nunca.**
   - **Cómo sé que funcionó:**
     - `tailscale serve status` muestra `https://<pc>.<tailnet>.ts.net` → `127.0.0.1:3001`;
     - `tailscale funnel status` no publica nada;
     - desde tu celular con Tailscale abre la web con candado;
     - desde un celular sin Tailscale no abre.
10. **Comprobación final**
    - **Desde la PC del mostrador y un celular:** iniciar sesión, vender algo ficticio, ver el ticket.
    - **Reinicio:** reiniciar la PC y comprobar que todo vuelve solo.
    - **`curl -I` contra la dirección `ts.net`:** ver los encabezados (HSTS, CSP, `no-store` en `/api`).

**Actualizar** (cada PR que te avise): copiar el código nuevo y correr `instalar.ps1`. Hacé el respaldo antes, cuando exista (paso 4).

## Paso 3 · Prueba de Tailscale Serve, en tu PC y antes de ir al local
**Para qué:** saber si Serve manda `X-Forwarded-For` y HSTS, y cómo maneja el certificado (S-ARQ-02), sin depender de la PC del local.
1. Levantás la API compilada en tu PC, con el MySQL de prueba y `WEB_DIST`, con un modo de diagnóstico de una sola vez: un script `scripts/ops/eco-encabezados.mjs` que responde los encabezados que recibe y nada más. Escucha solo en `127.0.0.1` y no toca la base.
2. `tailscale serve --bg <puerto del eco>`.
3. Desde tu celular con Tailscale, abrís la dirección y me pasás:
   - lo que muestra, sin las IPs completas;
   - el resultado de `curl -I https://<tu-pc>.<tu-tailnet>.ts.net`.
4. Sacás la publicación: `tailscale serve reset`.

**Con eso se decide:**
- si `TRUST_PROXY_LOOPBACK` va prendido;
- si la API pone HSTS;
- qué anotar de la renovación del certificado. Si no queda claro, se deja una tarea mensual de mirar el vencimiento.

## Tests y verificación (míos, en esta PC)
- **Unitarios (`app.inject`):**
  - sin `WEB_DIST` en producción, no arranca;
  - con `TRUST_PROXY_LOOPBACK`, la IP sale de `X-Forwarded-For` solo si la conexión viene de `127.0.0.1`; desde otra dirección se ignora;
  - el límite de intentos del login separa dos IPs detrás del proxy;
  - HSTS solo en producción, si va.
- **Usuario sin permisos de estructura:** en `indecia-test-db` creo un usuario con solo DML. Con él corro:
  - la API compilada;
  - los flujos de `verify-procurement` y `verify-cash-commerce` (sus migraciones van con el usuario de prueba completo);
  - el navegador.
- **Ensayo del script:** `instalar.ps1` contra una base nueva del MySQL de prueba. Corre la primera instalación, después una actualización sin cambios y después una con una migración nueva ficticia, y verifico la salud en cada una.
- **El servicio:** WinSW en esta PC, apuntando a la base de prueba. Pruebo arranque, caída simulada (matar el proceso) y vuelta sola. Lo desinstalo al terminar.
- **Verificación completa** antes del commit.

## Riesgos
- **No sé si Serve manda `X-Forwarded-For`:** lo resuelve la prueba del paso 3. Si no lo manda, el límite del login queda compartido. Con un solo usuario de Tailscale (D-67) y pocos equipos, el riesgo es bajo, y lo anoto.
- **Certificado de Serve (S-ARQ-02):** no está confirmado que se renueve solo. Lo resuelven la prueba y una tarea de control.
- **Windows Home sin cifrado posible:** frena los datos reales, no esta instalación. Lo decidís con el paso 0.
- **La PC se apaga o se corta la luz:** el servicio y MySQL vuelven solos al prender. Que la PC prenda sola depende del BIOS o de una UPS.
- **Sin migración de base ni cambio de datos.**

## Preguntas para Agus (con lo que recomiendo)
1. **¿Cómo llega el código a la PC del local?**
   - **(a) `git clone` del repo privado,** con una clave de solo lectura (deploy key) de ese repo.
   - **(b) Un paquete `.zip`** que armo con un script desde `main`, con el número de commit, y que copiás con Taildrop o un pendrive.

   **Recomiendo (a):** actualizar es `git pull` y el script, y queda claro qué versión está instalada. La clave es de solo lectura y solo de este repo. La (b) evita poner credenciales de GitHub en la PC del local, pero cada actualización es copiar a mano.
2. **¿El servicio con WinSW?** Recomiendo **WinSW**, por lo dicho arriba.
3. **¿La contraseña de `indecia_migrate` se pide en cada instalación** (no se guarda en la PC) **o va en un archivo protegido?** Recomiendo **pedirla cada vez**: se usa poco y así no queda en el disco.

**Estimación:**
- **Mías:** 8 a 12 h (código, script, guía y ensayos).
- **Tuyas:**
  - ~30 min para el paso 0;
  - ~30 min para la prueba de Serve;
  - 2 a 3 h en el local con la guía.
