-- CreateTable
CREATE TABLE `Role` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `code` VARCHAR(40) NOT NULL,

    UNIQUE INDEX `Role_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `User` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `login` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(255) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `roleId` BIGINT UNSIGNED NOT NULL,
    `personId` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `User_login_key`(`login`),
    UNIQUE INDEX `User_personId_key`(`personId`),
    INDEX `User_roleId_idx`(`roleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Person` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `name` VARCHAR(191) NOT NULL,
    `document` VARCHAR(40) NULL,
    `email` VARCHAR(191) NULL,
    `phone` VARCHAR(80) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PriceList` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `name` VARCHAR(191) NOT NULL,
    `discountPercent` DECIMAL(9, 6) NOT NULL,
    `surchargePercent` DECIMAL(9, 6) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Customer` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `creditEnabled` BOOLEAN NOT NULL DEFAULT false,
    `personId` BIGINT UNSIGNED NOT NULL,
    `priceListId` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `Customer_personId_key`(`personId`),
    INDEX `Customer_priceListId_idx`(`priceListId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Supplier` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `active` BOOLEAN NOT NULL DEFAULT true,
    `personId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `Supplier_personId_key`(`personId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Category` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `name` VARCHAR(191) NOT NULL,
    `parentId` BIGINT UNSIGNED NULL,

    INDEX `Category_parentId_idx`(`parentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Product` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `name` VARCHAR(191) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `categoryId` BIGINT UNSIGNED NULL,

    INDEX `Product_categoryId_idx`(`categoryId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Sku` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `code` VARCHAR(100) NOT NULL,
    `unit` ENUM('UNIT', 'KG') NOT NULL,
    `attributes` JSON NULL,
    `tracksStock` BOOLEAN NOT NULL DEFAULT true,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `productId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `Sku_code_key`(`code`),
    INDEX `Sku_productId_idx`(`productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Barcode` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `code` VARCHAR(100) NOT NULL,
    `skuId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `Barcode_code_key`(`code`),
    INDEX `Barcode_skuId_idx`(`skuId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BasePrice` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `amount` DECIMAL(18, 6) NOT NULL,
    `validFrom` DATETIME(6) NOT NULL,
    `validUntil` DATETIME(6) NULL,
    `skuId` BIGINT UNSIGNED NOT NULL,

    INDEX `BasePrice_skuId_idx`(`skuId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Warehouse` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `name` VARCHAR(100) NOT NULL,

    UNIQUE INDEX `Warehouse_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Lot` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `supplierCode` VARCHAR(191) NULL,
    `expiresOn` DATE NULL,
    `origin` VARCHAR(40) NOT NULL,
    `skuId` BIGINT UNSIGNED NOT NULL,

    INDEX `Lot_skuId_idx`(`skuId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Account` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `kind` ENUM('PETTY_CASH', 'MAIN_CASH', 'BANK', 'PROCESSOR_PENDING') NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'ARS',
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `Account_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Shift` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `openedAt` DATETIME(6) NOT NULL,
    `closedAt` DATETIME(6) NULL,
    `status` ENUM('OPEN', 'CONFIRMED') NOT NULL DEFAULT 'OPEN',
    `openingCash` DECIMAL(18, 2) NOT NULL,
    `expectedCash` DECIMAL(18, 2) NULL,
    `countedCash` DECIMAL(18, 2) NULL,
    `retainedCash` DECIMAL(18, 2) NULL,
    `userId` BIGINT UNSIGNED NOT NULL,
    `accountId` BIGINT UNSIGNED NOT NULL,

    INDEX `Shift_userId_idx`(`userId`),
    INDEX `Shift_accountId_idx`(`accountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Sale` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `number` VARCHAR(60) NOT NULL,
    `businessDate` DATE NOT NULL,
    `status` ENUM('DRAFT', 'CONFIRMED') NOT NULL DEFAULT 'DRAFT',
    `currency` CHAR(3) NOT NULL DEFAULT 'ARS',
    `subtotal` DECIMAL(30, 15) NOT NULL,
    `roundingAdjustment` DECIMAL(30, 15) NOT NULL,
    `total` DECIMAL(18, 2) NOT NULL,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `requestHash` CHAR(64) NOT NULL,
    `customerId` BIGINT UNSIGNED NULL,
    `sellerId` BIGINT UNSIGNED NOT NULL,
    `shiftId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `Sale_number_key`(`number`),
    UNIQUE INDEX `Sale_idempotencyKey_key`(`idempotencyKey`),
    INDEX `Sale_customerId_idx`(`customerId`),
    INDEX `Sale_sellerId_idx`(`sellerId`),
    INDEX `Sale_shiftId_idx`(`shiftId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SaleLine` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `position` INTEGER NOT NULL,
    `nameSnapshot` VARCHAR(191) NOT NULL,
    `unitSnapshot` ENUM('UNIT', 'KG') NOT NULL,
    `quantity` DECIMAL(18, 3) NOT NULL,
    `unitPrice` DECIMAL(18, 6) NOT NULL,
    `netAmount` DECIMAL(30, 15) NOT NULL,
    `saleId` BIGINT UNSIGNED NOT NULL,
    `skuId` BIGINT UNSIGNED NOT NULL,

    INDEX `SaleLine_saleId_idx`(`saleId`),
    INDEX `SaleLine_skuId_idx`(`skuId`),
    UNIQUE INDEX `SaleLine_saleId_position_key`(`saleId`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PriceAdjustment` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `kind` ENUM('DISCOUNT', 'SURCHARGE') NOT NULL,
    `ruleSnapshot` JSON NULL,
    `percent` DECIMAL(9, 6) NULL,
    `baseAmount` DECIMAL(30, 15) NOT NULL,
    `amount` DECIMAL(30, 15) NOT NULL,
    `reason` VARCHAR(255) NULL,
    `lineId` BIGINT UNSIGNED NOT NULL,
    `authorId` BIGINT UNSIGNED NOT NULL,

    INDEX `PriceAdjustment_lineId_idx`(`lineId`),
    INDEX `PriceAdjustment_authorId_idx`(`authorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Receipt` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `receivedAt` DATETIME(6) NOT NULL,
    `reference` VARCHAR(191) NULL,
    `confirmed` BOOLEAN NOT NULL DEFAULT false,
    `supplierId` BIGINT UNSIGNED NOT NULL,
    `authorId` BIGINT UNSIGNED NOT NULL,

    INDEX `Receipt_supplierId_idx`(`supplierId`),
    INDEX `Receipt_authorId_idx`(`authorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ReceiptLine` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `position` INTEGER NOT NULL,
    `quantity` DECIMAL(18, 3) NOT NULL,
    `receiptId` BIGINT UNSIGNED NOT NULL,
    `skuId` BIGINT UNSIGNED NOT NULL,
    `lotId` BIGINT UNSIGNED NULL,

    INDEX `ReceiptLine_receiptId_idx`(`receiptId`),
    INDEX `ReceiptLine_skuId_idx`(`skuId`),
    INDEX `ReceiptLine_lotId_idx`(`lotId`),
    UNIQUE INDEX `ReceiptLine_receiptId_position_key`(`receiptId`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StockOpening` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `cutoff` DATETIME(6) NOT NULL,
    `sourceKey` VARCHAR(191) NOT NULL,
    `quantity` DECIMAL(18, 3) NOT NULL,
    `skuId` BIGINT UNSIGNED NOT NULL,
    `warehouseId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `StockOpening_sourceKey_key`(`sourceKey`),
    INDEX `StockOpening_skuId_idx`(`skuId`),
    INDEX `StockOpening_warehouseId_idx`(`warehouseId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StockAdjustment` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `quantity` DECIMAL(18, 3) NOT NULL,
    `reason` VARCHAR(255) NOT NULL,
    `skuId` BIGINT UNSIGNED NOT NULL,
    `authorId` BIGINT UNSIGNED NOT NULL,

    INDEX `StockAdjustment_skuId_idx`(`skuId`),
    INDEX `StockAdjustment_authorId_idx`(`authorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StockMovement` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `quantity` DECIMAL(18, 3) NOT NULL,
    `postedAt` DATETIME(6) NOT NULL,
    `originKey` VARCHAR(191) NOT NULL,
    `skuId` BIGINT UNSIGNED NOT NULL,
    `warehouseId` BIGINT UNSIGNED NOT NULL,
    `lotId` BIGINT UNSIGNED NULL,
    `saleLineId` BIGINT UNSIGNED NULL,
    `receiptLineId` BIGINT UNSIGNED NULL,
    `openingId` BIGINT UNSIGNED NULL,
    `adjustmentId` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `StockMovement_originKey_key`(`originKey`),
    INDEX `StockMovement_skuId_idx`(`skuId`),
    INDEX `StockMovement_warehouseId_idx`(`warehouseId`),
    INDEX `StockMovement_lotId_idx`(`lotId`),
    INDEX `StockMovement_saleLineId_idx`(`saleLineId`),
    INDEX `StockMovement_receiptLineId_idx`(`receiptLineId`),
    INDEX `StockMovement_openingId_idx`(`openingId`),
    INDEX `StockMovement_adjustmentId_idx`(`adjustmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerOpening` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `cutoff` DATETIME(6) NOT NULL,
    `sourceKey` VARCHAR(191) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `customerId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `CustomerOpening_sourceKey_key`(`sourceKey`),
    INDEX `CustomerOpening_customerId_idx`(`customerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Collectible` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `amount` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'ARS',
    `customerId` BIGINT UNSIGNED NULL,
    `saleId` BIGINT UNSIGNED NULL,
    `openingId` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `Collectible_saleId_key`(`saleId`),
    UNIQUE INDEX `Collectible_openingId_key`(`openingId`),
    INDEX `Collectible_customerId_idx`(`customerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PaymentReceipt` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `receivedAt` DATETIME(6) NOT NULL,
    `total` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'ARS',
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `requestHash` CHAR(64) NOT NULL,
    `customerId` BIGINT UNSIGNED NULL,
    `authorId` BIGINT UNSIGNED NOT NULL,
    `shiftId` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `PaymentReceipt_idempotencyKey_key`(`idempotencyKey`),
    INDEX `PaymentReceipt_customerId_idx`(`customerId`),
    INDEX `PaymentReceipt_authorId_idx`(`authorId`),
    INDEX `PaymentReceipt_shiftId_idx`(`shiftId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PaymentComponent` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `method` ENUM('CASH', 'TRANSFER', 'DEBIT', 'CREDIT', 'QR') NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `externalReference` VARCHAR(191) NULL,
    `installments` INTEGER NULL,
    `receiptId` BIGINT UNSIGNED NOT NULL,
    `accountId` BIGINT UNSIGNED NOT NULL,

    INDEX `PaymentComponent_receiptId_idx`(`receiptId`),
    INDEX `PaymentComponent_accountId_idx`(`accountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PaymentAllocation` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `amount` DECIMAL(18, 2) NOT NULL,
    `receiptId` BIGINT UNSIGNED NOT NULL,
    `collectibleId` BIGINT UNSIGNED NOT NULL,

    INDEX `PaymentAllocation_receiptId_idx`(`receiptId`),
    INDEX `PaymentAllocation_collectibleId_idx`(`collectibleId`),
    UNIQUE INDEX `PaymentAllocation_receiptId_collectibleId_key`(`receiptId`, `collectibleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProcessorOpening` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `cutoff` DATETIME(6) NOT NULL,
    `sourceKey` VARCHAR(191) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `accountId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `ProcessorOpening_sourceKey_key`(`sourceKey`),
    INDEX `ProcessorOpening_accountId_idx`(`accountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProcessorItem` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `gross` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'ARS',
    `componentId` BIGINT UNSIGNED NULL,
    `openingId` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `ProcessorItem_componentId_key`(`componentId`),
    UNIQUE INDEX `ProcessorItem_openingId_key`(`openingId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Settlement` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `externalKey` VARCHAR(191) NOT NULL,
    `presentedOn` DATE NOT NULL,
    `expectedOn` DATE NULL,
    `creditedOn` DATE NULL,
    `gross` DECIMAL(18, 2) NOT NULL,
    `net` DECIMAL(18, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'ARS',
    `accountId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `Settlement_externalKey_key`(`externalKey`),
    INDEX `Settlement_accountId_idx`(`accountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SettlementAllocation` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `gross` DECIMAL(18, 2) NOT NULL,
    `settlementId` BIGINT UNSIGNED NOT NULL,
    `itemId` BIGINT UNSIGNED NOT NULL,

    INDEX `SettlementAllocation_settlementId_idx`(`settlementId`),
    INDEX `SettlementAllocation_itemId_idx`(`itemId`),
    UNIQUE INDEX `SettlementAllocation_settlementId_itemId_key`(`settlementId`, `itemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SettlementDeduction` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `concept` VARCHAR(100) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `rate` DECIMAL(9, 6) NULL,
    `settlementId` BIGINT UNSIGNED NOT NULL,

    INDEX `SettlementDeduction_settlementId_idx`(`settlementId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AccountOpening` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `cutoff` DATETIME(6) NOT NULL,
    `sourceKey` VARCHAR(191) NOT NULL,
    `amount` DECIMAL(18, 2) NOT NULL,
    `accountId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `AccountOpening_sourceKey_key`(`sourceKey`),
    INDEX `AccountOpening_accountId_idx`(`accountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Transfer` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `amount` DECIMAL(18, 2) NOT NULL,
    `transferredAt` DATETIME(6) NOT NULL,
    `idempotencyKey` VARCHAR(191) NOT NULL,
    `fromId` BIGINT UNSIGNED NOT NULL,
    `toId` BIGINT UNSIGNED NOT NULL,
    `authorId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `Transfer_idempotencyKey_key`(`idempotencyKey`),
    INDEX `Transfer_fromId_idx`(`fromId`),
    INDEX `Transfer_toId_idx`(`toId`),
    INDEX `Transfer_authorId_idx`(`authorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CashAdjustment` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `amount` DECIMAL(18, 2) NOT NULL,
    `reason` VARCHAR(255) NOT NULL,
    `accountId` BIGINT UNSIGNED NOT NULL,
    `authorId` BIGINT UNSIGNED NOT NULL,
    `shiftId` BIGINT UNSIGNED NOT NULL,

    INDEX `CashAdjustment_accountId_idx`(`accountId`),
    INDEX `CashAdjustment_authorId_idx`(`authorId`),
    INDEX `CashAdjustment_shiftId_idx`(`shiftId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AccountMovement` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `amount` DECIMAL(18, 2) NOT NULL,
    `postedAt` DATETIME(6) NOT NULL,
    `originKey` VARCHAR(191) NOT NULL,
    `accountId` BIGINT UNSIGNED NOT NULL,
    `shiftId` BIGINT UNSIGNED NULL,
    `componentId` BIGINT UNSIGNED NULL,
    `settlementId` BIGINT UNSIGNED NULL,
    `openingId` BIGINT UNSIGNED NULL,
    `transferId` BIGINT UNSIGNED NULL,
    `adjustmentId` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `AccountMovement_originKey_key`(`originKey`),
    INDEX `AccountMovement_accountId_idx`(`accountId`),
    INDEX `AccountMovement_shiftId_idx`(`shiftId`),
    INDEX `AccountMovement_componentId_idx`(`componentId`),
    INDEX `AccountMovement_settlementId_idx`(`settlementId`),
    INDEX `AccountMovement_openingId_idx`(`openingId`),
    INDEX `AccountMovement_transferId_idx`(`transferId`),
    INDEX `AccountMovement_adjustmentId_idx`(`adjustmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditEvent` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `action` VARCHAR(100) NOT NULL,
    `entity` VARCHAR(100) NOT NULL,
    `entityId` VARCHAR(100) NOT NULL,
    `reason` VARCHAR(255) NULL,
    `changes` JSON NULL,
    `actorId` BIGINT UNSIGNED NOT NULL,

    INDEX `AuditEvent_actorId_idx`(`actorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `Role`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Customer` ADD CONSTRAINT `Customer_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Customer` ADD CONSTRAINT `Customer_priceListId_fkey` FOREIGN KEY (`priceListId`) REFERENCES `PriceList`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Supplier` ADD CONSTRAINT `Supplier_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `Person`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Category` ADD CONSTRAINT `Category_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `Category`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Product` ADD CONSTRAINT `Product_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Sku` ADD CONSTRAINT `Sku_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `Product`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Barcode` ADD CONSTRAINT `Barcode_skuId_fkey` FOREIGN KEY (`skuId`) REFERENCES `Sku`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `BasePrice` ADD CONSTRAINT `BasePrice_skuId_fkey` FOREIGN KEY (`skuId`) REFERENCES `Sku`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Lot` ADD CONSTRAINT `Lot_skuId_fkey` FOREIGN KEY (`skuId`) REFERENCES `Sku`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Shift` ADD CONSTRAINT `Shift_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Shift` ADD CONSTRAINT `Shift_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_sellerId_fkey` FOREIGN KEY (`sellerId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `Shift`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `SaleLine` ADD CONSTRAINT `SaleLine_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `Sale`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `SaleLine` ADD CONSTRAINT `SaleLine_skuId_fkey` FOREIGN KEY (`skuId`) REFERENCES `Sku`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PriceAdjustment` ADD CONSTRAINT `PriceAdjustment_lineId_fkey` FOREIGN KEY (`lineId`) REFERENCES `SaleLine`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PriceAdjustment` ADD CONSTRAINT `PriceAdjustment_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Receipt` ADD CONSTRAINT `Receipt_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `Supplier`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Receipt` ADD CONSTRAINT `Receipt_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ReceiptLine` ADD CONSTRAINT `ReceiptLine_receiptId_fkey` FOREIGN KEY (`receiptId`) REFERENCES `Receipt`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ReceiptLine` ADD CONSTRAINT `ReceiptLine_skuId_fkey` FOREIGN KEY (`skuId`) REFERENCES `Sku`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ReceiptLine` ADD CONSTRAINT `ReceiptLine_lotId_fkey` FOREIGN KEY (`lotId`) REFERENCES `Lot`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockOpening` ADD CONSTRAINT `StockOpening_skuId_fkey` FOREIGN KEY (`skuId`) REFERENCES `Sku`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockOpening` ADD CONSTRAINT `StockOpening_warehouseId_fkey` FOREIGN KEY (`warehouseId`) REFERENCES `Warehouse`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockAdjustment` ADD CONSTRAINT `StockAdjustment_skuId_fkey` FOREIGN KEY (`skuId`) REFERENCES `Sku`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockAdjustment` ADD CONSTRAINT `StockAdjustment_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_skuId_fkey` FOREIGN KEY (`skuId`) REFERENCES `Sku`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_warehouseId_fkey` FOREIGN KEY (`warehouseId`) REFERENCES `Warehouse`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_lotId_fkey` FOREIGN KEY (`lotId`) REFERENCES `Lot`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_saleLineId_fkey` FOREIGN KEY (`saleLineId`) REFERENCES `SaleLine`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_receiptLineId_fkey` FOREIGN KEY (`receiptLineId`) REFERENCES `ReceiptLine`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_openingId_fkey` FOREIGN KEY (`openingId`) REFERENCES `StockOpening`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `StockMovement` ADD CONSTRAINT `StockMovement_adjustmentId_fkey` FOREIGN KEY (`adjustmentId`) REFERENCES `StockAdjustment`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CustomerOpening` ADD CONSTRAINT `CustomerOpening_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Collectible` ADD CONSTRAINT `Collectible_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Collectible` ADD CONSTRAINT `Collectible_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `Sale`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Collectible` ADD CONSTRAINT `Collectible_openingId_fkey` FOREIGN KEY (`openingId`) REFERENCES `CustomerOpening`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PaymentReceipt` ADD CONSTRAINT `PaymentReceipt_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PaymentReceipt` ADD CONSTRAINT `PaymentReceipt_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PaymentReceipt` ADD CONSTRAINT `PaymentReceipt_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `Shift`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PaymentComponent` ADD CONSTRAINT `PaymentComponent_receiptId_fkey` FOREIGN KEY (`receiptId`) REFERENCES `PaymentReceipt`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PaymentComponent` ADD CONSTRAINT `PaymentComponent_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PaymentAllocation` ADD CONSTRAINT `PaymentAllocation_receiptId_fkey` FOREIGN KEY (`receiptId`) REFERENCES `PaymentReceipt`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PaymentAllocation` ADD CONSTRAINT `PaymentAllocation_collectibleId_fkey` FOREIGN KEY (`collectibleId`) REFERENCES `Collectible`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ProcessorOpening` ADD CONSTRAINT `ProcessorOpening_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ProcessorItem` ADD CONSTRAINT `ProcessorItem_componentId_fkey` FOREIGN KEY (`componentId`) REFERENCES `PaymentComponent`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ProcessorItem` ADD CONSTRAINT `ProcessorItem_openingId_fkey` FOREIGN KEY (`openingId`) REFERENCES `ProcessorOpening`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Settlement` ADD CONSTRAINT `Settlement_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `SettlementAllocation` ADD CONSTRAINT `SettlementAllocation_settlementId_fkey` FOREIGN KEY (`settlementId`) REFERENCES `Settlement`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `SettlementAllocation` ADD CONSTRAINT `SettlementAllocation_itemId_fkey` FOREIGN KEY (`itemId`) REFERENCES `ProcessorItem`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `SettlementDeduction` ADD CONSTRAINT `SettlementDeduction_settlementId_fkey` FOREIGN KEY (`settlementId`) REFERENCES `Settlement`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountOpening` ADD CONSTRAINT `AccountOpening_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Transfer` ADD CONSTRAINT `Transfer_fromId_fkey` FOREIGN KEY (`fromId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Transfer` ADD CONSTRAINT `Transfer_toId_fkey` FOREIGN KEY (`toId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Transfer` ADD CONSTRAINT `Transfer_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CashAdjustment` ADD CONSTRAINT `CashAdjustment_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CashAdjustment` ADD CONSTRAINT `CashAdjustment_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `CashAdjustment` ADD CONSTRAINT `CashAdjustment_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `Shift`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountMovement` ADD CONSTRAINT `AccountMovement_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountMovement` ADD CONSTRAINT `AccountMovement_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `Shift`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountMovement` ADD CONSTRAINT `AccountMovement_componentId_fkey` FOREIGN KEY (`componentId`) REFERENCES `PaymentComponent`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountMovement` ADD CONSTRAINT `AccountMovement_settlementId_fkey` FOREIGN KEY (`settlementId`) REFERENCES `Settlement`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountMovement` ADD CONSTRAINT `AccountMovement_openingId_fkey` FOREIGN KEY (`openingId`) REFERENCES `AccountOpening`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountMovement` ADD CONSTRAINT `AccountMovement_transferId_fkey` FOREIGN KEY (`transferId`) REFERENCES `Transfer`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountMovement` ADD CONSTRAINT `AccountMovement_adjustmentId_fkey` FOREIGN KEY (`adjustmentId`) REFERENCES `CashAdjustment`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AuditEvent` ADD CONSTRAINT `AuditEvent_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


-- These local row constraints complement, rather than replace, transactional services.
ALTER TABLE `PriceList` ADD CONSTRAINT `price_list_percent_range` CHECK (`discountPercent` BETWEEN 0 AND 100 AND `surchargePercent` >= 0);
ALTER TABLE `BasePrice` ADD CONSTRAINT `base_price_nonnegative` CHECK (`amount` >= 0), ADD CONSTRAINT `base_price_interval` CHECK (`validUntil` IS NULL OR `validUntil` > `validFrom`);
ALTER TABLE `Sale` ADD CONSTRAINT `sale_totals_nonnegative` CHECK (`total` >= 0 AND `subtotal` >= 0), ADD CONSTRAINT `sale_total_integer` CHECK (`total` = FLOOR(`total`));
ALTER TABLE `SaleLine` ADD CONSTRAINT `sale_line_positive_quantity` CHECK (`quantity` > 0 AND (`unitSnapshot` <> 'UNIT' OR `quantity` = FLOOR(`quantity`))), ADD CONSTRAINT `sale_line_nonnegative_price` CHECK (`unitPrice` >= 0 AND `netAmount` >= 0);
ALTER TABLE `ReceiptLine` ADD CONSTRAINT `receipt_quantity_positive` CHECK (`quantity` > 0);
ALTER TABLE `StockMovement` ADD CONSTRAINT `stock_nonzero` CHECK (`quantity` <> 0), ADD CONSTRAINT `stock_origin_exactly_one` CHECK ((`saleLineId` IS NOT NULL) + (`receiptLineId` IS NOT NULL) + (`openingId` IS NOT NULL) + (`adjustmentId` IS NOT NULL) = 1);
ALTER TABLE `Collectible` ADD CONSTRAINT `collectible_nonnegative` CHECK (`amount` >= 0), ADD CONSTRAINT `collectible_origin_exactly_one` CHECK ((`saleId` IS NOT NULL) + (`openingId` IS NOT NULL) = 1), ADD CONSTRAINT `collectible_opening_customer` CHECK (`openingId` IS NULL OR `customerId` IS NOT NULL);
ALTER TABLE `CustomerOpening` ADD CONSTRAINT `customer_opening_positive` CHECK (`amount` > 0);
ALTER TABLE `PaymentReceipt` ADD CONSTRAINT `receipt_total_positive` CHECK (`total` > 0);
ALTER TABLE `PaymentComponent` ADD CONSTRAINT `component_positive` CHECK (`amount` > 0), ADD CONSTRAINT `component_installments_positive` CHECK (`installments` IS NULL OR `installments` > 0);
ALTER TABLE `PaymentAllocation` ADD CONSTRAINT `allocation_positive` CHECK (`amount` > 0);
ALTER TABLE `ProcessorOpening` ADD CONSTRAINT `processor_opening_positive` CHECK (`amount` > 0);
ALTER TABLE `ProcessorItem` ADD CONSTRAINT `processor_gross_positive` CHECK (`gross` > 0), ADD CONSTRAINT `processor_origin_exactly_one` CHECK ((`componentId` IS NOT NULL) + (`openingId` IS NOT NULL) = 1);
ALTER TABLE `SettlementAllocation` ADD CONSTRAINT `settlement_allocation_positive` CHECK (`gross` > 0);
ALTER TABLE `Settlement` ADD CONSTRAINT `settlement_nonnegative` CHECK (`gross` >= 0 AND `net` >= 0);
ALTER TABLE `Transfer` ADD CONSTRAINT `transfer_positive` CHECK (`amount` > 0), ADD CONSTRAINT `transfer_distinct_accounts` CHECK (`fromId` <> `toId`);
ALTER TABLE `CashAdjustment` ADD CONSTRAINT `cash_adjustment_nonzero` CHECK (`amount` <> 0);
ALTER TABLE `AccountMovement` ADD CONSTRAINT `account_movement_nonzero` CHECK (`amount` <> 0), ADD CONSTRAINT `account_origin_exactly_one` CHECK ((`componentId` IS NOT NULL) + (`settlementId` IS NOT NULL) + (`openingId` IS NOT NULL) + (`transferId` IS NOT NULL) + (`adjustmentId` IS NOT NULL) = 1);
ALTER TABLE `Shift` ADD CONSTRAINT `shift_cash_nonnegative` CHECK (`openingCash` >= 0 AND (`countedCash` IS NULL OR `countedCash` >= 0) AND (`retainedCash` IS NULL OR `retainedCash` >= 0)), ADD CONSTRAINT `shift_close_fields` CHECK (`status` <> 'CONFIRMED' OR (`closedAt` IS NOT NULL AND `expectedCash` IS NOT NULL AND `countedCash` IS NOT NULL AND `retainedCash` IS NOT NULL));
