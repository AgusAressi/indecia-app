# Review · Ajustes de tareas (D-118, D-119, D-120) · PR chico antes de F2.6

**Plan acordado (Agus, 16/11):**
- **D-118:** "Reintentar" queda en la auditoría con el nombre de quien lo tocó.
- **D-119:** un producto "no vence" no avisa, aunque el lote tenga fecha pasada.
- **D-120:** las tareas manuales llevan fecha desde hoy hasta un año adelante.

En `dudas.md` se anotan además D-116 y D-117.

## Qué se hizo
- **D-118:** `POST /tasks/daily-review/run` deja `AuditEvent` `task.review.run` con el autor. Guarda solo si corrió y cómo terminó.
- **D-119:** la revisión diaria salta los lotes de productos "no vence" (los que no tienen umbral).
- **D-120:**
  - en la API, `createTask` rechaza las fechas anteriores a hoy o posteriores a un año (`taskDateLimit`; el 29/2 pasa al 28/2);
  - en la web, el campo de fecha tiene `min` y `max`, con la ayuda "Desde hoy hasta un año adelante".

## Desvíos y por qué
- **D-119 se aplica solo a la revisión diaria.** El aviso al vender (F2.3) no cambia: la pregunta era sobre la revisión.

## Comandos
- **typecheck:** OK.
- **Tests:** la API 163 y la web 127, todos pasan.
- **build:** OK.
- **`verify-procurement`:** pasa. Ahora prueba D-118 por HTTP (la vendedora recibe 403; con administración queda la auditoría) y D-120 (una fecha pasada da 400).
- **Los demás `verify` y los tests de MySQL:** pasan; el resultado va en el PR.

## Revisión
**`revisor`: aprobado, sin bloqueantes.**
- **Corregido:**
  - "Reintentar" queda auditado también si la revisión tira un error (`try/finally`, con resultado `ERROR`);
  - un test web para la fecha máxima, con los mismos casos que la API.
- **Queda así:** un reintento de crear una tarea que cruza la medianoche con la fecha del día anterior recibe 400 en lugar de la respuesta guardada. No duplica nada.
- **Pregunta para Agus (D-121):** al vender, ¿un producto "no vence" con un lote de fecha pasada también deja de avisar?
