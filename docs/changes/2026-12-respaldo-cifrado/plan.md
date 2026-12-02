# Respaldo cifrado · plan

> Carril normal · 02/12/2026 · **Aprobado por Agus el 02/12 con las recomendaciones y los ajustes de D-146.** Paso 4 del orden (D-135), inmediatamente después de F3.7
> PR A y antes de cualquier `--apply` real (D-144). Requisitos: `08` §7 (respaldo y restauración), F-07/F-08, CP-SEG-19,
> 21 y 22, CA-SEG-02 y 03; `06` (D-027, punto 4); D-023, D-68, D-69, D-80. Relevamiento: `asesor-infra`, 02/12.

## Qué hay hoy
- **MySQL 8.4 nativo en Windows** (servicio `MySQL84`, solo en 127.0.0.1); todas las tablas son InnoDB; no hay vistas,
  rutinas, triggers ni eventos.
- **Usuarios de MySQL:** `indecia_app` e `indecia_migrate`. No hay usuario de respaldo.
- **No hay ningún script** de respaldo ni de restauración. `instalar.ps1` solo pregunta "¿Hiciste el respaldo?".
- **Ya existe el patrón del aviso:**
  - la tabla `ScheduledRun`, que usan la revisión diaria y la purga;
  - `GET /tasks/daily-review/status`, con el permiso `tasks.review` (solo A y S);
  - el aviso en `HomeTasks.tsx`.

## Cómo funciona (en una línea)
Todas las noches, una tarea de Windows corre un script de Node que:
1. saca una foto de la base sin frenar la caja;
2. la comprime y la cierra con la clave pública;
3. la sube a una carpeta de Drive y deja una copia local;
4. anota el resultado.

Si algo sale mal, A y S lo ven al entrar. La clave que abre los respaldos nunca está en la PC servidor.

## Decisiones (recomendación primero)
1. **Usuario `indecia_backup` solo de lectura:** `SELECT, SHOW VIEW, TRIGGER ON indecia.*`, solo desde `localhost`.
   - Sin `LOCK TABLES` ni `PROCESS`, porque `--single-transaction` y `--no-tablespaces` no los necesitan.
   - Si MySQL pide `FLUSH_TABLES` en la prueba, se agrega solo ese.
   - **Excepción:** `INSERT, UPDATE ON indecia.ScheduledRun`, para anotar el resultado (decisión 5). Se anota como
     excepción al principio 3 de `08`.
2. **Volcado consistente sin frenar la caja:** `mysqldump --single-transaction --quick --no-tablespaces --hex-blob
   --set-gtid-purged=OFF --default-character-set=utf8mb4 --triggers indecia`.
   - Saca una "foto" en un instante, y la caja sigue vendiendo.
   - Sin `--databases`, así se puede restaurar en una base con otro nombre sin pisar nada.
   - **El script controla que el volcado esté completo:** mysqldump tiene que terminar con código 0 y con la línea
     `-- Dump completed`. Si no, falla, aunque el cifrado haya salido bien.
   - **No corre si hay una instalación en curso,** porque un `ALTER` en medio rompe la foto.
3. **Cifrado con clave pública, con `age`:**
   - Un solo `.exe`, sin instalar; la clave privada es una línea con suma de control.
   - GPG tiene claves que vencen y, si vence, el respaldo deja de cifrar.
   - **Dos destinatarios** (Agus, D-146): una clave de Agus, en su gestor, y otra de la dueña, en su sobre. Cada uno
     genera y guarda la suya, y cualquiera de las dos descifra sola. Se prueban las dos antes de cerrar el sobre. Cambia
     `08` §7.3 (anotado para Mati).
   - **Nunca queda nada en claro en el disco:** mysqldump → gzip (`zlib` de Node) → age, en un solo flujo, y solo se
     escribe el `.sql.gz.age`.
   - **El script es de Node, no de PowerShell:** PowerShell 5.1 corrompe los datos binarios en los pipes. Además, Node ya
     está instalado y se puede probar con `node --test`.
4. **Llegada a Drive con `rclone` y alcance `drive.file`:**
   - **Qué guarda la PC:** un token que solo ve los archivos que subió rclone. No ve el resto del Drive, ni Gmail, ni
     Tailscale. Drive para escritorio, en cambio, deja abierta toda la cuenta de Indecia.
   - **Cuenta:** la de Indecia (D-68), carpeta `Indecia-respaldos`, con verificación en dos pasos.
   - **Sube con `--immutable`:** no pisa un archivo que ya existe.
   - **Retención** (`08`):
     - `diarios/`: 30 (el script borra solo ahí, los de más de 31 días, y van a la papelera);
     - `mensuales/`: 12, el primer respaldo de cada mes;
     - `anuales/`: 10, el primero del año.
   - **Copia local:** las últimas 14, en una **ruta configurable** (D-146; segundo disco o disco externo, según lo que
     haya en el local). Sin ruta configurada, no hay copia local y el estado lo dice (`localCopy: null`).
   - **Límite:** Drive personal **no es inmutable**. Un atacante que controle la PC puede borrar los respaldos con el
     mismo token. La papelera (30 días) frena un borrado común, no a alguien que la vacía. **Aceptado por Agus (D-146),
     con una copia mensual fuera del local:** Agus baja la mensual a su PC o a un pendrive que no queda en el local.
5. **Aviso en el inicio de A y S:**
   - **Cómo se entera la app:** el script anota cada corrida en `ScheduledRun` (`job='BACKUP'`), con solo números y
     códigos: tamaño, duración, hash corto, si subió a Drive, si hizo la copia local y el código de error.
   - **Endpoint nuevo:** `GET /system/backup/status`, con `tasks.review`. La Vendedora recibe 403, con su test. Se suma a
     `06` §4 antes del código.
   - **Qué cuenta como falla:**
     - ningún respaldo OK en las **últimas 26 h** (cubre "no corrió", PC apagada y MySQL caído);
     - el último respaldo falló;
     - quedó "corriendo" más de 2 h;
     - el archivo pesa menos de la mitad que el último OK;
     - subió la copia local pero no la de Drive (aviso más leve).
   - **Contrato:** `06` §4.9.
   - **Sin el aviso de "restauración de prueba vencida":** la prueba se hace en otra PC y no escribe en la base real.
     Queda en el registro de mantenimiento y en la rutina trimestral de la guía.
   - **El aviso aparece donde hoy aparece el de la revisión diaria,** con un texto para el mostrador y sin detalles
     técnicos.
6. **Restauración de prueba en la segunda PC** (la del mostrador, porque es el plan B real, CP-SEG-21):
   - **Script `restaurar.mjs`:** no baja nada solo; Agus baja el archivo de Drive a mano. Descifra con la clave tipeada
     (por la terminal, sin guardarla), descomprime y carga en una base nueva `indecia_restore_prueba`. Nunca pisa
     `indecia`.
   - **Controles:**
     - la misma cantidad de tablas;
     - `prisma migrate status` al día;
     - las ventas del último día, el stock de 5 productos, el saldo de 3 clientes y el último turno coinciden con lo que
       anotó el respaldo;
     - se puede entrar a la app contra esa base, solo en 127.0.0.1 y sin correo.
   - **Al terminar:** se borra la base y se anota en el registro de mantenimiento la fecha, quién, cuánto tardó (menos de
     4 h) y el resultado.
   - **Restaurar de verdad** (no la prueba) lleva pasos extra: volver a aplicar las anonimizaciones y los retiros de
     consentimiento posteriores a la copia, y cerrar sesiones (`08` 7.4, D-143). **Hoy no existe ese procedimiento:**
     queda como pendiente aparte, con `seguridad`.
   - **Cuándo:** **la primera, antes del primer `--apply` real** (aprobado, D-146), porque D-144 usa este respaldo como
     reversión. Adelanta D-80, que la pedía antes del corte. Después, cada 3 meses.
7. **Tarea de Windows:**
   - **Cuenta:** un usuario local estándar `indecia-respaldo`, sin administrador, que no puede iniciar sesión en la
     pantalla. La tarea corre "tanto si el usuario inició sesión como si no".
   - **Cuándo:** todos los días, a una **hora configurable, por defecto 23:00** (D-146; Agus confirma los cierres en el
     local). También el domingo, así la regla de las 26 h queda simple.
   - **La tarea la registra un script** (`scripts/ops/instalar-respaldo.ps1`, con `-Hora` y `-CopiaLocal`), para no
     depender de tildar bien cada casilla del Programador de tareas.
   - **"Ejecutar la tarea lo antes posible si se omitió un inicio programado":** sí (Mati, D-69; CP-SEG-19).
   - **Si ya está corriendo:** no se inicia otra. **Se detiene** si dura más de 1 hora.
   - **No exige** corriente alterna ni red: sin red, igual hace la copia local y avisa que no subió.
   - **Reintentos de la subida:** dentro del script (`rclone --retries`).
   - **Logs:** en `C:\Indecia-respaldo\logs\`, uno por día, 60 días. Llevan hora, pasos, tamaño, hash y códigos de error.
     **Nunca** llevan contraseñas, el token, nombres ni importes.
8. **Credenciales que sí quedan en la PC** (dos, las dos acotadas):
   - el archivo de opciones de MySQL (`[client]`, usado con `--defaults-extra-file`);
   - el `rclone.conf`.

   Van en `C:\Indecia-respaldo\secreto\`, con permisos solo para `indecia-respaldo`, Administradores y SYSTEM, sobre el
   disco cifrado. La clave pública de age no es secreta, y la privada nunca está en la PC servidor.

## Qué se programa (un PR, carril normal)
- **`scripts/ops/instalar-respaldo.ps1`:** registra la tarea de Windows con la hora y la ruta de la copia local como
  parámetros, "lo antes posible si se omitió", sin otra instancia, límite de 1 hora y sin exigir corriente ni red.
- **`scripts/ops/respaldo.mjs`:** volcado, compresión, cifrado, copia local, subida, retención y anotación en
  `ScheduledRun`.
  - **Tests con `node --test`,** con un mysqldump, un age y un rclone simulados (E10): volcado incompleto, falla de
    cada paso, sin red, que no quede nada en claro y que el log no tenga secretos.
- **`scripts/ops/restaurar.mjs`:** descifrado y carga en una base de prueba, con los controles. Tiene tests con datos
  ficticios.
- **`scripts/ops/usuarios-mysql.sql`:** el usuario `indecia_backup`.
- **API:**
  - `GET /system/backup/status` con su regla;
  - tests de las reglas de falla y del 403 de la Vendedora;
  - el contrato en `06` §4.
- **Web:** el aviso en el inicio de A y S, con su test.
- **Guía:** `docs/operacion/respaldo.md`, con la instalación, la restauración en
  una página y "cómo sé que funcionó" en cada paso.
- **CI:** los tests de los scripts entran en `npm test`.
- **Revisiones:** `revisor` y `seguridad` (credenciales, datos personales y permisos).

**La instalación en la PC servidor la hace Agus,** siguiendo la guía. Ningún agente se conecta a esa PC (D-018).

## Preguntas para Agus
- **Respondidas el 02/12 (D-146):** 5 (sí, con copia mensual fuera del local), 6 (sí, antes del primer `--apply`), 7 (dos
  destinatarios).
- **Pendientes, las trae Agus del local:**
  1. Windows de la PC servidor: ¿Pro o Home?
  2. ¿Hay segundo disco o disco externo? Mientras tanto, la ruta de la copia local es configurable.
  3. La cuenta de Google de Indecia: ¿Gmail común o Workspace?
  4. Horarios de cierre reales. Mientras tanto, la hora es configurable, por defecto 23:00.

## Riesgos residuales
- Drive no es inmutable (decisión 4).
- `indecia_backup` puede escribir un "OK" falso en `ScheduledRun` (decisión 1). Para eso hace falta ya tener acceso a la
  PC.
- Entre el último respaldo y una falla se pierde, como mucho, una jornada (RPO de `08`).
- La restauración real todavía no tiene el procedimiento de revocaciones (decisión 6).
