-- Logical deletion preserves historical foreign keys and reserved identities.
ALTER TABLE `User` ADD COLUMN `deletedAt` DATETIME(6) NULL;
ALTER TABLE `Person` ADD COLUMN `deletedAt` DATETIME(6) NULL;
ALTER TABLE `Sku` ADD COLUMN `deletedAt` DATETIME(6) NULL;
ALTER TABLE `Account` ADD COLUMN `deletedAt` DATETIME(6) NULL;
ALTER TABLE `Sale` ADD COLUMN `cancelledAt` DATETIME(6) NULL;
ALTER TABLE `PaymentReceipt` ADD COLUMN `reversedAt` DATETIME(6) NULL;
