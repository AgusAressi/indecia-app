-- F2.2 (RF-VTO-02, RF-COM-08; D-89 a D-93 de dudas): fecha de recepción y lote interno en el lote; origen acotado.
-- Aditiva: dos columnas que aceptan NULL, un índice único y un CHECK. Completa los lotes de recepción existentes.

-- AlterTable
ALTER TABLE `Lot` ADD COLUMN `receivedOn` DATE NULL,
    ADD COLUMN `internalCode` VARCHAR(40) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `Lot_internalCode_key` ON `Lot`(`internalCode`);

-- D-91: el origen sigue siendo texto, acotado a los dos valores de `05` (RECEPCION y APERTURA).
ALTER TABLE `Lot` ADD CONSTRAINT `lot_origin_known` CHECK (`origin` IN ('RECEIPT', 'OPENING'));

-- Lotes de recepción existentes: la fecha de su recepción y, si no traen código de proveedor, el lote interno.
UPDATE `Lot` l
  JOIN `ReceiptLine` rl ON rl.`lotId` = l.`id`
  JOIN `Receipt` r ON r.`id` = rl.`receiptId`
  SET l.`receivedOn` = DATE(r.`receivedAt`)
  WHERE l.`receivedOn` IS NULL;
UPDATE `Lot`
  SET `internalCode` = CONCAT('INT-', DATE_FORMAT(`receivedOn`, '%Y%m%d'), '-', LPAD(`id`, GREATEST(6, CHAR_LENGTH(`id`)), '0'))
  WHERE `origin` = 'RECEIPT' AND `supplierCode` IS NULL AND `internalCode` IS NULL AND `receivedOn` IS NOT NULL;
