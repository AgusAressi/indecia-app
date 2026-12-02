# Respaldo cifrado · guía para Agus

> 02/12/2026 · Plan aprobado con D-146 (`docs/changes/2026-12-respaldo-cifrado/plan.md`). Lo marcado **[según el plan]**
> depende de lo que Agus traiga del local (Windows, segundo disco, cuenta de Google, horarios).
> **Esto lo hacés vos en la PC servidor.** Ningún agente se conecta a esa PC.

## La idea en simple
- **Respaldo:** todas las noches se saca una copia de la base de datos. Si la PC se rompe, se la roban o le entra un
  virus, con esa copia se recupera todo hasta la noche anterior.
- **Cifrado con dos claves:**
  - la **pública** está en el servidor y solo sirve para **cerrar** la copia (como un candado abierto que cualquiera
    puede cerrar);
  - hay **dos privadas**, que son las únicas que **abren**, y ninguna está en el servidor: **la tuya**, en tu gestor de
    contraseñas, y **la de la dueña**, en un sobre que guarda ella. Cada copia se cierra para las dos, y **cualquiera
    de las dos la abre sola**: si se pierde una, queda la otra.

  Si alguien se lleva la PC o entra al Drive, las copias no le sirven.
- **Dónde quedan:** en una carpeta de Drive de la cuenta de Indecia y, si hay, en un segundo disco.
- **Sin frenar la caja:** la copia es una "foto" de un instante. Mientras se saca, se puede seguir vendiendo.
- **Aviso:** si una noche no salió bien, Administración y Superadmin lo ven al entrar a la app. La vendedora no.

## Antes de empezar
- El PR del respaldo mergeado e instalado en la PC servidor con `instalar.ps1`.
- La PC servidor con el disco cifrado (BitLocker) y vos con un usuario administrador.
- Tu gestor de contraseñas abierto, un sobre, una impresora que no sea de red (o escribir a mano), y la segunda PC (la
  del mostrador) para la prueba.
- Una hora tranquila, con el local cerrado.

---

## Paso 1 · Crear las dos claves (nunca en el servidor)
**Qué es:** cada uno (vos y la dueña) genera **su propio** par de claves. La pública de cada uno va al servidor; la
privada la guarda cada uno, y nadie más la ve.

**Qué hacés:**
1. Bajá `age` de su página oficial de GitHub (`FiloSottile/age`, el zip `windows-amd64`). Pasame la versión y el
   resultado de `Get-FileHash` del zip, y lo comparamos con lo publicado.
2. **Tu clave**, en tu PC:

   ```powershell
   age-keygen -o clave-agus.txt
   ```

   - Muestra la clave pública (empieza con `age1…`): anotala como "pública de Agus". No es secreta.
   - La línea que empieza con `AGE-SECRET-KEY-1…` es tu **privada**: va a tu gestor, como nota segura "Indecia, clave
     de respaldo (Agus)", con la fecha.
   - Borrá `clave-agus.txt` y vaciá la papelera.
3. **La clave de la dueña**, con ella al lado, en una PC que no sea el servidor (puede ser la tuya):

   ```powershell
   age-keygen -o clave-duena.txt
   ```

   - La pública: anotala como "pública de la dueña".
   - La privada se **imprime** (en una impresora que no sea de red) o se escribe a mano, en mayúsculas y bien clara, con
     la fecha y la pública al lado. **No se guarda en ningún otro lado:** ni en tu gestor ni en la PC.
   - Borrá `clave-duena.txt` y vaciá la papelera.
4. Las **dos públicas** van a la configuración del respaldo (paso 4).

**Cómo sé que funcionó:** la prueba de abajo abre el archivo con cada clave por separado.

### Probar las dos claves antes de cerrar el sobre
1. Cifrá un archivo de prueba sin datos (un `prueba.txt` que diga la fecha) **para las dos públicas**:

   ```powershell
   age -r age1PUBLICA_DE_AGUS -r age1PUBLICA_DE_LA_DUENA -o prueba.txt.age prueba.txt
   ```

2. **Con tu clave:** copiá tu privada del gestor a un archivo temporal y descifrá:

   ```powershell
   age -d -i mi-clave.txt prueba.txt.age
   ```

3. **Con la de la dueña:** en **otra PC**, tipeá la clave **desde el papel** en un archivo temporal y descifrá igual.
4. Borrá los dos archivos temporales.

**Cómo sé que funcionó:** los pasos 2 y 3 muestran, **cada uno por su lado**, el texto de `prueba.txt`. Si el del papel
da error, tiene un error de tipeo (la clave tiene una suma de control que lo detecta): se corrige la copia en papel. Recién
ahí se cierra el sobre, la dueña lo firma con la fecha y lo guarda.

## Paso 2 · El usuario de MySQL para el respaldo
**Qué es:** un usuario de la base que **solo puede leer** (y anotar el resultado del respaldo). Si alguien roba su
contraseña, no puede borrar ni cambiar nada.

**Qué hacés:** en el servidor, correr la parte de `indecia_backup` de `scripts/ops/usuarios-mysql.sql` como root,
eligiendo una contraseña larga y nueva que guardás en el gestor **[según el plan]**.

**Cómo sé que funcionó:**
- Como root, `SHOW GRANTS FOR 'indecia_backup'@'localhost';` muestra solo `SELECT, SHOW VIEW, TRIGGER` sobre
  `indecia` y `INSERT, UPDATE` sobre `ScheduledRun`.
- Entrando como `indecia_backup`, `CREATE TABLE x (i INT);` da **"denied"**.

## Paso 3 · El usuario de Windows de la tarea
**Qué es:** una cuenta de Windows sin permisos de administrador, solo para correr el respaldo. Si alguien abusa del
script, no toma la PC.

**Qué hacés** (como administrador):
1. Crear el usuario local `indecia-respaldo`, estándar, con una contraseña larga que guardás en el gestor.
2. Si Windows es Pro: en `secpol.msc`, "Denegar el inicio de sesión local" para `indecia-respaldo`, así no puede entrar
   en la pantalla. En Home no existe: queda anotado como riesgo aceptado.
3. Crear las carpetas `C:\Indecia-respaldo\secreto`, `C:\Indecia-respaldo\config` y `C:\Indecia-respaldo\bin`. Las de
   trabajo, logs y copia local las crea el script del paso 6.
4. Copiar `age.exe` y `rclone.exe` (los del paso 1 y 4.2, ya verificados) a `C:\Indecia-respaldo\bin`.
5. Dejar `secreto` solo para `indecia-respaldo` (lectura), Administradores y SYSTEM:

   ```powershell
   icacls C:\Indecia-respaldo\secreto /inheritance:r /grant:r "indecia-respaldo:(OI)(CI)RX" "*S-1-5-32-544:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F"
   ```

**Cómo quedan los permisos** (los del resto de `C:\Indecia-respaldo` los pone el script del paso 6; no hace falta
tocarlos a mano):
- `C:\Indecia-respaldo`, sin herencia: Administradores y SYSTEM control total, `indecia-respaldo` solo lectura y
  ejecución. Así no quedan "Usuarios autentificados" con permiso de modificar, que es lo que hereda una carpeta nueva en
  `C:\`.
- `trabajo` y `logs`: además, `indecia-respaldo` puede modificar.
- La copia local (si hay): sin herencia, Administradores y SYSTEM control total, `indecia-respaldo` modificar.
- `secreto`: lo de arriba, solo lectura para `indecia-respaldo`.
- `C:\Indecia` no cambia: sigue solo para Administradores y SYSTEM. Por eso la tarea corre una **copia** de los scripts
  en `C:\Indecia-respaldo\bin` (la deja el paso 6).

**Cómo sé que funcionó:**
- `icacls C:\Indecia-respaldo\secreto` muestra solo esos tres.
- Con tu usuario sin "ejecutar como administrador", abrir un archivo de esa carpeta da **acceso denegado**.
- Después del paso 6, `icacls C:\Indecia-respaldo` muestra solo `BUILTIN\Administradores` (o `Administrators`) y
  `NT AUTHORITY\SYSTEM` con `(F)`, e `indecia-respaldo` con `(RX)`.

## Paso 4 · Las dos credenciales que quedan en la PC
**Qué son:** la contraseña de `indecia_backup` (para leer la base) y el permiso para subir a Drive. Las dos van en
`C:\Indecia-respaldo\secreto`.

**Qué hacés:**
1. **MySQL:** un archivo `mysql.cnf` con:

   ```ini
   [client]
   user=indecia_backup
   password=LA_CONTRASEÑA_DEL_PASO_2
   ```

2. **Drive:** con `rclone` (de su página oficial; verificamos el `SHA256SUMS` igual que con age):
   - en **tu PC**, `rclone authorize "drive" --drive-scope drive.file` abre el navegador. Entrás con la cuenta de Indecia
     (con su segundo factor) y das el permiso;
   - copiás el token que muestra y lo pegás en el `rclone.conf` del servidor **[según el plan]**.

   El permiso `drive.file` hace que rclone **solo vea lo que él subió**: no ve el resto del Drive, ni Gmail, ni
   Tailscale.
3. **Las dos claves públicas** (la tuya y la de la dueña) van en la configuración del script **[según el plan]**. No son
   secretas.

**Cómo sé que funcionó:**
- `rclone lsd` con ese `rclone.conf` **no** muestra las otras carpetas del Drive. Solo ve las que crea él.
- El paso 5 sale bien.

## Paso 5 · Primer respaldo a mano
**Qué hacés:** correrlo a través de la tarea, así corre con el usuario, los permisos y la copia de los scripts de verdad,
y deja su bloqueo para que no se cruce con una instalación. Si todavía no registraste la tarea, hacé primero el paso 6 y
volvé acá:

```powershell
Start-ScheduledTask -TaskName "Indecia respaldo"
```

(Lo mismo cada vez que quieras un respaldo a mano. No corras `node respaldo.mjs` con tu usuario de administrador.)

**Cómo sé que funcionó:**
- El log del día en `C:\Indecia-respaldo\logs\` termina en **OK**, con el tamaño y un código (hash).
- **El token de Drive se renueva solo:** `secreto` es de solo lectura para `indecia-respaldo`, así que rclone no puede
  guardar el token renovado en `rclone.conf`. Tiene que subir igual. Para comprobarlo, corré la tarea otra vez **más de
  una hora después** (el token de acceso dura una hora): el log tiene que decir otra vez `diarios/: ok` y la tarea
  terminar con código 0. Si falla por eso, avisame antes de seguir.
- En drive.google.com, con la cuenta de Indecia, en `Indecia-respaldos/diarios/` está el archivo de hoy, con un tamaño
  parecido.
- Si hay segundo disco, también está la copia ahí.
- Al entrar a la app como Administración, **no** aparece el aviso de respaldo.
- El log **no** tiene contraseñas, tokens, nombres ni importes: abrilo y fijate.

## Paso 6 · La tarea de Windows
**Qué es:** el Programador de tareas de Windows corre el respaldo solo, todas las noches, aunque nadie haya iniciado
sesión. Si a esa hora la PC estaba apagada, lo corre apenas se prende.

**Qué hacés:** como administrador, en PowerShell, con la hora del cierre más un margen (por defecto 23:00) y la carpeta de
la copia local, si hay segundo disco **[según el plan]**:

```powershell
C:\Indecia\scripts\ops\instalar-respaldo.ps1 -Hora 23:00 -CopiaLocal D:\Indecia-respaldo\copias
```

Pide la contraseña de `indecia-respaldo` (del paso 3) y registra la tarea "Indecia respaldo". Sin `-CopiaLocal`, queda
la copia local que ya estaba configurada (la primera vez, ninguna); con `-SinCopiaLocal`, se saca. Si después cambia el
horario o aparece un disco, se vuelve a correr con los valores nuevos.

Antes de tocar nada controla las carpetas de la configuración, y si no cumplen, frena:
- `workDir` y `logDir`, dentro de `C:\Indecia-respaldo` y fuera de `secreto`, `bin` y `config`;
- la copia local, ni la raíz de un disco, ni dentro de `C:\Indecia`, de `secreto` ni de `C:\Windows` o `Program Files`.

También frena si `indecia-respaldo` es administrador, o si no puede comprobarlo.

**Dónde quedan los scripts:** la tarea corre `C:\Indecia-respaldo\bin\respaldo.mjs` (con `respaldo-lib.mjs` al lado), una
copia que deja este script; `C:\Indecia` no se toca. **Si una versión nueva cambia `scripts\ops\respaldo*.mjs`** (lo dice
el PR), después de `instalar.ps1` volvé a correr `instalar-respaldo.ps1` para actualizar la copia.

**Ojo con la instalación de versiones nuevas:** mientras corre `instalar.ps1`, existe el archivo
`C:\Indecia-respaldo\instalacion-en-curso.lock` y el respaldo no corre (avisa "instalación en curso"). Se borra solo al
terminar. Si la ventana de la instalación se cerró a la fuerza, el archivo queda: borralo a mano, y el respaldo vuelve a
correr. Al revés también: si hay un respaldo corriendo (la tarea, o el archivo `respaldo-en-curso.lock` en
`C:\Indecia-respaldo\trabajo`), `instalar.ps1` no arranca. Si la tarea no está corriendo y ese archivo tiene más de una
hora, es de una corrida cortada: borralo.

**Qué deja configurado** (no hace falta tocarlo a mano):
- los permisos de `C:\Indecia-respaldo` (paso 3) y la copia de los scripts en `bin`;
- usuario `indecia-respaldo`, "tanto si el usuario inició sesión como si no";
- todos los días a la hora pedida;
- "**Ejecutar la tarea lo antes posible si se omitió un inicio programado**" (pedido de Mati);
- se detiene si dura más de 1 hora y no arranca otra si ya hay una corriendo;
- no exige corriente alterna ni red.

**Cómo sé que funcionó:**
- `icacls C:\Indecia-respaldo` muestra solo Administradores y SYSTEM con `(F)` e `indecia-respaldo` con `(RX)`;
  `icacls C:\Indecia-respaldo\trabajo` y `...\logs` suman `indecia-respaldo` con `(M)`.
- `C:\Indecia-respaldo\bin` tiene `respaldo.mjs`, `respaldo-lib.mjs`, `age.exe` y `rclone.exe`.
- En el Programador de tareas, la tarea "Indecia respaldo" muestra esa hora, y en "Configuración" está tildado "lo
  antes posible si se omitió".
- Clic derecho → **Ejecutar**: "Resultado de la última ejecución" dice "La operación se completó correctamente (0x0)", y
  el log y Drive tienen un archivo nuevo.
- **La prueba de "lo antes posible":** una noche, apagá la PC antes de la hora y prendela después, **sin iniciar
  sesión**. En unos minutos aparece la corrida en el log y en Drive.

## Paso 7 · Probar el aviso
**Qué hacés:** romper algo a propósito y ver que la app avisa.
1. Cambiá una letra de la contraseña en `mysql.cnf` y corré la tarea a mano.
2. Entrá a la app como Administración y después como Vendedora.
3. Volvé a dejar bien la contraseña y corré la tarea otra vez.

**Cómo sé que funcionó:** en el punto 2, Administración ve el aviso de que el respaldo falló y la Vendedora no. En el
punto 3, el aviso desaparece.

## Paso 8 · Probar que un borrado no se pierde (CP-SEG-22)
**Qué hacés:** con el `rclone.conf` del servidor, borrá un archivo de prueba que hayas subido (no un respaldo real).

**Cómo sé que funcionó:** el archivo aparece en la **papelera** de Drive y lo podés restaurar desde ahí. Sacá una
captura para el registro (CA-SEG-03).

**Ojo:** esto protege contra un borrado común. Alguien que controle la PC podría vaciar la papelera. Por eso, una vez por
mes bajás la copia mensual a tu PC o a un pendrive que no queda en el local **[según el plan]**.

## Paso 9 · Restauración de prueba en la segunda PC
**Para qué:** comprobar que con el sobre y una copia de Drive se recupera todo, y en cuánto tiempo (tiene que ser menos de
4 h). **La primera, antes del primer `--apply` real** **[según el plan]**.

**Antes, una sola vez, en la PC del mostrador:**
- **El disco tiene que estar cifrado (BitLocker).** Mientras dura la carga, la clave queda unos segundos en un archivo
  temporal (ver abajo), y la base de prueba tiene los datos reales.
- Un usuario de MySQL **solo para la prueba**, con permisos únicamente sobre `indecia_restore_prueba` (así, aunque algo
  salga mal, no puede tocar otra base), y su archivo de opciones `[client]` en una carpeta solo tuya:

  ```sql
  CREATE USER 'indecia_restore'@'localhost' IDENTIFIED BY '<CLAVE_LARGA_DEL_GESTOR>';
  GRANT ALL PRIVILEGES ON indecia_restore_prueba.* TO 'indecia_restore'@'localhost';
  ```

**Qué hacés** (en la PC del mostrador, con MySQL de prueba):
1. Anotá la hora de inicio.
2. Bajá de drive.google.com el último archivo de `diarios/`, y buscá en el log de ese día del servidor
   (`C:\Indecia-respaldo\logs\respaldo-AAAA-MM-DD.log`) la línea `[cifrado] ok: … sha256 XXXXXXXXXXXXXXXX…`: esos 16
   caracteres son el "sha256" del archivo.
3. Tené a mano una de las dos claves: la primera vez, la del sobre de la dueña (así se prueba la que no está en un gestor).
4. Corré `restaurar.mjs`:

   ```powershell
   node C:\Indecia\scripts\ops\restaurar.mjs --archivo <el .sql.gz.age bajado> --mysql-opciones <tu archivo [client]> `
     --age <ruta completa de age.exe> --mysql "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" `
     --sha256-prefijo XXXXXXXXXXXXXXXX
   ```

   - primero comprueba el sha256: si no coincide con el del log, frena sin pedir la clave (el archivo no es el que se
     subió, o se dañó al bajarlo);
   - pide la clave, que tipeás desde el papel y no se ve. Para dársela a age, queda **unos segundos en un archivo
     temporal** de tu usuario y se borra apenas age la lee (también si cortás con Ctrl+C o cerrás la ventana);
   - carga la copia en una base nueva, `indecia_restore_prueba`, sin tocar ninguna otra (se niega con `indecia` e
     `indecia_dev`, y si la base ya existe).
5. Mirá los controles que muestra el script.

**Cómo sé que funcionó:**
- El script muestra **todo en verde**:
  - la misma cantidad de tablas;
  - la base al día con las migraciones;
  - los totales (ventas, movimientos de stock, clientes, última venta);
  - las ventas del último día, el stock de 5 productos, el saldo de 3 clientes y el último turno, iguales a los que anotó
    el respaldo. El script muestra solo la fecha y los ids, nunca los importes.
- `npx prisma migrate status` contra esa base dice que está al día (el script te recuerda cómo).
- Podés entrar a la app contra esa base, escuchando solo en 127.0.0.1 y sin correo, y ver la última venta del día del
  respaldo.
- Pasaron menos de 4 h.

**Al terminar:**
- borrá la base de prueba;
- anotá en el registro de mantenimiento la fecha, quién, cuánto tardó y el resultado;
- armá un sobre nuevo, firmado.

## La rutina después
| Cada | Qué mirás | Cómo sé que está bien |
|---|---|---|
| Día | Nada: si falla, la app avisa al entrar | No hay aviso de respaldo en el inicio |
| Mes | Bajar la copia mensual fuera del local; mirar en Drive que haya 30 diarias | El archivo del mes está en tu PC o pendrive |
| 3 meses | Restauración de prueba (paso 9), alternando: una vez con la clave del sobre de la dueña, otra con la tuya | Todo en verde, menos de 4 h, anotado |
| Si cambia una clave | Volver a hacer el paso 1 para esa clave y el 4 con la pública nueva | Un respaldo nuevo se abre con la clave nueva |
| Si cambia el horario o aparece un disco | Volver a correr `instalar-respaldo.ps1` con los valores nuevos (paso 6) | La tarea muestra la hora nueva y el log, la copia local |

## Si algo sale mal
- **La app avisa "falló el respaldo"** (aviso rojo): mirá el último log en `C:\Indecia-respaldo\logs\`. El código de
  error dice qué paso falló (base, cifrado, Drive). Sin red, la copia local se hace igual: esa noche el aviso es
  amarillo y, al día siguiente, si sigue sin llegar a Drive, rojo.
- **La app avisa "el respaldo está en Drive, pero no se pudo guardar la copia local o borrar las viejas"** (aviso
  amarillo, D-147): el respaldo del día está a salvo. En el log, `LOCAL_COPY_FAILED` es la copia local o el borrado de
  las copias locales viejas (el log dice cuál; ¿el disco está conectado y tiene lugar?) y `RETENTION_FAILED` es el
  borrado de las diarias viejas en Drive (¿el Drive está lleno?).
- **Se perdió la PC servidor:** se instala Indecia en otra PC y se sigue el paso 9 contra la base real. Restaurar de
  verdad lleva pasos extra (volver a aplicar anonimizaciones y retiros de consentimiento posteriores a la copia, cerrar
  sesiones), que todavía hay que definir **[pendiente del plan]**.
- **Se filtró el token de Drive:** en la cuenta de Indecia, "Seguridad" → "Apps de terceros con acceso", se quita el
  acceso de rclone y se repite el paso 4.2.
- **Riesgo a tener en cuenta: Drive más de 31 días sin respaldos nuevos** (PC apagada, sin red o con la tarea rota).
  La retención borra de `diarios/` lo que tiene más de 31 días, y corre el primer día que una diaria vuelve a subir: ese
  día `diarios/` queda solo con la de hoy (las viejas van a la papelera de Drive, 30 días). Las de `mensuales/` y
  `anuales/` no se tocan. Si pasa, antes de que vuelva a correr, bajá a tu PC las diarias que quieras conservar.
