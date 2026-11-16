-- F2.2 · Reversión de la migración 202611130002_lot_reception. NO SE EJECUTA SOLA: la corre Agus solo si hace falta,
-- con respaldo previo y después de volver al código anterior (que no lee estas columnas).
-- Pierde la fecha de recepción y el lote interno de cada lote. Exportarlos antes si se quieren conservar:
--   SELECT id, receivedOn, internalCode FROM Lot WHERE receivedOn IS NOT NULL OR internalCode IS NOT NULL;
-- Con el código anterior, las recepciones sin remito (reference NULL) y los costos pendientes (unitCost NULL) se
-- siguen leyendo; no hace falta tocarlos. La auditoría no se borra.

ALTER TABLE `Lot` DROP CHECK `lot_origin_known`;
DROP INDEX `Lot_internalCode_key` ON `Lot`;
ALTER TABLE `Lot` DROP COLUMN `receivedOn`, DROP COLUMN `internalCode`;
DELETE FROM `_prisma_migrations` WHERE `migration_name` = '202611130002_lot_reception';
