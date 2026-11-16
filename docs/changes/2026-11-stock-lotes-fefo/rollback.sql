-- F2.3 · Reversión de la migración 202611160001_stock_lots. NO SE EJECUTA SOLA: la corre Agus solo si hace falta, con
-- respaldo previo y después de volver al código anterior.
-- Ojo: con el código anterior las ventas vuelven a descontar sin lote. Los movimientos por lote que ya se hicieron con
-- F2.3 quedan (nada confirmado se borra); solo se pierden el estado del lote y las advertencias. Exportarlos antes:
--   SELECT id, actionState FROM Lot WHERE actionState <> 'ACTIVE';
--   SELECT id, warning, sourceLotId FROM StockMovement WHERE warning IS NOT NULL OR sourceLotId IS NOT NULL;

ALTER TABLE `StockMovement` DROP CHECK `stock_movement_warning_known`;
ALTER TABLE `Lot` DROP CHECK `lot_action_state_known`;
ALTER TABLE `StockMovement` DROP FOREIGN KEY `StockMovement_sourceLotId_fkey`;
DROP INDEX `StockMovement_sourceLotId_idx` ON `StockMovement`;
DROP INDEX `Lot_skuId_actionState_idx` ON `Lot`;
ALTER TABLE `StockMovement` DROP COLUMN `warning`, DROP COLUMN `sourceLotId`;
ALTER TABLE `Lot` DROP COLUMN `actionState`;
DELETE FROM `_prisma_migrations` WHERE `migration_name` = '202611160001_stock_lots';
