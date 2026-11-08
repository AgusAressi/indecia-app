-- F1.4 (RF-PRE-04, D-5, D-30, D-40, D-41, D-43): parámetros del negocio, reglas de descuento por medio y meses pasados al contador.
-- Aditiva: tres tablas nuevas con sus semillas. CommercePolicy.cashDiscountPercent deja de usarse y no se convierte.


-- CreateTable
CREATE TABLE `Parameter` (
    `key` VARCHAR(100) NOT NULL,
    `value` VARCHAR(100) NOT NULL,
    `kind` ENUM('PERCENT', 'DECIMAL') NOT NULL,
    `updatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedById` BIGINT UNSIGNED NULL,

    INDEX `Parameter_updatedById_idx`(`updatedById`),
    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PaymentMethodDiscountRule` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `weekdayMask` TINYINT UNSIGNED NOT NULL,
    `percent` DECIMAL(9, 6) NOT NULL,
    `minGross` DECIMAL(18, 2) NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `createdById` BIGINT UNSIGNED NULL,
    `updatedById` BIGINT UNSIGNED NULL,

    INDEX `PaymentMethodDiscountRule_createdById_idx`(`createdById`),
    INDEX `PaymentMethodDiscountRule_updatedById_idx`(`updatedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AccountantExport` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `month` CHAR(7) NOT NULL,
    `exportedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `exportedById` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `AccountantExport_month_key`(`month`),
    INDEX `AccountantExport_exportedById_idx`(`exportedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Parameter` ADD CONSTRAINT `Parameter_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PaymentMethodDiscountRule` ADD CONSTRAINT `PaymentMethodDiscountRule_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `PaymentMethodDiscountRule` ADD CONSTRAINT `PaymentMethodDiscountRule_updatedById_fkey` FOREIGN KEY (`updatedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountantExport` ADD CONSTRAINT `AccountantExport_exportedById_fkey` FOREIGN KEY (`exportedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


-- Validaciones que Prisma no expresa.
ALTER TABLE `PaymentMethodDiscountRule` ADD CONSTRAINT `payment_method_rule_weekdays` CHECK (`weekdayMask` BETWEEN 1 AND 127);
ALTER TABLE `PaymentMethodDiscountRule` ADD CONSTRAINT `payment_method_rule_percent` CHECK (`percent` > 0 AND `percent` <= 100);
ALTER TABLE `PaymentMethodDiscountRule` ADD CONSTRAINT `payment_method_rule_min_gross` CHECK (`minGross` >= 0);
ALTER TABLE `AccountantExport` ADD CONSTRAINT `accountant_export_month` CHECK (`month` REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$');

-- Semillas (D-40 y D-5). Bits del día: domingo 1, lunes 2, martes 4, miércoles 8, jueves 16, viernes 32, sábado 64.
INSERT INTO `Parameter` (`key`, `value`, `kind`) VALUES ('sale.manualDiscount.sellerMaxPercent', '15', 'PERCENT');
INSERT INTO `PaymentMethodDiscountRule` (`weekdayMask`, `percent`, `minGross`) VALUES (48, 5, 0), (8, 10, 30000);
