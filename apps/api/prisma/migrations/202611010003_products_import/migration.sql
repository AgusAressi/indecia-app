-- AlterTable
ALTER TABLE `Product` ADD COLUMN `brandName` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `Sku` ADD COLUMN `sourceCost` DECIMAL(18, 6) NULL,
    ADD COLUMN `sourceStock` DECIMAL(30, 12) NULL,
    MODIFY `unit` ENUM('PENDING', 'UNIT', 'KG') NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE `SaleLine` MODIFY `unitSnapshot` ENUM('PENDING', 'UNIT', 'KG') NOT NULL;

-- CreateTable
CREATE TABLE `ProductImportBatch` (
    `id` VARCHAR(80) NOT NULL,
    `checksum` CHAR(64) NOT NULL,
    `sourceSystem` VARCHAR(40) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `appliedAt` DATETIME(6) NULL,
    `report` JSON NULL,

    UNIQUE INDEX `ProductImportBatch_checksum_key`(`checksum`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProductImportRow` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `batchId` VARCHAR(80) NOT NULL,
    `rowNumber` INTEGER NOT NULL,
    `blockNumber` INTEGER NOT NULL,
    `sourceId` VARCHAR(80) NOT NULL,
    `barcodeCleared` BOOLEAN NOT NULL,
    `raw` JSON NOT NULL,

    INDEX `ProductImportRow_batchId_sourceId_idx`(`batchId`, `sourceId`),
    UNIQUE INDEX `ProductImportRow_batchId_rowNumber_key`(`batchId`, `rowNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ExternalProductReference` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `sourceSystem` VARCHAR(40) NOT NULL,
    `sourceId` VARCHAR(80) NOT NULL,
    `skuId` BIGINT UNSIGNED NOT NULL,
    `batchId` VARCHAR(80) NOT NULL,

    INDEX `ExternalProductReference_skuId_idx`(`skuId`),
    INDEX `ExternalProductReference_batchId_idx`(`batchId`),
    UNIQUE INDEX `ExternalProductReference_sourceSystem_sourceId_key`(`sourceSystem`, `sourceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ProductImportRow` ADD CONSTRAINT `ProductImportRow_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `ProductImportBatch`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ExternalProductReference` ADD CONSTRAINT `ExternalProductReference_skuId_fkey` FOREIGN KEY (`skuId`) REFERENCES `Sku`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ExternalProductReference` ADD CONSTRAINT `ExternalProductReference_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `ProductImportBatch`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Pending classification belongs to catalogue only, never a confirmed sale line.
ALTER TABLE `SaleLine` ADD CONSTRAINT `sale_line_unit_classified` CHECK (`unitSnapshot` IN ('UNIT', 'KG'));
