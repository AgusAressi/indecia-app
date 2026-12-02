# Respaldo cifrado · review

> Carril normal · 02/12/2026 · Rama `tp2/respaldo-cifrado` · Plan aprobado por Agus con D-146 (`plan.md`).

## Qué se hizo
- **Scripts (`scripts/ops/`):**
  - `respaldo.mjs` + `respaldo-lib.mjs`:
    - mysqldump `--single-transaction` → gzip → age con dos destinatarios, en un solo flujo, sin nada en claro en el
      disco;
    - control de volcado completo (`-- Dump completed`);
    - copia local (últimas 14) y subida con rclone `--immutable` a `diarios/`, `mensuales/` y `anuales/`;
    - retención de `diarios/` solo si la diaria de hoy subió;
    - anotación en `ScheduledRun` (`job='BACKUP'`);
    - logs sin secretos, nombres ni importes.
  - `restaurar.mjs` + `restaurar-lib.mjs`:
    - descifra con la clave tipeada sin eco y carga en una base nueva; se niega con `indecia` e `indecia_dev`;
    - compara tablas, totales y los controles puntuales (ventas del último día, stock de 5 SKU, saldo de 3 clientes,
      último turno) contra lo anotado dentro del archivo cifrado;
    - `--sha256-prefijo` opcional antes de pedir la clave, y `--one-database`.
  - `instalar-respaldo.ps1`:
    - registra la tarea con `-Hora` (por defecto 23:00), `-CopiaLocal` o `-SinCopiaLocal`, "lo antes posible si se
      omitió", sin otra instancia, límite de 1 h y sin exigir corriente ni red;
    - copia los scripts a `C:\Indecia-respaldo\bin`;
    - deja `C:\Indecia-respaldo` sin herencia (Administradores y SYSTEM con control total, `indecia-respaldo` solo
      lectura), con Modificar solo en `trabajo`, `logs` y la copia local;
    - valida las rutas antes de dar permisos.
  - `instalar.ps1`: archivo de bloqueo `C:\Indecia-respaldo\instalacion-en-curso.lock`. Lo crea primero y después mira
    si el respaldo está corriendo.
  - `usuarios-mysql.sql`: `indecia_backup` (lectura, más `INSERT, UPDATE` en `ScheduledRun`).
  - Tests: 58, con mysqldump, mysql, age y rclone simulados. Entran en `npm test` (`test:ops`).
- **API:**
  - `GET /system/backup/status` con `tasks.review` (A y S; la Vendedora recibe 403 y no se lee la base);
  - reglas NEVER, STUCK, FAILED, STALE, SMALL y NOT_UPLOADED;
  - el último OK se busca aparte si quedó fuera de la ventana de 10 filas.
- **Web:** aviso en el inicio de A y S, sin jerga, "Avisale a quien mantiene el sistema". NOT_UPLOADED es leve.
- **Docs:**
  - `06` v1.11 §4.9 (contrato);
  - D-146 y los pendientes para Mati en `dudas.md`;
  - guía `docs/operacion/respaldo.md`, enlazada desde `instalacion.md`;
  - en F3.7, la lista de salida y el README de las muestras: la marca "¿Habilitar?" y la restauración antes del primer
    `--apply`.

## Desvíos (decididos en la sesión, menores)
- **Conteos antes y después del volcado:** el respaldo anota los dos. La restauración acepta cualquiera de los dos,
  porque la foto se saca en algún momento entre ambos.
- **`result = OK`** si la diaria llegó a Drive o la copia local salió bien. `uploaded` es `true` solo si llegó todo,
  así la mensual o anual que falló se reintenta al día siguiente (`06` §4.9, actualizado).
- **Nombre del archivo con la hora**, para que un respaldo a mano y el nocturno del mismo día no choquen con
  `--immutable`.
- **Respaldo a mano con `Start-ScheduledTask`**. El respaldo deja su propio bloqueo en `trabajo\`.
- **Si un PR cambia `respaldo*.mjs`**, hay que volver a correr `instalar-respaldo.ps1`, que actualiza la copia de `bin`.
  `instalar.ps1` no lo hace.
- **La clave privada en la restauración** pasa por un archivo temporal (no `age -i -`, que no se pudo verificar).
  Se borra con el primer trozo que devuelve age, en el `finally` y ante SIGINT, SIGBREAK, SIGTERM o SIGHUP.
- **El texto del aviso** dice "a quien mantiene el sistema", porque "al administrador" es el rol de la dueña.
- **Controles de la restauración:** se compara contra lo anotado al volcar, no contra la base viva. Se usan los 5 SKU
  y los 3 clientes de id más alto, no al azar. Anotado para Mati (`08` §7.5).

## Verificación (Node 24)
- `npm run typecheck` y `npm run build`: pasan.
- `npm test`: API 244 pasan y se omiten 12 (MySQL); web 211; scripts del respaldo 58.
- Los cinco `verify-*` contra el MySQL de prueba: ver la descripción del PR.
- **No probado con los programas reales** (mysqldump, age, rclone, Programador de tareas, icacls). Queda para la
  instalación en el local, siguiendo la guía: cada paso tiene su "cómo sé que funcionó".

## Revisión
- **`revisor`, dos pasadas.**
  - Primera: 3 bloqueantes, todos resueltos:
    - los controles de la restauración no eran los del plan;
    - el nombre de la migración se ocultaba;
    - los permisos de `C:\Indecia-respaldo`.
  - Segunda: sin bloqueantes. Aplicado: SIGHUP, el `DROP` a mano ante un error inesperado, el tiempo de rclone (10 min
    por llamada, para entrar en la hora) y la frase de §4.9.
- **`seguridad`, dos pasadas.**
  - Primera: 2 bloqueantes, los dos resueltos:
    - la tarea no podía leer `C:\Indecia`, y el bloqueo dejaba pasar el respaldo;
    - `C:\Indecia-respaldo` heredaba Modificar para cualquier usuario.
  - Segunda: sin bloqueantes. Aplicado:
    - la copia local tiene que ser nueva, estar vacía o tener solo respaldos;
    - se prohíben `C:\Users` y `C:\ProgramData`;
    - el error de la carga se muestra sin el texto del INSERT;
    - `INSTALL_IN_PROGRESS` si no se puede escribir el bloqueo propio.

## Riesgos residuales
- **Drive no es inmutable** (aceptado en D-146, con la copia mensual fuera del local).
- **`indecia_backup` puede escribir cualquier fila de `ScheduledRun`,** incluidas las de la revisión diaria. Para eso
  hace falta tener ya acceso a la PC. Anotado para Mati.
- **Sin aviso en la app** cuando falla solo la copia local o la retención, si la diaria subió (`LOCAL_COPY_FAILED` o
  `RETENTION_FAILED` con `problem: null`). Queda en el log. Pregunta abierta para Agus.
- **No existe todavía el procedimiento de restauración real** (volver a aplicar anonimizaciones y retiros de
  consentimiento): pendiente aparte, con `seguridad`.

## Preguntas para Agus
1. **Aviso leve** cuando falla solo la copia local o la retención (hoy no avisa): ¿se agrega al contrato, o alcanza con
   el log?
2. Siguen pendientes las 1 a 4 del plan (Windows, segundo disco, cuenta de Google, horarios).
