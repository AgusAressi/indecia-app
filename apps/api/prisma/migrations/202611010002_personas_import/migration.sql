-- AlterTable
ALTER TABLE `Person` ADD COLUMN `address` VARCHAR(500) NULL,
    ADD COLUMN `documentTypeSource` VARCHAR(40) NULL,
    ADD COLUMN `grossIncomeRegistration` VARCHAR(80) NULL,
    ADD COLUMN `locality` VARCHAR(191) NULL,
    ADD COLUMN `notes` TEXT NULL,
    ADD COLUMN `taxStatusSource` VARCHAR(191) NULL,
    ADD COLUMN `tradeName` VARCHAR(191) NULL,
    ADD COLUMN `zone` VARCHAR(191) NULL,
    MODIFY `email` VARCHAR(254) NULL;

-- CreateTable
CREATE TABLE `PersonImportBatch` (
    `id` VARCHAR(80) NOT NULL,
    `checksum` CHAR(64) NOT NULL,
    `sourceSystem` VARCHAR(40) NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `appliedAt` DATETIME(6) NULL,
    `report` JSON NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PersonImportRow` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `batchId` VARCHAR(80) NOT NULL,
    `rowNumber` INTEGER NOT NULL,
    `blockNumber` INTEGER NOT NULL,
    `sourceId` VARCHAR(80) NOT NULL,
    `selectedSourceId` VARCHAR(80) NOT NULL,
    `excluded` BOOLEAN NOT NULL,
    `raw` JSON NOT NULL,

    INDEX `PersonImportRow_batchId_sourceId_idx`(`batchId`, `sourceId`),
    UNIQUE INDEX `PersonImportRow_batchId_rowNumber_key`(`batchId`, `rowNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ExternalPersonReference` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `sourceSystem` VARCHAR(40) NOT NULL,
    `sourceId` VARCHAR(80) NOT NULL,
    `personId` BIGINT UNSIGNED NOT NULL,
    `batchId` VARCHAR(80) NOT NULL,
    `alias` BOOLEAN NOT NULL DEFAULT false,

    INDEX `ExternalPersonReference_personId_idx`(`personId`),
    INDEX `ExternalPersonReference_batchId_idx`(`batchId`),
    UNIQUE INDEX `ExternalPersonReference_sourceSystem_sourceId_key`(`sourceSystem`, `sourceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `PersonImportRow` ADD CONSTRAINT `PersonImportRow_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `PersonImportBatch`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ExternalPersonReference` ADD CONSTRAINT `ExternalPersonReference_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ExternalPersonReference` ADD CONSTRAINT `ExternalPersonReference_batchId_fkey` FOREIGN KEY (`batchId`) REFERENCES `PersonImportBatch`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

