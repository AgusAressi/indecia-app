-- F1.2 · Reversión de la migración 202611070001_shared_shift. NO SE EJECUTA AUTOMÁTICAMENTE.
-- Lo revisa y corre Agus, solo si hay que volver atrás.
--
-- Precondiciones, en este orden:
--   1. Respaldo completo y verificado de la base.
--   2. Ningún turno en cierre: cancelarlos desde la app (todavía con el código de F1.2). Comprobar que esto devuelva 0:
--        SELECT COUNT(*) FROM `Shift` WHERE `status` = 'CLOSING';
--   3. Recién entonces volver el código al commit anterior a F1.2 (el código viejo no conoce CLOSING ni las columnas nuevas).
--   4. Repetir el SELECT del paso 2 justo antes del MODIFY de abajo: tiene que seguir dando 0.
--
-- Qué se pierde: fondo esperado y motivo de la diferencia de apertura, quién empezó el cierre y quién lo
-- confirmó, y el autor de cada movimiento de cuenta. Las diferencias de apertura NO se pierden: quedan como
-- CashAdjustment con su AccountMovement, y el código anterior las suma al saldo de la caja.

ALTER TABLE `Shift` DROP CHECK `shift_closing_fields`;
ALTER TABLE `Shift` DROP CHECK `shift_expected_opening_nonnegative`;

ALTER TABLE `Shift` DROP FOREIGN KEY `Shift_closingStartedById_fkey`;
ALTER TABLE `Shift` DROP FOREIGN KEY `Shift_closedById_fkey`;
ALTER TABLE `AccountMovement` DROP FOREIGN KEY `AccountMovement_authorId_fkey`;

DROP INDEX `Shift_closingStartedById_idx` ON `Shift`;
DROP INDEX `Shift_closedById_idx` ON `Shift`;
DROP INDEX `AccountMovement_authorId_idx` ON `AccountMovement`;

ALTER TABLE `AccountMovement` DROP COLUMN `authorId`;
ALTER TABLE `Shift` DROP COLUMN `expectedOpeningCash`,
    DROP COLUMN `openingDifferenceReason`,
    DROP COLUMN `closingStartedAt`,
    DROP COLUMN `closingStartedById`,
    DROP COLUMN `closedById`,
    MODIFY `status` ENUM('OPEN', 'CONFIRMED') NOT NULL DEFAULT 'OPEN';

-- Para que Prisma no considere aplicada la migración revertida:
-- DELETE FROM `_prisma_migrations` WHERE `migration_name` = '202611070001_shared_shift';
