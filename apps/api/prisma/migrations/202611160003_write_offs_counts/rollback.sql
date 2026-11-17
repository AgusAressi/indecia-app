-- F2.6 · Reversión de 202611160003_write_offs_counts. Solo si NO se registró ninguna baja ni ningún conteo con F2.6
-- (si hay, volver al código anterior alcanza: las columnas y la tabla nuevas quedan sin uso y no molestan).
-- Control previo (los tres tienen que dar 0):
--   SELECT COUNT(*) FROM StockWriteOff;
--   SELECT COUNT(*) FROM Lot WHERE origin = 'COUNT';
--   SELECT COUNT(*) FROM StockAdjustment WHERE lotId IS NOT NULL OR systemQuantity IS NOT NULL OR countedQuantity IS NOT NULL;
ALTER TABLE `Lot` DROP CHECK `lot_origin_known`, ADD CONSTRAINT `lot_origin_known` CHECK (`origin` IN ('RECEIPT', 'OPENING'));
ALTER TABLE `StockMovement` DROP CHECK `stock_origin_exactly_one`;
ALTER TABLE `StockMovement` DROP FOREIGN KEY `StockMovement_writeOffId_fkey`;
ALTER TABLE `StockMovement` DROP INDEX `StockMovement_writeOffId_idx`, DROP COLUMN `writeOffId`;
ALTER TABLE `StockMovement` ADD CONSTRAINT `stock_origin_exactly_one` CHECK ((`saleLineId` IS NOT NULL) + (`receiptLineId` IS NOT NULL) + (`openingId` IS NOT NULL) + (`adjustmentId` IS NOT NULL) = 1);
DROP TABLE `StockWriteOff`;
ALTER TABLE `StockAdjustment` DROP FOREIGN KEY `StockAdjustment_lotId_fkey`;
ALTER TABLE `StockAdjustment` DROP INDEX `StockAdjustment_lotId_idx`, DROP COLUMN `lotId`, DROP COLUMN `systemQuantity`, DROP COLUMN `countedQuantity`;
DELETE FROM `_prisma_migrations` WHERE `migration_name` = '202611160003_write_offs_counts';
