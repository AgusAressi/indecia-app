-- Archivo de consulta: no toca Sale, Collectible, AccountMovement ni StockMovement.
CREATE TABLE `HistoricalSale` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `source` VARCHAR(40) NOT NULL,
  `sourceId` BIGINT UNSIGNED NOT NULL,
  `sourceHash` CHAR(64) NOT NULL,
  `importedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `businessDate` DATE NOT NULL,
  `number` VARCHAR(60) NOT NULL,
  `customerSourceId` BIGINT UNSIGNED NOT NULL,
  `customerName` VARCHAR(191) NOT NULL,
  `sellerSourceId` BIGINT UNSIGNED NOT NULL,
  `sellerName` VARCHAR(191) NOT NULL,
  `paymentCondition` VARCHAR(40) NOT NULL,
  `cancelled` BOOLEAN NOT NULL,
  `total` DECIMAL(18,2) NOT NULL,
  `pendingReported` DECIMAL(18,2) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `HistoricalSale_source_sourceId_key` (`source`, `sourceId`),
  UNIQUE INDEX `HistoricalSale_source_number_key` (`source`, `number`),
  INDEX `HistoricalSale_businessDate_id_idx` (`businessDate`, `id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
