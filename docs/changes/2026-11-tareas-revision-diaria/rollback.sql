-- F2.4 · Reversión de la migración 202611160002_tasks. NO SE EJECUTA SOLA: la corre Agus solo si hace falta, con
-- respaldo previo y después de volver al código anterior (que no lee estas tablas).
-- Se pierden las tareas, sus lotes y el registro de ejecuciones. Exportarlos antes si se quieren conservar:
--   SELECT * FROM Task; SELECT * FROM TaskLot; SELECT * FROM ScheduledRun;
-- La auditoría de las tareas (task.created, task.done) queda: nada confirmado se borra.

DROP TABLE `TaskLot`;
DROP TABLE `Task`;
DROP TABLE `ScheduledRun`;
DELETE FROM `_prisma_migrations` WHERE `migration_name` = '202611160002_tasks';
