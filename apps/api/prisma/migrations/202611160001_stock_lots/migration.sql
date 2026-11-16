-- F2.3 (RF-VTO-08, RF-VTO-09, RN-VTO-01/03, RF-VEN-05; D-102 a D-105 de dudas): estado del lote y advertencias del FEFO.
-- Aditiva: columnas nuevas (con valor por defecto o NULL), índices, una FK y CHECKs. No mueve stock.

-- AlterTable
ALTER TABLE `Lot` ADD COLUMN `actionState` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE';

-- AlterTable
ALTER TABLE `StockMovement` ADD COLUMN `warning` VARCHAR(30) NULL,
    ADD COLUMN `sourceLotId` BIGINT UNSIGNED NULL;

-- CreateIndex
CREATE INDEX `Lot_skuId_actionState_idx` ON `Lot`(`skuId`, `actionState`);

-- CreateIndex
CREATE INDEX `StockMovement_sourceLotId_idx` ON `StockMovement`(`sourceLotId`);

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_sourceLotId_fkey` FOREIGN KEY (`sourceLotId`) REFERENCES `Lot`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE `Lot` ADD CONSTRAINT `lot_action_state_known` CHECK (`actionState` IN ('ACTIVE', 'EXHAUSTED', 'WRITTEN_OFF'));
ALTER TABLE `StockMovement` ADD CONSTRAINT `stock_movement_warning_known` CHECK (`warning` IS NULL OR `warning` IN ('NEAR', 'EXPIRED', 'NO_STOCK', 'RETURNED_TO_WRITTEN_OFF'));

-- Lotes existentes sin saldo (por ejemplo, de una recepción anulada): agotados, para cumplir la consistencia (D-104).
UPDATE `Lot` l
  LEFT JOIN (SELECT `lotId`, SUM(`quantity`) AS `balance` FROM `StockMovement` WHERE `lotId` IS NOT NULL GROUP BY `lotId`) m ON m.`lotId` = l.`id`
  SET l.`actionState` = 'EXHAUSTED'
  WHERE COALESCE(m.`balance`, 0) <= 0;
