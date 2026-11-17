-- F2.6 (RF-VTO-10, RF-VTO-15; `05` BAJA_MERMA y AJUSTE_STOCK; D-16, D-17, D-122): baja por merma y ajuste por conteo.
-- Aditiva: una tabla nueva, columnas que aceptan NULL, índices y FKs. No mueve stock.
-- Además vuelve a crear dos CHECK (`stock_origin_exactly_one` y `lot_origin_known`) solo para AMPLIAR lo permitido
-- (el origen `writeOffId` y el origen de lote `COUNT`). Todas las filas que ya cumplían, siguen cumpliendo. Cada DROP y
-- su ADD van en un solo ALTER: si falla, la tabla no queda sin la restricción (el DDL de MySQL no es transaccional).
-- AlterTable
ALTER TABLE `StockAdjustment` ADD COLUMN `countedQuantity` DECIMAL(18, 3) NULL,
    ADD COLUMN `lotId` BIGINT UNSIGNED NULL,
    ADD COLUMN `systemQuantity` DECIMAL(18, 3) NULL;

-- AlterTable
ALTER TABLE `StockMovement` ADD COLUMN `writeOffId` BIGINT UNSIGNED NULL;

-- CreateTable
CREATE TABLE `StockWriteOff` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `quantity` DECIMAL(18, 3) NOT NULL,
    `reason` VARCHAR(20) NOT NULL,
    `unitCost` DECIMAL(18, 6) NULL,
    `totalCost` DECIMAL(18, 2) NULL,
    `businessDate` DATE NOT NULL,
    `note` VARCHAR(255) NULL,
    `skuId` BIGINT UNSIGNED NOT NULL,
    `lotId` BIGINT UNSIGNED NOT NULL,
    `authorId` BIGINT UNSIGNED NOT NULL,
    `cancelledAt` DATETIME(6) NULL,
    `cancelReason` VARCHAR(255) NULL,
    `cancelledById` BIGINT UNSIGNED NULL,

    INDEX `StockWriteOff_skuId_idx`(`skuId`),
    INDEX `StockWriteOff_lotId_idx`(`lotId`),
    INDEX `StockWriteOff_authorId_idx`(`authorId`),
    INDEX `StockWriteOff_cancelledById_idx`(`cancelledById`),
    INDEX `StockWriteOff_businessDate_idx`(`businessDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `StockAdjustment_lotId_idx` ON `StockAdjustment`(`lotId`);

-- CreateIndex
CREATE INDEX `StockMovement_writeOffId_idx` ON `StockMovement`(`writeOffId`);

-- AddForeignKey
ALTER TABLE `StockAdjustment` ADD CONSTRAINT `StockAdjustment_lotId_fkey` FOREIGN KEY (`lotId`) REFERENCES `Lot`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockWriteOff` ADD CONSTRAINT `StockWriteOff_skuId_fkey` FOREIGN KEY (`skuId`) REFERENCES `Sku`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockWriteOff` ADD CONSTRAINT `StockWriteOff_lotId_fkey` FOREIGN KEY (`lotId`) REFERENCES `Lot`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockWriteOff` ADD CONSTRAINT `StockWriteOff_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockWriteOff` ADD CONSTRAINT `StockWriteOff_cancelledById_fkey` FOREIGN KEY (`cancelledById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_writeOffId_fkey` FOREIGN KEY (`writeOffId`) REFERENCES `StockWriteOff`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Reglas de la baja (texto con CHECK, D-91).
ALTER TABLE `StockWriteOff` ADD CONSTRAINT `write_off_reason_known` CHECK (`reason` IN ('EXPIRED', 'BROKEN')),
    ADD CONSTRAINT `write_off_quantity_positive` CHECK (`quantity` > 0),
    ADD CONSTRAINT `write_off_cost_complete` CHECK ((`unitCost` IS NULL) = (`totalCost` IS NULL)),
    ADD CONSTRAINT `write_off_cancel_complete` CHECK ((`cancelledAt` IS NULL) = (`cancelledById` IS NULL) AND (`cancelledAt` IS NULL) = (`cancelReason` IS NULL));

-- Cada movimiento tiene exactamente un origen: se suma la baja por merma.
ALTER TABLE `StockMovement` DROP CHECK `stock_origin_exactly_one`, ADD CONSTRAINT `stock_origin_exactly_one` CHECK ((`saleLineId` IS NOT NULL) + (`receiptLineId` IS NOT NULL) + (`openingId` IS NOT NULL) + (`adjustmentId` IS NOT NULL) + (`writeOffId` IS NOT NULL) = 1);

-- Origen del lote: se suma COUNT (el sobrante de un conteo, D-17).
ALTER TABLE `Lot` DROP CHECK `lot_origin_known`, ADD CONSTRAINT `lot_origin_known` CHECK (`origin` IN ('RECEIPT', 'OPENING', 'COUNT'));
