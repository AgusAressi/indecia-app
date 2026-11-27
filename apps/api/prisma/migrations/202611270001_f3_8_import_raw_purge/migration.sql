-- F3.8 PR B (decisión 5; `05` §6.4, CA-SEG-08): purga de las filas crudas de importación a los 90 días de aplicadas.
-- Aditiva: `raw` pasa a admitir NULL (las filas existentes conservan su valor) y cada batch suma `rawPurgedAt`, nula,
-- para dejar explícito cuándo se vació `raw` de sus filas. No toca datos existentes.
-- Sin índice sobre `appliedAt`: las tablas de batch tienen pocas filas (una por importación), así que buscar los batch
-- vencidos es un recorrido trivial; las tandas de la purga son sobre las filas de un batch, y esas ya usan el índice
-- único (`batchId`, `rowNumber`).

-- AlterTable
ALTER TABLE `PersonImportBatch` ADD COLUMN `rawPurgedAt` DATETIME(6) NULL;

-- AlterTable
ALTER TABLE `PersonImportRow` MODIFY `raw` JSON NULL;

-- AlterTable
ALTER TABLE `ProductImportBatch` ADD COLUMN `rawPurgedAt` DATETIME(6) NULL;

-- AlterTable
ALTER TABLE `ProductImportRow` MODIFY `raw` JSON NULL;
