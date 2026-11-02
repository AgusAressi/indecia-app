-- AlterTable
ALTER TABLE `Receipt` ADD COLUMN `cancelledAt` DATETIME(6) NULL,
    ADD COLUMN `operationKey` VARCHAR(191) NULL,
    ADD COLUMN `purchaseDocumentId` BIGINT UNSIGNED NULL;

-- AlterTable
ALTER TABLE `ReceiptLine` ADD COLUMN `nameSnapshot` VARCHAR(191) NULL,
    ADD COLUMN `unitCost` DECIMAL(18, 6) NULL,
    ADD COLUMN `unitSnapshot` ENUM('PENDING', 'UNIT', 'KG') NULL;

-- AlterTable
ALTER TABLE `AccountMovement` ADD COLUMN `outflowComponentId` BIGINT UNSIGNED NULL;

-- CreateTable
CREATE TABLE `PurchaseDocument` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `operationKey` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `supplierNameSnapshot` VARCHAR(191) NOT NULL,
    `issuedOn` DATE NOT NULL,
    `dueOn` DATE NOT NULL,
    `total` DECIMAL(18, 2) NOT NULL,
    `cancelledAt` DATETIME(6) NULL,
    `supplierId` BIGINT UNSIGNED NOT NULL,
    `authorId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `PurchaseDocument_operationKey_key`(`operationKey`),
    INDEX `PurchaseDocument_authorId_idx`(`authorId`),
    UNIQUE INDEX `PurchaseDocument_supplierId_reference_key`(`supplierId`, `reference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ExpenseCategory` (
    `nameKey` VARCHAR(191) NOT NULL,
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `parentId` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `ExpenseCategory_nameKey_key`(`nameKey`),
    INDEX `ExpenseCategory_parentId_idx`(`parentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Expense` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `operationKey` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `description` VARCHAR(255) NOT NULL,
    `incurredOn` DATE NOT NULL,
    `dueOn` DATE NOT NULL,
    `total` DECIMAL(18, 2) NOT NULL,
    `cancelledAt` DATETIME(6) NULL,
    `categoryId` BIGINT UNSIGNED NOT NULL,
    `supplierId` BIGINT UNSIGNED NULL,
    `authorId` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `Expense_operationKey_key`(`operationKey`),
    UNIQUE INDEX `Expense_reference_key`(`reference`),
    INDEX `Expense_categoryId_idx`(`categoryId`),
    INDEX `Expense_supplierId_idx`(`supplierId`),
    INDEX `Expense_authorId_idx`(`authorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Payable` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `amount` DECIMAL(18, 2) NOT NULL,
    `dueOn` DATE NOT NULL,
    `supplierId` BIGINT UNSIGNED NULL,
    `purchaseDocumentId` BIGINT UNSIGNED NULL,
    `expenseId` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `Payable_purchaseDocumentId_key`(`purchaseDocumentId`),
    UNIQUE INDEX `Payable_expenseId_key`(`expenseId`),
    INDEX `Payable_supplierId_dueOn_idx`(`supplierId`, `dueOn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OutgoingPayment` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `operationKey` VARCHAR(191) NOT NULL,
    `paidAt` DATETIME(6) NOT NULL,
    `total` DECIMAL(18, 2) NOT NULL,
    `reference` VARCHAR(191) NULL,
    `reversedAt` DATETIME(6) NULL,
    `supplierId` BIGINT UNSIGNED NULL,
    `authorId` BIGINT UNSIGNED NOT NULL,
    `shiftId` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `OutgoingPayment_operationKey_key`(`operationKey`),
    INDEX `OutgoingPayment_supplierId_idx`(`supplierId`),
    INDEX `OutgoingPayment_authorId_idx`(`authorId`),
    INDEX `OutgoingPayment_shiftId_idx`(`shiftId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `OutflowComponent` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `amount` DECIMAL(18, 2) NOT NULL,
    `method` ENUM('CASH', 'TRANSFER', 'DEBIT', 'CREDIT', 'QR') NOT NULL,
    `externalReference` VARCHAR(191) NULL,
    `paymentId` BIGINT UNSIGNED NOT NULL,
    `accountId` BIGINT UNSIGNED NOT NULL,

    INDEX `OutflowComponent_paymentId_idx`(`paymentId`),
    INDEX `OutflowComponent_accountId_idx`(`accountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PayableAllocation` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `amount` DECIMAL(18, 2) NOT NULL,
    `paymentId` BIGINT UNSIGNED NOT NULL,
    `payableId` BIGINT UNSIGNED NOT NULL,

    INDEX `PayableAllocation_payableId_idx`(`payableId`),
    UNIQUE INDEX `PayableAllocation_paymentId_payableId_key`(`paymentId`, `payableId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `Receipt_operationKey_key` ON `Receipt`(`operationKey`);

-- CreateIndex
CREATE INDEX `Receipt_purchaseDocumentId_idx` ON `Receipt`(`purchaseDocumentId`);

-- CreateIndex
CREATE UNIQUE INDEX `Receipt_supplierId_reference_key` ON `Receipt`(`supplierId`, `reference`);

-- CreateIndex
CREATE INDEX `AccountMovement_outflowComponentId_idx` ON `AccountMovement`(`outflowComponentId`);

-- AddForeignKey
ALTER TABLE `Receipt` ADD CONSTRAINT `Receipt_purchaseDocumentId_fkey` FOREIGN KEY (`purchaseDocumentId`) REFERENCES `PurchaseDocument`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountMovement` ADD CONSTRAINT `AccountMovement_outflowComponentId_fkey` FOREIGN KEY (`outflowComponentId`) REFERENCES `OutflowComponent`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PurchaseDocument` ADD CONSTRAINT `PurchaseDocument_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `Supplier`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PurchaseDocument` ADD CONSTRAINT `PurchaseDocument_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `ExpenseCategory` ADD CONSTRAINT `ExpenseCategory_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `ExpenseCategory`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `ExpenseCategory`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `Supplier`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Payable` ADD CONSTRAINT `Payable_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `Supplier`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Payable` ADD CONSTRAINT `Payable_purchaseDocumentId_fkey` FOREIGN KEY (`purchaseDocumentId`) REFERENCES `PurchaseDocument`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Payable` ADD CONSTRAINT `Payable_expenseId_fkey` FOREIGN KEY (`expenseId`) REFERENCES `Expense`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `OutgoingPayment` ADD CONSTRAINT `OutgoingPayment_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `Supplier`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `OutgoingPayment` ADD CONSTRAINT `OutgoingPayment_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `OutgoingPayment` ADD CONSTRAINT `OutgoingPayment_shiftId_fkey` FOREIGN KEY (`shiftId`) REFERENCES `Shift`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `OutflowComponent` ADD CONSTRAINT `OutflowComponent_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `OutgoingPayment`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `OutflowComponent` ADD CONSTRAINT `OutflowComponent_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PayableAllocation` ADD CONSTRAINT `PayableAllocation_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `OutgoingPayment`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PayableAllocation` ADD CONSTRAINT `PayableAllocation_payableId_fkey` FOREIGN KEY (`payableId`) REFERENCES `Payable`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Keep every ledger entry tied to exactly one original operation, including outgoing payments.
ALTER TABLE `AccountMovement` DROP CHECK `account_origin_exactly_one`,
 ADD CONSTRAINT `account_origin_exactly_one` CHECK ((`componentId` IS NOT NULL) + (`settlementId` IS NOT NULL) + (`openingId` IS NOT NULL) + (`transferId` IS NOT NULL) + (`adjustmentId` IS NOT NULL) + (`outflowComponentId` IS NOT NULL) = 1);
ALTER TABLE `PurchaseDocument` ADD CONSTRAINT `purchase_total_positive` CHECK (`total` > 0);
ALTER TABLE `Expense` ADD CONSTRAINT `expense_total_positive` CHECK (`total` > 0);
ALTER TABLE `Payable` ADD CONSTRAINT `payable_amount_positive` CHECK (`amount` > 0),
 ADD CONSTRAINT `payable_origin_exactly_one` CHECK ((`purchaseDocumentId` IS NOT NULL) + (`expenseId` IS NOT NULL) = 1),
 ADD CONSTRAINT `purchase_payable_supplier_required` CHECK (`purchaseDocumentId` IS NULL OR `supplierId` IS NOT NULL);
ALTER TABLE `OutgoingPayment` ADD CONSTRAINT `outgoing_total_positive` CHECK (`total` > 0);
ALTER TABLE `OutflowComponent` ADD CONSTRAINT `outflow_positive` CHECK (`amount` > 0),
 ADD CONSTRAINT `outflow_method` CHECK (`method` IN ('CASH','TRANSFER'));
ALTER TABLE `PayableAllocation` ADD CONSTRAINT `payable_allocation_positive` CHECK (`amount` > 0);
ALTER TABLE `ReceiptLine` ADD CONSTRAINT `receipt_unit_cost_nonnegative` CHECK (`unitCost` IS NULL OR `unitCost` >= 0),
 ADD CONSTRAINT `receipt_unit_quantity` CHECK (`unitSnapshot` IS NULL OR `unitSnapshot` <> 'UNIT' OR `quantity` = FLOOR(`quantity`));
