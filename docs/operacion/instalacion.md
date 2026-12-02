# Instalación de Indecia en la PC servidor del local · Guía para Agus

> OPS-04b (plan: `docs/changes/2026-11-instalacion/plan.md`). Esta guía la seguís vos, en la PC del local; ningún
> agente se conecta a esa PC. Cada paso dice **qué hace y por qué**, **cómo sabés que funcionó** y **qué hacer si no**.
>
> **Reglas de toda la guía**
> - **Primera instalación solo con datos ficticios.** Ningún dato real (ni clientes, ni ventas, ni la importación de
>   Loguisoft) hasta que esté todo lo de "Antes del primer dato real" (al final).
> - **Ninguna contraseña va en esta guía, en el repo ni en el chat.** Todas van a tu gestor de contraseñas.
> - **Siempre con la misma cuenta de Windows** (la tuya, administradora): la clave de GitHub (paso 7) queda en esa cuenta.
> - **(admin)** = PowerShell "como administrador": Inicio → escribí `PowerShell` → clic derecho → "Ejecutar como
>   administrador". Sin la marca, PowerShell normal.
> - Si algo no sale como dice "Cómo sé que funcionó", **frená ahí** y pasame lo que ves (sin contraseñas ni IPs completas).

## Índice
0. Relevamiento de la PC (sin cambiar nada)
1. La cuenta de Indecia: verificación en dos pasos
2. Windows: usuario, bloqueo, hora, actualizaciones y que no se suspenda
3. Cifrado del disco
4. Programas: Node 24 y Git
5. MySQL 8.4 y los dos usuarios
6. Tailscale: instalación y nombre de la PC (sin publicar todavía)
7. El código (git con clave de solo lectura), permisos de las carpetas y el `.env`
8. Primera instalación con el script
9. El servicio de Windows (WinSW)
10. Publicar con Tailscale Serve (con la prueba previa en tu PC)
11. Comprobación final
12. Actualizar a una versión nueva
13. Volver a la versión anterior
14. Si la instalación falla
- Antes del primer dato real

---

## 0. Relevamiento de la PC (sin cambiar nada)
Unos 15 minutos. Anotá los resultados y pasámelos antes de seguir: deciden el paso 3 y la memoria de MySQL.

| Qué | Cómo verlo | Qué buscamos |
|---|---|---|
| Edición de Windows | Configuración → Sistema → Información. O: `Get-ComputerInfo -Property WindowsProductName, OsVersion, OsArchitecture` | **Pro** o **Home**, 64 bits, Windows 10 u 11 |
| TPM | **(admin)** `Get-Tpm` (o `Win + R` → `tpm.msc`) | `TpmPresent: True`, `TpmReady: True`, versión 2.0 |
| **¿El disco ya está cifrado?** | **(admin)** `Get-BitLockerVolume -MountPoint C:` (en Home puede no existir; entonces Configuración → Privacidad y seguridad → Cifrado de dispositivo) | `VolumeStatus` y `ProtectionStatus`. **Si ya está cifrado, ¿quién tiene la clave de recuperación?** Puede estar en una cuenta Microsoft de otra persona (pasa en PCs con Home): **frená y avisame**, es el riesgo más alto de perder todo |
| Cifrado de dispositivo (Home) | `Win + R` → `msinfo32` → abajo: "Compatibilidad con cifrado de dispositivo" | "Cumple los requisitos" o el motivo |
| Memoria | Configuración → Sistema → Información → "RAM instalada" | 8 GB o más es cómodo; 4 GB, justo |
| Disco | **(admin)** `Get-PhysicalDisk \| Select FriendlyName, MediaType, Size`. Libre: Explorador → Este equipo | SSD o HDD; 20 GB libres o más |
| ¿Queda prendida? | Preguntarle a la dueña | D-027 supone que sí |
| Suspensión | `powercfg /a` y Configuración → Sistema → Energía | Cuándo se suspende; si hay hibernación |
| Reinicios por actualizaciones | Configuración → Windows Update → Opciones avanzadas → Horas activas | Que no reinicie en horario del local |
| Cuentas | Configuración → Cuentas → Otros usuarios | Quién la usa; si tiene contraseña; si tu cuenta es administradora |
| Hora | Configuración → Hora e idioma | Zona horaria de Argentina y "Establecer la hora automáticamente" |
| Red | ¿Cable o wifi? | Cable es más estable |
| Corte de luz | ¿UPS? ¿Vuelve a prender sola? | Que el sistema vuelva solo |
| Puertos ocupados | `Get-NetTCPConnection -State Listen -LocalPort 3001,3306,33060 -ErrorAction SilentlyContinue` | Que no aparezca nada |

## 1. La cuenta de Indecia: verificación en dos pasos (obligatoria)
**Qué y por qué:** la cuenta de Indecia (D-67) controla Tailscale (quién entra al sistema), Google Drive (el respaldo, D-027)
y, si la PC es Windows Home, la clave de recuperación del disco. Si alguien entra a esa cuenta, entra a todo. La
verificación en dos pasos hace que la contraseña sola no alcance.

1. En la cuenta de Google de Indecia: myaccount.google.com → Seguridad → **Verificación en 2 pasos** → activar. Usá la app
   de autenticación o una llave de seguridad; el SMS es lo más débil.
2. Ahí mismo, **Códigos de respaldo** → generar. Son para entrar si perdés el teléfono.
3. Si Tailscale usa esa cuenta de Google para entrar, queda cubierto por la misma verificación. Si usa otra (Microsoft,
   GitHub), activala también ahí.
4. Si la PC es Windows Home con "Cifrado de dispositivo", la cuenta Microsoft que guarda la clave de recuperación (paso 3)
   también lleva verificación en dos pasos: account.microsoft.com → Seguridad → Opciones de seguridad avanzadas.

**Dónde van los códigos y claves:**
- **En tu gestor de contraseñas** (una entrada por cuenta, con sus códigos de respaldo).
- **Y en papel**, impreso o escrito a mano, guardado en un lugar seguro fuera de la PC (no pegado al monitor ni en el
  cajón del mostrador). Si se pierde el teléfono y el gestor no abre, el papel es lo único que queda.

**Cómo sé que funcionó:** al entrar a la cuenta desde otro navegador te pide el segundo paso; tenés los códigos de
respaldo en el gestor y en papel.

## 2. Windows: usuario, bloqueo, hora, actualizaciones y que no se suspenda
1. **Usuario con contraseña** (Configuración → Cuentas → Opciones de inicio de sesión).
2. **Bloqueo automático.** Con la suspensión en "Nunca" (punto 5), Windows **no** se bloquea solo al apagar la pantalla.
   Hay que configurarlo: Configuración → Personalización → Pantalla de bloqueo → **Protector de pantalla** → elegí uno,
   "Esperar" 10 minutos y marcá **"Al reanudar, mostrar la pantalla de inicio de sesión"**. **Por qué:** el cifrado del
   disco no sirve si la PC queda abierta.
3. **Hora:** zona horaria de Argentina y "Establecer la hora automáticamente" activado (Configuración → Hora e idioma).
   **Por qué:** las fechas de venta y de vencimiento salen de la hora de la PC.
4. **Horas activas** de Windows Update: que cubran el horario del local (Configuración → Windows Update → Opciones
   avanzadas). **Por qué:** Windows no reinicia en horas activas; si reinicia de noche, todo vuelve solo (pasos 6 y 9).
5. **Que no se suspenda:** Configuración → Sistema → Energía → "Pantalla, suspensión e hibernación" → suspensión
   **Nunca** (con corriente). Y **(admin)**:
   ```powershell
   powercfg /change standby-timeout-ac 0
   powercfg /hibernate off
   ```
   La pantalla sí se puede apagar: no afecta.

**Cómo sé que funcionó:**
- dejá la PC quieta 10 minutos: al mover el mouse pide la contraseña o el PIN;
- `powercfg /a` muestra "Hibernación" en la lista de estados **no disponibles** ("The following sleep states are not
  available" / "Los siguientes estados de suspensión no están disponibles"), con el motivo "no se habilitó";
- al otro día a la mañana el sistema responde desde el celular (cuando esté el paso 10).

**Si no funciona:** si la PC se suspende igual, puede ser una opción del fabricante; pasame la marca y el modelo.

## 3. Cifrado del disco
Para esta instalación con datos ficticios no es obligatorio, pero conviene hacerlo ahora: cifrar un disco vacío es más
rápido. **Para datos reales sí es obligatorio (D-80).**

**La clave de recuperación (48 dígitos)** es lo único que abre el disco si algo cambia en la PC. **No se puede guardar en
el mismo disco `C:`**: guardala en un **pendrive** o **imprimila**; después pasala al gestor de contraseñas y a papel, y
borrala del pendrive.

- **Windows Pro:** **(admin)** Panel de control → Cifrado de unidad BitLocker → Activar BitLocker en `C:` → guardar la
  clave en el pendrive o imprimirla → "Cifrar toda la unidad" → modo "nuevo" → ejecutar la comprobación del sistema y
  reiniciar.
- **Windows Home con "Cifrado de dispositivo":** Configuración → Privacidad y seguridad → Cifrado de dispositivo →
  activar. Pide iniciar sesión con la cuenta Microsoft de Indecia (con verificación en dos pasos, paso 1); la clave
  queda en account.microsoft.com/devices/recoverykey: **copiala también al gestor y a papel**.
- **Windows Home sin "Cifrado de dispositivo":** no sigas con datos reales; la opción es pasar a Pro (lo decidís vos,
  tiene costo). VeraCrypt no lo recomiendo: pide contraseña en cada arranque y después de un corte de luz el sistema no
  vuelve solo.

**Cómo sé que funcionó:**
- **(admin)** `Get-BitLockerVolume -MountPoint C:` muestra `VolumeStatus: FullyEncrypted` y `ProtectionStatus: On`
  (salen en inglés en cualquier idioma; mientras cifra dice `EncryptionInProgress`);
- **(admin)** `manage-bde -protectors -get C:` muestra la "Contraseña numérica": **el ID y los 48 dígitos tienen que ser
  iguales a los del gestor y del papel**. Compará uno por uno.

**Ojo, para que la PC no quede trabada al prender:** con el disco cifrado, si cambia algo del arranque (una
actualización de BIOS, Secure Boot, el orden de arranque), Windows pide los 48 dígitos al prender y no sigue hasta que
alguien los escribe. Antes de tocar la BIOS, **(admin)** `manage-bde -protectors -disable C: -RebootCount 1` (suspende la
protección por un reinicio). **Decidí quién del local puede usar la copia en papel si vos no estás.**

**Si no funciona:** si dice que falta el TPM, frená y pasámelo.

## 4. Programas: Node 24 y Git
1. **Node 24 LTS:** de nodejs.org, el instalador `.msi` de Windows de 64 bits de la línea 24 (la del repo es `24.19.0`,
   `.nvmrc`; cualquier 24.x más nueva sirve). Opciones por defecto. No hace falta marcar "Tools for native modules".
2. **Git para Windows:** de git-scm.com, opciones por defecto.

**Cómo sé que funcionó:** abrí una PowerShell nueva: `node -v` muestra `v24.…`; `git --version` muestra la versión.
**Si no funciona:** si `node` no se reconoce, cerrá y abrí PowerShell (toma el PATH nuevo) o reiniciá.

## 5. MySQL 8.4 y los dos usuarios (D-136)
**Qué y por qué:** la base de datos. Escucha **solo dentro de la PC** (nadie de la red la ve). Hay dos usuarios: el de la
app, que solo puede leer y escribir datos (si alguien lograra abusar de la app, no puede borrar tablas), y el de
migraciones, que cambia la estructura y se usa solo al instalar.

1. De dev.mysql.com, **MySQL Community Server 8.4 LTS**, el `.msi` de Windows. En la configuración:
   - tipo "Development Computer" o "Server Computer" (si la PC tiene 4 GB, "Development");
   - puerto 3306; **desmarcá "Open Windows Firewall ports for network access"** (nadie de afuera tiene que entrar);
   - **"Configure MySQL Server as a Windows Service"** marcado, con inicio automático;
   - contraseña de **root**: larga, generada por el gestor, guardada ahí.
2. **Que escuche solo en la PC:** abrí el Bloc de notas **(admin)** y desde ahí `C:\ProgramData\MySQL\MySQL Server 8.4\my.ini`
   (la carpeta `ProgramData` está oculta: pegá la ruta en "Abrir"). En la sección `[mysqld]` agregá o cambiá estas dos
   líneas (la segunda cierra el otro puerto de MySQL, el 33060):
   ```ini
   bind-address=127.0.0.1
   mysqlx-bind-address=127.0.0.1
   ```
   Guardá y reiniciá el servicio **(admin)**: `Restart-Service MySQL84` (el nombre exacto: `Get-Service MySQL*`).
3. **La base y los usuarios:** el archivo `scripts\ops\usuarios-mysql.sql` del repo (lo tenés después del paso 7; podés
   hacer este punto después).
   - Generá dos claves en el gestor (`indecia_app` e `indecia_migrate`), **solo con letras y números**, de 32 o más.
   - Abrí el archivo en el Bloc de notas, reemplazá `<CLAVE_APP>` y `<CLAVE_MIGRACIONES>` y **no lo guardes**.
   - Entrá como root:
     ```powershell
     & "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" -u root -p
     ```
   - Copiá desde el Bloc de notas **de a una sentencia** (cada una termina en `;`) y pegala con clic derecho. Al final,
     `exit`. Cerrá el Bloc de notas **sin guardar**.

**Cómo sé que funcionó:**
- **(admin)** `Get-Service MySQL84 | Select Status, StartType` → `Running` y `Automatic`.
- `Get-NetTCPConnection -State Listen -LocalPort 3306,33060 | Select LocalAddress, LocalPort` → solo `127.0.0.1`
  (ni `0.0.0.0` ni `::`).
- **(admin)** `Get-NetFirewallRule | Where-Object DisplayName -like '*MySQL*'` no muestra reglas habilitadas.
- El `SHOW GRANTS` del final del SQL: `indecia_app` con solo `SELECT, INSERT, UPDATE, DELETE`.

**Si no funciona:** si el servicio no arranca después de tocar `my.ini`, revisá que las líneas quedaron dentro de
`[mysqld]`; volvé a dejar el archivo como estaba y pasame el error del Visor de eventos (Registros de Windows → Aplicación).
Si quedó una regla de firewall de MySQL, deshabilitala **(admin)**: `Get-NetFirewallRule | Where-Object DisplayName -like '*MySQL*' | Disable-NetFirewallRule`.

## 6. Tailscale: instalación y nombre de la PC (sin publicar todavía)
**Qué y por qué:** Tailscale arma una red privada entre la PC servidor, la del mostrador y los celulares. Acá solo se
instala y se obtiene el nombre de la PC (lo necesita el `.env` del paso 7); publicar Indecia es el paso 10.

1. Instalá Tailscale (tailscale.com/download, Windows) e iniciá sesión con la **cuenta de Indecia** (con verificación en
   dos pasos, paso 1).
2. **Que funcione sin que nadie inicie sesión en Windows:** en el ícono de Tailscale (al lado del reloj) → menú →
   **"Run unattended"** (o el nombre equivalente en tu versión; también **(admin)** `tailscale up --unattended`). Sin esto,
   después de reiniciar la PC Tailscale no se conecta hasta que alguien entra a Windows.
3. En la consola web (login.tailscale.com/admin):
   - **DNS** → **MagicDNS** activado y **HTTPS Certificates** activado;
   - **Machines** → esta PC → menú `…` → **Disable key expiry** (si no, a los meses la PC se desconecta sola);
   - **Access controls:** que no haya ningún `nodeAttrs` con `funnel` (Funnel publicaría el sistema en internet; está
     prohibido, D-019).
4. El nombre de la PC: `tailscale status` o en Machines; la dirección completa es `https://<pc>.<tailnet>.ts.net`
   (por ejemplo `https://servidor.tail1234.ts.net`). Anotala: va en `PUBLIC_ORIGIN`.

**Cómo sé que funcionó:** `tailscale status` muestra la PC conectada; el ícono dice "Run unattended" activado.

## 7. El código (git con clave de solo lectura), permisos de las carpetas y el `.env`
**Qué y por qué:** el código se baja con git, con una **clave de solo lectura de este repo** (deploy key): la PC puede
bajar el código pero no cambiar nada en GitHub, y la clave no sirve para otros repos.

1. **La clave** (PowerShell normal, con tu cuenta):
   ```powershell
   New-Item -ItemType Directory -Force "$HOME\.ssh" | Out-Null
   ssh-keygen -t ed25519 -C "indecia-pc-local" -f "$HOME\.ssh\indecia_deploy"
   ```
   Cuando pida passphrase, dejala vacía (Enter dos veces): el script la usa sin nadie delante, y es de solo lectura.
   `Get-Content "$HOME\.ssh\indecia_deploy.pub"` muestra la parte pública.
2. **En GitHub:** el repo → Settings → Deploy keys → Add deploy key → pegá la parte **pública** (`.pub`), título
   "PC del local", **sin** marcar "Allow write access".
3. **Que git use esa clave** (el archivo tiene que quedar sin extensión y en texto simple; por eso con este comando y no
   con el Bloc de notas). Si `$HOME\.ssh\config` ya existe, avisame antes:
   ```powershell
   Set-Content -Path "$HOME\.ssh\config" -Encoding ascii -Value @'
   Host github-indecia
     HostName github.com
     User git
     IdentityFile ~/.ssh/indecia_deploy
     IdentitiesOnly yes
   '@
   ```
4. **Probar:** `ssh -T git@github-indecia`. La primera vez pregunta si confiás en `github.com`: compará la huella con la
   que publica GitHub (docs de GitHub, "GitHub's SSH key fingerprints") y respondé `yes`. Tiene que responder
   "Hi AgusAressi/Indecia! You've successfully authenticated, but GitHub does not provide shell access."
5. **Bajar el código:**
   ```powershell
   git clone git@github-indecia:AgusAressi/Indecia.git C:\Indecia
   ```
6. **Permisos de las carpetas** **(admin)**. **Por qué:** en Windows, una carpeta nueva en `C:\` la puede modificar
   cualquier usuario de la PC; como el servicio corre con permisos del sistema, alguien podría cambiar el código y tomar el
   control de la PC. Con esto, solo los administradores y el sistema la tocan (los `*S-1-5-…` son "Administradores" y
   "Sistema" en cualquier idioma de Windows):
   ```powershell
   New-Item -ItemType Directory -Force C:\Indecia-servicio | Out-Null
   icacls C:\Indecia C:\Indecia-servicio /inheritance:r /grant:r "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F"
   ```
   **Desde acá, todo lo que se hace en `C:\Indecia` va (admin)** (con tu misma cuenta: la clave de GitHub sigue funcionando).
   Si git se queja de "dubious ownership", **(admin)** `git config --global --add safe.directory C:/Indecia`.
7. **El `.env`** **(admin)**: copiá `C:\Indecia\apps\api\.env.example` a `C:\Indecia\apps\api\.env` (con el Bloc de notas
   abierto como administrador) y dejalo **exactamente** así:
   ```ini
   NODE_ENV=production
   HOST=127.0.0.1
   PORT=3001
   PUBLIC_ORIGIN=https://<pc>.<tailnet>.ts.net
   WEB_DIST=C:\Indecia\apps\web\dist
   DATABASE_URL=mysql://indecia_app:<clave de indecia_app>@127.0.0.1:3306/indecia
   TICKET_EMAIL_ENABLED=false
   ```
   - `PUBLIC_ORIGIN` es la dirección del paso 6.
   - `TRUST_PROXY_LOOPBACK` y `SEND_HSTS` se agregan solo después de la prueba del paso 10.1.
   - El `.env` hereda los permisos de la carpeta (solo administradores y sistema).

**Cómo sé que funcionó:**
- **(admin)** `git -C C:\Indecia log --oneline -1` muestra el último commit;
- **(admin)** `icacls C:\Indecia` muestra solo `BUILTIN\Administradores` (o `Administrators`) y `NT AUTHORITY\SYSTEM`
  (o `SISTEMA`), y **no** `Usuarios autentificados` ni `Usuarios`.

**Si no funciona:** `Permission denied (publickey)`: revisá que pegaste el `.pub` (no la privada) y el nombre del archivo
en `config`.

## 8. Primera instalación con el script
**Qué hace** (`scripts/ops/instalar.ps1`): controla todo antes de tocar nada; instala **la versión que le digás** (una
etiqueta o un commit de `main`, es decir, aprobado), compila, corre las migraciones con el usuario de migraciones (te
pide la clave, no la guarda) y registra qué versión quedó.

1. Te paso por chat la versión aprobada (por ejemplo `v0.1.0` o un commit `1a2b3c4`).
2. Como todavía no está el servicio (paso 9), la primera vez va con `-SinServicio`. **(admin)**:
   ```powershell
   cd C:\Indecia
   powershell -ExecutionPolicy Bypass -File .\scripts\ops\instalar.ps1 -Version <versión> -SinServicio
   ```
   (`-ExecutionPolicy Bypass` permite correr este script sin cambiar la configuración de Windows.)
3. Pregunta si la base es nueva (escribí `SI`) y la **clave de indecia_migrate** (pegala desde el gestor; no se ve).
4. **El superadministrador**, con una contraseña de prueba que guardás en el gestor. **(admin)**:
   ```powershell
   cd C:\Indecia
   npm run auth:bootstrap
   ```
   Te pide los datos en pantalla (nunca en la línea de comandos).

**Cómo sé que funcionó:** el script termina en verde con "Instalado sin servicio: …"; `C:\Indecia\instalaciones.log` tiene
una línea `OK sin servicio`; `C:\Indecia\apps\api\version.json` tiene el commit que instalaste.
**Si no funciona:** paso 14. El script **frena antes de cambiar nada** si falta Node 24 o git, si el `.env` no es de
producción, si `DATABASE_URL` usa root o el usuario de migraciones, si hay cambios a mano en el código, si la versión no
está en `main` o es una rama.

## 9. El servicio de Windows (WinSW)
**Qué y por qué:** Indecia corre como servicio: arranca con Windows sin que nadie inicie sesión y, si se cae, se vuelve a
levantar solo. WinSW es un programa chico (un `.exe`) que convierte a Node en servicio.

> **Ojo:** esta parte no se pudo ensayar con un servicio real en la PC de desarrollo (instalar un servicio cambia la
> configuración de Windows). La plantilla está en `scripts/ops/indecia-servicio.xml`; **antes de usarla, compará cada
> elemento con el README de la versión de WinSW que bajes**, y si algo no coincide, frená y pasámelo.

1. De github.com/winsw/winsw → Releases, la **última versión estable 2.x** (no las "alpha" ni "pre-release"), el archivo
   `WinSW-x64.exe` (si no está, `WinSW-NET461.exe`: usa .NET Framework 4.6.1, que ya viene con Windows 10/11). Pasame el
   número de versión y la huella **antes de usarlo**: `Get-FileHash .\WinSW-x64.exe` (la comparo con la publicada y la
   dejamos anotada en esta guía). Después **(admin)** `Unblock-File .\WinSW-x64.exe` (Windows bloquea lo descargado).
2. Poné en `C:\Indecia-servicio\` el `.exe` renombrado a **`Indecia.exe`** y la plantilla copiada como **`Indecia.xml`**
   (mismo nombre, otra extensión). **(admin)**:
   ```powershell
   Copy-Item .\WinSW-x64.exe C:\Indecia-servicio\Indecia.exe
   Copy-Item C:\Indecia\scripts\ops\indecia-servicio.xml C:\Indecia-servicio\Indecia.xml
   ```
3. En `Indecia.xml`, revisá: la ruta de `node.exe` (`(Get-Command node).Source`), `C:\Indecia\apps\api` y el nombre del
   servicio de MySQL en `<depend>` (`Get-Service MySQL*`).
4. **(admin)**:
   ```powershell
   cd C:\Indecia-servicio
   .\Indecia.exe install
   Start-Service Indecia
   ```
5. **Con qué cuenta corre:** por defecto, la del sistema (`LocalSystem`), que tiene más permisos de los necesarios.
   Alcanza para esta instalación con datos ficticios; **antes del primer dato real** pasa a una cuenta de Windows sin
   administrador solo para el servicio (services.msc → Indecia → pestaña "Iniciar sesión": Windows guarda la clave
   aparte, no en el `.xml`). Lo armamos juntos con `asesor-infra`. Esa cuenta va a necesitar permiso de lectura sobre `C:\Indecia` y de escritura sobre `C:\Indecia-servicio\logs` (hoy solo los tienen Administradores y el sistema); lo hacemos en esa misma sesión.

**Cómo sé que funcionó:**
- **(admin)** `Get-Service Indecia` → `Running`.
- `curl.exe http://127.0.0.1:3001/api/health` → `"status":"ok"` y la `version` que instalaste.
- `curl.exe http://127.0.0.1:3001/api/ready` → `"status":"ready"` (la API llega a la base).
- **Que se levanta solo:** en esa PC el único Node es Indecia, así que **(admin)** `Stop-Process -Name node -Force`; a
  los 15 segundos `Get-Service Indecia` vuelve a `Running` y los dos `curl` de arriba responden igual.

**Si no funciona:** los logs están en `C:\Indecia-servicio\logs\`. Pasame las últimas 30 líneas (no tienen contraseñas;
igual revisalas antes).

## 10. Publicar con Tailscale Serve (D-019)
**Qué y por qué:** **Serve** publica Indecia con HTTPS **solo dentro de la red de Tailscale**; no se abre ningún puerto
del router. **Funnel (publicar en internet) está prohibido.**

### 10.1 Prueba en tu PC, antes de ir al local (una vez)
Para saber si Serve le pasa a la API la IP de cada equipo (`X-Forwarded-For`), si se puede falsear y si agrega HSTS (D-136):
1. En tu PC, con Tailscale y tu cuenta: `node scripts/ops/eco-encabezados.mjs` (escucha en `127.0.0.1:3999`, se apaga
   solo a los 10 minutos, no toca ninguna base).
2. En otra PowerShell: `tailscale serve --bg 3999`. `tailscale serve status` te muestra la dirección `https://….ts.net`.
3. Desde el celular con Tailscale, abrí esa dirección.
4. Desde otra PC con Tailscale:
   ```powershell
   curl.exe -I https://<tu-pc>.<tu-tailnet>.ts.net
   curl.exe -H "X-Forwarded-For: 1.2.3.4" https://<tu-pc>.<tu-tailnet>.ts.net
   ```
5. Pasame (tapá las IPs, dejá solo el principio, por ejemplo `100.x.x.x`):
   - del celular: si aparece `x-forwarded-for` y qué tiene, y `conexionDesde`;
   - del primer `curl`: si aparece `strict-transport-security`;
   - del segundo `curl`: qué quedó en `x-forwarded-for` (¿aparece `1.2.3.4`? ¿y al final la IP `100.x` de la PC?).
6. `tailscale serve reset` para sacar la publicación.

**Con eso decidimos (te lo confirmo antes de que lo pongas):**
- `TRUST_PROXY_LOOPBACK=true` **solo si** el **último** valor de `x-forwarded-for` es siempre la IP de Tailscale del
  equipo (también en el segundo `curl`). Así el límite de intentos del login pasa a ser por equipo y nadie lo puede
  esquivar inventando una IP. Si no, queda apagado (el límite queda compartido; con un solo usuario de Tailscale el riesgo
  es bajo).
- `SEND_HSTS=true` si no apareció `strict-transport-security`.

### 10.2 En la PC del local
1. **(admin)**:
   ```powershell
   tailscale serve --bg 3001
   ```
2. `tailscale serve status` muestra `https://<pc>.<tailnet>.ts.net` → `http://127.0.0.1:3001`, marcado **"(tailnet only)"**
   y **no** "Funnel on". Tiene que ser la misma dirección de `PUBLIC_ORIGIN`.
3. Según la prueba 10.1, agregá al `.env` **(admin)** `TRUST_PROXY_LOOPBACK=true` y/o `SEND_HSTS=true`, y
   **(admin)** `Restart-Service Indecia`.

**Cómo sé que funcionó:**
- desde tu celular **con** Tailscale, la dirección abre Indecia con candado;
- desde un celular **sin** Tailscale (datos móviles, Tailscale apagado), **no abre**;
- desde otra PC con Tailscale: `curl.exe -I https://<pc>.<tailnet>.ts.net/api/health` muestra `cache-control: no-store`
  (y `strict-transport-security`, por Serve o por `SEND_HSTS`).

**Certificado HTTPS (S-ARQ-02):** no está confirmado que Serve lo renueve solo. Mirá la fecha de vencimiento (en el
navegador, el candado → "La conexión es segura" → certificado) y anotala; **una vez por mes**, revisala. Si faltan menos
de 15 días y no se renovó, avisame.

**Opcional (lo decidís vos):** hoy cualquier equipo de tu red de Tailscale ve todos los puertos de la PC servidor. En
Access controls se puede limitar a que solo vean el 443 (Indecia). Lo armamos juntos si querés.

## 11. Comprobación final
- Desde la PC del mostrador y un celular: iniciar sesión, vender algo ficticio, ver el ticket.
- **Reiniciá la PC servidor y no inicies sesión en Windows.** Desde el celular con Tailscale, a los 3 minutos, la dirección
  abre Indecia y se puede iniciar sesión (prueba que MySQL, el servicio y Tailscale vuelven solos).
- Pasame: la salida de `curl.exe -I https://<pc>.<tailnet>.ts.net/` y de `.../api/health` (desde otra PC), y
  **(admin)** `Get-Service Indecia, MySQL84, Tailscale | Select Name, Status, StartType`.

## 12. Actualizar a una versión nueva
Cuando se mergee algo que hay que instalar, te paso **la versión aprobada** (etiqueta o commit de `main`).
1. **Fuera del horario del local.**
2. **El respaldo de hoy, hecho y comprobado:** `Start-ScheduledTask -TaskName "Indecia respaldo"` y fijate en el log
   y en Drive ([`respaldo.md`](respaldo.md), paso 5). El script lo pregunta y no sigue sin un `SI`; mientras corre, el
   respaldo no arranca (archivo `C:\Indecia-respaldo\instalacion-en-curso.lock`).
3. Leé la descripción del PR: dice si hay migración, si hay un control previo y si volver el código es compatible.
4. **(admin)** (el script detiene y arranca el servicio):
   ```powershell
   cd C:\Indecia
   powershell -ExecutionPolicy Bypass -File .\scripts\ops\instalar.ps1 -Version <versión nueva>
   ```
5. **Cómo sé que funcionó:** el script termina en verde con "Listo: Indecia <versión> … instalado, respondiendo y con la
   base"; `curl.exe http://127.0.0.1:3001/api/health` muestra la versión nueva; `instalaciones.log` tiene `OK`.

**Qué versión está instalada:** `curl.exe http://127.0.0.1:3001/api/health` (campo `version`) o
`C:\Indecia\apps\api\version.json` (también dice cuál era la anterior, `previous`).

## 13. Volver a la versión anterior
Si después de actualizar algo anda mal y no se puede arreglar en el momento:
1. **Mirá la descripción del PR** de la versión nueva, la parte de "reversión". **Usá `-Volver` solo si dice que volver el
   código es compatible** (es lo normal: las migraciones son aditivas). Si dice que no, o no lo dice, **frená y avisame**.
2. La versión anterior: `previous` en `C:\Indecia\apps\api\version.json`, o en `instalaciones.log`.
3. **(admin)**:
   ```powershell
   cd C:\Indecia
   powershell -ExecutionPolicy Bypass -File .\scripts\ops\instalar.ps1 -Version <versión anterior> -Volver
   ```
4. **Qué hace:** instala el código anterior **sin tocar la base**. En el ensayo, la versión anterior funcionó con la base
   que ya tenía la migración nueva.
5. **Si el problema es de datos** (una migración que salió mal), volver el código no alcanza: **frená y avisame**. La
   reversión de esa migración (su `rollback.sql`, que viene con el PR) o la restauración del respaldo se deciden juntos.

El script **frena** si le pedís `-Volver` a una versión que no es anterior, o una versión anterior sin `-Volver`.

## 14. Si la instalación falla
Mirá **en qué paso** frenó el script (las líneas `==> 1/6` a `==> 6/6`):
- **En 1/6 o 2/6 ("NO SE INSTALÓ NADA NUEVO"):** no cambió nada. Corregí lo que dice el mensaje y volvé a correrlo.
- **En 3/6 o 4/6 ("FALLÓ LA INSTALACIÓN"):** la versión registrada sigue siendo la anterior y el servicio quedó detenido.
  - si fue algo pasajero (sin internet en `npm ci`), corré **el mismo comando** de nuevo;
  - si no, para dejar andando lo que había: **reinstalá la versión que dice `version.json`, sin `-Volver`**
    (`-Version <la de version.json>`), y pasame el final de la salida y las últimas líneas de `instalaciones.log`.
- **En 6/6 (no respondió en 90 s):** la versión nueva quedó registrada pero no arranca bien. Mirá
  `C:\Indecia-servicio\logs\` y pasame las últimas líneas; si el local tiene que abrir, volvé a la anterior con `-Volver`
  (paso 13, mirando antes el PR).
- **"El código y las migraciones quedaron instalados, pero no existe el servicio":** falta el paso 9.
- **Nunca** edites archivos del código a mano en la PC del local ni corras comandos de la base que no estén en esta guía.

## Antes del primer dato real
Nada real entra (ni clientes, ni ventas, ni la importación de Loguisoft) hasta que estén **todos**:
- el disco cifrado (paso 3), con la clave comprobada en el gestor y en papel (D-80);
- el servicio con su propia cuenta sin administrador (paso 9.5);
- F3.8 y el respaldo cifrado diario ([`respaldo.md`](respaldo.md), paso 4 del orden, D-135), con la primera restauración
  de prueba hecha antes del primer `--apply` real (D-146);
- la verificación en dos pasos de todas las cuentas de Indecia (paso 1).

---

## Lo que se comprobó en el ensayo (PC de desarrollo, 17 y 18/11/2026, datos ficticios)
- El script frena antes de cambiar nada con: una versión fuera de `main`, una inexistente, `DATABASE_URL` con root, sin
  confirmar el respaldo, una versión anterior sin `-Volver`, `-Volver` a la misma versión, una rama en vez de una
  versión y variables de ensayo sin `-Ensayo`.
- Primera instalación (22 migraciones) con el usuario de migraciones y una clave con caracteres especiales; la versión
  quedó registrada y `/api/health` la informa.
- La app en producción con el usuario de **solo datos**: `/api/ready` OK, web con CSP y `no-store` en `/api`; los 5
  `verify-*.mjs` pasan con ese usuario; `CREATE TABLE` y `DROP TABLE` le dan "denied".
- Actualización sin migración, con una migración ficticia, y vuelta atrás con `-Volver`: la versión anterior arranca y
  funciona con la base que ya tenía la tabla nueva.
- **Encontrado y corregido:** con MySQL 8.4 un usuario nuevo no se podía conectar desde la app (clave pública RSA); la
  app ahora la pide solo si la base está en la misma PC.
- **No ensayado:** el servicio de Windows real (WinSW), el paso 6/6 del script con el servicio, Tailscale Serve y el
  cifrado del disco; quedan para la PC del local con esta guía.
