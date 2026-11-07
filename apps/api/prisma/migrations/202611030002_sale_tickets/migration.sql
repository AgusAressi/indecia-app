-- Agrega tickets y una cola de correo. No renumera ni modifica ventas existentes.
CREATE TABLE `SaleSequence` (
  `id` VARCHAR(20) NOT NULL,
  `lastValue` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
INSERT INTO `SaleSequence` (`id`, `lastValue`) VALUES ('MAIN', 0);

CREATE TABLE `SaleTicket` (
  `saleId` BIGINT UNSIGNED NOT NULL,
  `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `payload` JSON NOT NULL,
  PRIMARY KEY (`saleId`),
  CONSTRAINT `SaleTicket_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `Sale` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `TicketEmail` (
  `saleId` BIGINT UNSIGNED NOT NULL,
  `recipient` VARCHAR(254) NULL,
  `status` VARCHAR(24) NOT NULL DEFAULT 'NO_RECIPIENT',
  `attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
  `attemptToken` VARCHAR(36) NULL,
  `leaseUntil` DATETIME(6) NULL,
  `nextAttemptAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `sentAt` DATETIME(6) NULL,
  `errorCode` VARCHAR(40) NULL,
  PRIMARY KEY (`saleId`),
  INDEX `TicketEmail_status_nextAttemptAt_idx` (`status`, `nextAttemptAt`),
  CONSTRAINT `TicketEmail_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `SaleTicket` (`saleId`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
