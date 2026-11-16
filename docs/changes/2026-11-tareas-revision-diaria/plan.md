# F2.4 · Tareas y revisión diaria · Plan

> Estado: **aprobado por Agus (16/11/2026) con las 5 recomendaciones** (D-114), más:
> 1. **Chequeo cada 15 minutos** en lugar del temporizador hasta las 6:00. Si ya pasaron las 6:00 de Córdoba y no hay
>    una ejecución OK de hoy, corre. Reemplaza el chequeo del arranque y se prueba con reloj simulado (D-115).
> 2. **Una ejecución en RUNNING hace más de 15 minutos** se considera fallida y se puede volver a correr, por el chequeo o
>    por "Reintentar". Con test (D-115).
> 3. **D-112** va con F2.4: el aviso de faltante aplica si el producto tiene apertura o al menos un lote recibido.
>
> Estado anterior: **propuesto, esperando el ok de Agus.** Carril normal. Rama `tp2/f2-4-tareas`, desde `main` (`8154691`, después del
> PR chico de D-109, #32). Revisa `revisor`. No pasa por `seguridad`: no toca dinero, permisos sensibles ni datos personales.
> Si la respuesta a la pregunta 3 cambia quién puede qué, pasa por `seguridad`.

## Qué cubre
**Requisitos de la tanda 1** (D-025 modificada por D-027):
- **RF-TAR-01:** una lista de tareas compartida, con tareas manuales y automáticas. Marcarla como hecha registra quién y cuándo.
- **RF-VTO-06:** cuando hay lotes que entran en "próximo a vencer", el sistema crea **una tarea por día** que los agrupa.
- **CA-VTO-06 y CA-TAR-01:** los criterios de aceptación.

**Diseño:**
- `04` M-02, la revisión diaria. Acá entra solo la parte de "por vencer".
- `05`: `TAREA`, `TAREA_LOTE` y `EJECUCION_PROGRAMADA`.
- `06` §2.2: corre a las 6:00 dentro del proceso de Node y se recupera al arrancar. Si falla, el inicio lo muestra.
- `08` §4.2: "Tareas: ver y marcar", para A, S y V.

**Decisiones:** D-15 (una tarea por tipo y por día, y `TaskLot` único por lote y tipo), D-020, D-69 (el respaldo va con una tarea de Windows) y F2.1 y F2.3 (el estado por fecha y el saldo por lote).

**Fuera de alcance** (lo que M-02 incluye pero quedó en la tanda 2 o en otra funcionalidad):
- **La promoción sugerida (RF-VTO-07):** va con F2.8, en la tanda 2.
- **Freezar y la tolerancia del freezer (RF-VTO-13 y 14):** tanda 2.
- **La tarea del contador (RF-VEN-10):** tanda 2.
- **Los cierres de pedidos programados (RF-COM-17):** tanda 2.
- **Los avisos por email:** tanda 2.

## Cambio

### Datos (migración aditiva `2026111x0001_tasks`)
**`Task`:**

| Campo | Qué guarda |
|---|---|
| `id` | |
| `title` | Texto de hasta 160 caracteres. |
| `kind` | `MANUAL` o `AUTOMATIC`. |
| `origin` | `EXPIRY` (vencimiento), `FREEZE`, `WRITE_OFF`, `ORDER`, `ACCOUNTANT`, `TAKE_AWAY`, `NEWS` u `OTHER`. Es la lista de `05`; hoy solo se usan `EXPIRY` y `OTHER`. |
| `taskDate` | La fecha comercial a la que corresponde. |
| `dedupeKey` | Texto de hasta 80, único y opcional. Ejemplo: `EXPIRY:2026-11-16`. |
| `assignedToId` | Usuario; puede quedar vacío. |
| `status` | `PENDING` o `DONE`. |
| `doneById` y `doneAt` | Un CHECK los exige cuando el estado es `DONE`. |
| `createdById` | Vacío quiere decir que la creó el sistema (`05`). |
| `createdAt` | |

Los tipos son texto con CHECK, como D-91.

**`TaskLot`:** `taskId`, `lotId` y `origin`, **únicos por (`lotId`, `origin`)** (D-15). Un lote se avisa una sola vez por tipo, aunque la revisión corra muchas veces.

**`ScheduledRun`** (`05` `EJECUCION_PROGRAMADA`):

| Campo | Qué guarda |
|---|---|
| `job` | `DAILY_REVIEW`. Más adelante, si se decide (D-69), también `BACKUP`. |
| `runDate` | La fecha comercial que cubre. |
| `startedAt` y `finishedAt` | |
| `result` | `RUNNING`, `OK` o `FAILED`. |
| `detail` | Un JSON con los conteos, sin datos personales. |

Es **única por (`job`, `runDate`)**, para que dos arranques no la corran en paralelo.

### Revisión diaria (`apps/api/src/inventory/daily-review.ts`)
**Una función pura** decide qué lotes avisar:
- **qué lotes entran:** los `ACTIVE`, con saldo mayor que 0 y con fecha. Un lote sin fecha nunca avisa (RN-VTO-01);
- **cuándo avisan:** si el estado por fecha de F2.1 es `NEAR`, con el umbral que vale para cada producto (ver la pregunta 1 sobre `EXPIRED`);
- **la condición:** que el lote no tenga ya un `TaskLot` de `EXPIRY`.

**La ejecución, en una sola transacción:**
1. crea o busca la tarea del día, por `dedupeKey` `EXPIRY:{hoy}`. El título es, por ejemplo, "Revisar 4 lotes por vencer";
2. agrega los `TaskLot` y actualiza la cantidad en el título;
3. registra el `ScheduledRun` como `OK`, con los conteos.

Si no hay lotes nuevos, no se crea la tarea, pero la ejecución igual queda registrada.

**Es idempotente:** si corre dos veces el mismo día, no duplica nada, por la `dedupeKey` y el `TaskLot` único.

**Recuperación (M-02, "no pierde nada"):**
- como la condición es "todavía no se avisó", la primera revisión después de un día caído agarra todo lo pendiente;
- no compara con "ayer";
- esos lotes quedan en la tarea del día en que corre.

**Cuándo corre** (un programador dentro del mismo proceso, `06` §2.2):
- **al arrancar el servidor:** si es más de las 6:00 (hora del local) y no hay una ejecución `OK` de hoy, corre en ese momento;
- **después:** un temporizador hasta las próximas 6:00. Se reprograma después de cada ejecución y no frena el apagado del proceso (`unref`);
- **la hora** se calcula con la zona del local (`America/Argentina/Cordoba`), con una función pura testeable;
- **si falla:** queda `FAILED` con un código de error, sin datos. El inicio de A y S muestra "La revisión diaria de vencimientos no se completó" y un botón "Reintentar" (`POST /tasks/daily-review/run`, solo A y S, idempotente).
- **Dos procesos a la vez,** por ejemplo un reinicio que se solapa: el que no logra registrar el `RUNNING` del día no hace nada.

### API
| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /tasks?status=PENDING\|DONE&from&to` | A S V | La lista compartida, paginada. Las automáticas traen sus lotes: producto, lote, vencimiento y saldo, sin costos (N1, `08`) |
| `POST /tasks` | Ver la pregunta 3 | Una tarea manual: `{ title, taskDate?, assignedToId?, idempotencyKey }` |
| `POST /tasks/:id/done` | A S V | La marca como hecha. Registra quién y cuándo (CA-TAR-01). Es idempotente; una tarea ya hecha da 409 `TASK_ALREADY_DONE` |
| `GET /tasks/daily-review/status` | A S | La última ejecución y su resultado, para el aviso del inicio |
| `POST /tasks/daily-review/run` | A S | Reintenta la revisión de hoy |

**Auditoría:**
- crear una tarea a mano y marcar una tarea como hecha dejan `AuditEvent` con el autor;
- **lo que hace el sistema** queda en `ScheduledRun` (ver la pregunta 2).

### Pantallas (`apps/web`)
- **"Tareas",** para los tres roles:
  - las pendientes primero, con su fecha;
  - las automáticas muestran la lista de lotes: producto, lote y vencimiento, con el estado por fecha;
  - el botón "Marcar como hecha";
  - el filtro "Hechas", que muestra quién y cuándo;
  - el botón "Nueva tarea", según la pregunta 3.
- **Inicio:**
  - "N tareas pendientes", con un acceso directo;
  - para A y S, el aviso si la revisión diaria falló.
- **Celular:** la recorrida de la vendedora es desde el celular. Campos de 16 px y botones de 44 px.

## Tests
- **CA-VTO-06:** hoy entran 4 lotes en "próximo", corre la revisión y queda **una** tarea con los 4 lotes.
- **CA-TAR-01:** la vendedora marca hecha una tarea automática y queda registrado que la hizo ella, y cuándo.
- **Idempotencia:**
  - correr dos veces el mismo día no duplica la tarea ni los lotes;
  - un lote ya avisado no vuelve a aparecer en la tarea del día siguiente.
- **Recuperación:** la revisión no corre un día; a la siguiente, los lotes que entraron en "próximo" ese día aparecen en la tarea de hoy.
- **Qué no avisa:**
  - un lote sin fecha;
  - un lote agotado o dado de baja;
  - un producto "no vence".
- **Hora:**
  - la próxima ejecución con un arranque antes y después de las 6:00 de Córdoba;
  - el cambio de día a medianoche de Córdoba.
- **Dos ejecuciones a la vez** (MySQL de prueba): una sola crea la tarea.
- **Permisos y validaciones:**
  - la vendedora no puede reintentar la revisión ni ver su estado (403);
  - el cuerpo de las tareas se valida estricto;
  - marcar como hecha es idempotente.
- **`verify`:** un bloque nuevo en `verify-procurement.mjs` (recepción, revisión, tarea y hecha), más el control de consistencia.
- **Navegador:** la tarea automática con sus lotes y marcarla hecha como vendedora en el celular.

## Flujo (carril normal)
1. Migración, revisión diaria y tests, API, pantallas.
2. `revisor`.
3. Verificación completa con navegador.
4. Docs:
   - `review.md`;
   - F2.4 en `PLAN_IMPLEMENTACION.md`;
   - en `dudas.md`, lo pendiente para Mati (`06` §4 con las rutas de tareas).
5. PR con lo que necesita la primera instalación: la migración y el control. No hay despliegue por PR.

**Estimación:** de 5 a 8 h mías y 0,5 h de Agus.

## Preguntas para Agus (con lo que recomiendo)
1. **Un lote que ya está vencido y nunca se avisó.** Por ejemplo, si se recibió el mismo día que vence, o si la revisión estuvo caída varios días.
   - **Recomiendo** que entre en la misma tarea, marcado "vencido". M-02 habla solo de "próximo", pero si no, ese lote no aparece en ninguna lista.
2. **El actor "sistema" en la auditoría.** `AuditEvent.actorId` es obligatorio.
   - **Recomiendo** no auditar como "sistema": lo que hace la revisión queda en `ScheduledRun`, con los conteos, y la tarea queda con `createdById` vacío, como dice `05`. Solo las acciones de personas van a `AuditEvent`.
   - Las alternativas son crear un usuario "sistema" que no puede iniciar sesión, o que `actorId` acepte vacío.
3. **Quién crea tareas manuales.**
   - **Recomiendo los tres roles,** porque es una lista compartida (D-005).
   - La alternativa es que solo A y S las creen y que la vendedora solo las marque.
4. **¿Se puede volver a abrir una tarea hecha?**
   - **Recomiendo que no** en la tanda 1, para que el registro de quién la hizo no cambie. Si se marcó por error, se crea otra.
5. **El título de la tarea automática:** "Revisar N lotes por vencer", con la fecha.
   - Al abrirla se ven los productos, nunca costos.
   - ¿Se asigna a alguien por defecto? Recomiendo que no, que quede para quien la tome.
