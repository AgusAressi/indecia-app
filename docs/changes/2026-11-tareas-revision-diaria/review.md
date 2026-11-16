# F2.4 · Tareas y revisión diaria · Review

> Rama `tp2/f2-4-tareas`. Plan aprobado por Agus el 16/11/2026 (`plan.md`). Decisiones D-112, D-114 y D-115 de
> `changes/2026-11-tp2-fase-0/dudas.md`.

## Qué se hizo
- **D-112 (primero, en la misma rama):** el aviso "no alcanza el stock de los lotes" aparece si el producto tiene apertura o al menos un lote recibido (`skusWithStockBase`). Solo queda sin aviso el producto sin ninguna base de stock.
- **Migración aditiva `202611160002_tasks`:**
  - `Task`, `TaskLot` (único por lote y origen, D-15) y `ScheduledRun` (único por tarea programada y día);
  - los tipos son texto con CHECK;
  - una tarea `DONE` exige quién y cuándo.
- **Revisión diaria (`apps/api/src/inventory/daily-review.ts`):**
  - **Qué avisa:** los lotes activos, con saldo y con fecha, que no se avisaron antes, en "vence pronto" o vencidos (D-114). Arma **una tarea por día** (CA-VTO-06) en una sola transacción.
  - **Recuperación:** como cada lote se avisa una sola vez, la revisión que sigue a un día caído agarra todo lo pendiente.
  - **Chequeo cada 15 minutos** con `setInterval` y `unref` (D-115). El primer chequeo es inmediato, así que también cubre el arranque.
  - **Cuándo corre:** si ya pasaron las 6:00 de Córdoba y no hay una ejecución OK de hoy. Una ejecución `RUNNING` de más de 15 minutos se considera caída.
  - **Registro:** lo que hace el sistema queda en `ScheduledRun`, con los conteos y sin datos (D-114). Si falla, queda `FAILED` solo con el código del error.
- **API (`apps/api/src/tasks.ts`):**
  - **Lista, alta manual y "hecha":** los tres roles (`tasks.use`). La lista muestra los lotes sin costos. "Hecha" no se puede deshacer y una segunda vez da 409.
  - **Estado y "Reintentar" de la revisión:** solo A y S (`tasks.review`).
  - **Auditoría:** crear una tarea y marcarla hecha queda en `AuditEvent`, con el autor.
- **Web:**
  - la pantalla "Tareas", con pendientes y hechas;
  - los lotes de cada tarea automática;
  - "Marcar como hecha" con confirmación;
  - "Nueva tarea";
  - en el inicio, "N tareas pendientes" y, para A y S, el aviso de la revisión con "Reintentar".

## Desvíos y por qué
- **La toma de la ejecución del día primero intenta crear la fila;** solo si ya existe, la bloquea. La primera versión bloqueaba una fila que todavía no existía, y con dos revisiones a la vez MySQL daba un deadlock (1213). Lo detectó la prueba de `verify-procurement`.
- **"Asignar a" no está en el formulario:** no hay un listado de personas que la vendedora pueda pedir. La API lo acepta igual.
- **El programador admite que le pasen la función que corre la revisión,** para poder probarlo con un reloj simulado.

## Verificación (Node 24, MySQL de prueba `indecia-test-db`)
- **typecheck**, **tests de la API y de la web** y **build**: el resultado exacto va en la descripción del PR.
- **`TASKS_DB_TEST`** cubre:
  - CA-VTO-06 (4 lotes, una tarea);
  - repetir el mismo día no duplica;
  - la recuperación de un día caído (al día siguiente solo entra el lote nuevo);
  - una ejecución `RUNNING` de 5 minutos se respeta y una de 20 se retoma;
  - CA-TAR-01: la vendedora la marca hecha, queda registrada, una repetición es idempotente y una segunda vez da 409;
  - la tarea manual y la lista sin costos.
- **Tests puros:**
  - las 6:00 de Córdoba con reloj simulado;
  - el `RUNNING` caído;
  - el chequeo no se superpone;
  - qué lotes se avisan.
- **`verify-procurement`:** dos revisiones simultáneas sobre una base nueva: corre una sola. Pasó 3 veces seguidas.
- **Navegador**, en celular y con datos ficticios (`capturas/`):
  - al arrancar la API, la revisión corrió y creó "Revisar 1 lote por vencer";
  - la tarea muestra su lote;
  - marcarla hecha muestra "Hecha por … el …".

## Revisión
**`seguridad`: aprobado, sin bloqueantes.**
- **Corregido:**
  - el log del programador guarda solo el código del error;
  - el tope de lotes va ordenado por fecha y marca `truncated`;
  - asignar a otra persona es solo de A y S, y está pendiente de tu ok (D-117).
- **Pregunta para Agus (D-116):** el título libre de una tarea podría llevar datos de salud de un cliente. Hoy la pantalla avisa "no anotes datos de salud ni preferencias de clientes".

**`revisor`: aprobado, sin bloqueantes.**
- **Corregido:**
  - los lotes ya avisados se excluyen en la consulta, así no ocupan el tope;
  - el test de recuperación ahora prueba de verdad un día caído (un lote que entra el 17/11);
  - si la tarea del día ya está hecha, los lotes nuevos van a otra tarea del mismo día (con test);
  - el programador se detiene al cerrar;
  - se revirtió un cambio de formato en `api.ts`;
  - se agregó el mensaje de `ASSIGN_NOT_ALLOWED`.
- **Preguntas para Agus:**
  - **D-117:** asignar tareas, solo A y S;
  - **D-118:** auditar "Reintentar";
  - **D-119:** un lote vencido de un producto "no vence";
  - **D-120:** el rango de fechas de las tareas manuales.
- **Para Mati:** lo pendiente quedó en `dudas.md`.
