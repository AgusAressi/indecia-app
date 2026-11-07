-- F1.2 · Turno compartido de la caja menor (RF-CAJ-04/05, M-14). Migración aditiva: no reescribe filas.

-- AlterTable
ALTER TABLE `Shift` MODIFY `status` ENUM('OPEN', 'CLOSING', 'CONFIRMED') NOT NULL DEFAULT 'OPEN',
    ADD COLUMN `expectedOpeningCash` DECIMAL(18, 2) NULL,
    ADD COLUMN `openingDifferenceReason` VARCHAR(255) NULL,
    ADD COLUMN `closingStartedAt` DATETIME(6) NULL,
    ADD COLUMN `closingStartedById` BIGINT UNSIGNED NULL,
    ADD COLUMN `closedById` BIGINT UNSIGNED NULL;

-- AlterTable
ALTER TABLE `AccountMovement` ADD COLUMN `authorId` BIGINT UNSIGNED NULL;

-- CreateIndex
CREATE INDEX `Shift_closingStartedById_idx` ON `Shift`(`closingStartedById`);

-- CreateIndex
CREATE INDEX `Shift_closedById_idx` ON `Shift`(`closedById`);

-- CreateIndex
CREATE INDEX `AccountMovement_authorId_idx` ON `AccountMovement`(`authorId`);

-- AddForeignKey
ALTER TABLE `Shift` ADD CONSTRAINT `Shift_closingStartedById_fkey` FOREIGN KEY (`closingStartedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Shift` ADD CONSTRAINT `Shift_closedById_fkey` FOREIGN KEY (`closedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `AccountMovement` ADD CONSTRAINT `AccountMovement_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- En cierre exige quién y cuándo empezó a contar; el fondo esperado no es negativo.
ALTER TABLE `Shift` ADD CONSTRAINT `shift_closing_fields` CHECK (`status` <> 'CLOSING' OR (`closingStartedAt` IS NOT NULL AND `closingStartedById` IS NOT NULL)),
    ADD CONSTRAINT `shift_expected_opening_nonnegative` CHECK (`expectedOpeningCash` IS NULL OR `expectedOpeningCash` >= 0);
