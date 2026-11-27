-- F3.8 PR A (D-24; `05` §6.4; `08` H-SEG-04, CP-SEG-02, 05 y 06): vencimiento por inactividad y auditoría de accesos.
-- Aditiva: una columna con valor por defecto (las sesiones existentes quedan con la fecha de la migración, lo que como
-- mucho les da 30 min más de vida, siempre dentro del tope de 12 h contra `createdAt`), una tabla nueva, índices,
-- y un CHECK. No toca datos existentes.
-- Sin FK de AccessEvent.userId a User, a propósito (S-2 de `seguridad`): es auditoría con purga a 1 año, y la FK hacía
-- que cada insert tomara un bloqueo compartido sobre la fila de User, lo que armaba un deadlock entre el cierre de caja
-- (que inserta los SESSION_REVOKED) y una venta de la vendedora (que bloquea su User en runOperation y espera la cuenta).
-- AlterTable
ALTER TABLE `Session` ADD COLUMN `lastSeenAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6);

-- CreateTable
CREATE TABLE `AccessEvent` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `type` VARCHAR(40) NOT NULL,
    `userId` BIGINT UNSIGNED NULL,
    `ip` VARCHAR(45) NULL,
    `method` VARCHAR(10) NULL,
    `route` VARCHAR(191) NULL,
    `status` SMALLINT UNSIGNED NULL,
    `code` VARCHAR(80) NULL,
    `detail` VARCHAR(100) NULL,

    INDEX `AccessEvent_createdAt_idx`(`createdAt`),
    INDEX `AccessEvent_userId_createdAt_idx`(`userId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Check (no lo expresa Prisma): solo los tipos de acceso conocidos.
ALTER TABLE `AccessEvent` ADD CONSTRAINT `access_event_type_known` CHECK (`type` IN ('LOGIN_OK', 'LOGIN_FAILED', 'LOGIN_LOCKED', 'FORBIDDEN', 'SESSION_IDLE', 'SESSION_EXPIRED', 'SESSION_REVOKED'));
