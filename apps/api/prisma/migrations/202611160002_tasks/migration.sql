-- F2.4 (RF-TAR-01, RF-VTO-06, M-02; D-15, D-114, D-115): tareas, lotes de cada tarea y ejecuciones programadas.
-- Aditiva: tres tablas nuevas, con CHECKs. No toca datos existentes.

-- CreateTable
CREATE TABLE `Task` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `title` VARCHAR(160) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `origin` VARCHAR(20) NOT NULL,
    `taskDate` DATE NOT NULL,
    `dedupeKey` VARCHAR(80) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    `doneAt` DATETIME(6) NULL,
    `assignedToId` BIGINT UNSIGNED NULL,
    `doneById` BIGINT UNSIGNED NULL,
    `createdById` BIGINT UNSIGNED NULL,

    UNIQUE INDEX `Task_dedupeKey_key`(`dedupeKey`),
    INDEX `Task_status_taskDate_idx`(`status`, `taskDate`),
    INDEX `Task_assignedToId_idx`(`assignedToId`),
    INDEX `Task_doneById_idx`(`doneById`),
    INDEX `Task_createdById_idx`(`createdById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TaskLot` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `origin` VARCHAR(20) NOT NULL,
    `dateStatus` VARCHAR(20) NOT NULL,
    `taskId` BIGINT UNSIGNED NOT NULL,
    `lotId` BIGINT UNSIGNED NOT NULL,

    INDEX `TaskLot_taskId_idx`(`taskId`),
    UNIQUE INDEX `TaskLot_lotId_origin_key`(`lotId`, `origin`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ScheduledRun` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `job` VARCHAR(40) NOT NULL,
    `runDate` DATE NOT NULL,
    `startedAt` DATETIME(6) NOT NULL,
    `finishedAt` DATETIME(6) NULL,
    `result` VARCHAR(20) NOT NULL,
    `detail` JSON NULL,

    UNIQUE INDEX `ScheduledRun_job_runDate_key`(`job`, `runDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Task` ADD CONSTRAINT `Task_assignedToId_fkey` FOREIGN KEY (`assignedToId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Task` ADD CONSTRAINT `Task_doneById_fkey` FOREIGN KEY (`doneById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `Task` ADD CONSTRAINT `Task_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `TaskLot` ADD CONSTRAINT `TaskLot_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `Task`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `TaskLot` ADD CONSTRAINT `TaskLot_lotId_fkey` FOREIGN KEY (`lotId`) REFERENCES `Lot`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE `Task` ADD CONSTRAINT `task_kind_known` CHECK (`kind` IN ('MANUAL', 'AUTOMATIC'));
ALTER TABLE `Task` ADD CONSTRAINT `task_origin_known` CHECK (`origin` IN ('EXPIRY', 'FREEZE', 'WRITE_OFF', 'ORDER', 'ACCOUNTANT', 'TAKE_AWAY', 'NEWS', 'OTHER'));
ALTER TABLE `Task` ADD CONSTRAINT `task_status_known` CHECK (`status` IN ('PENDING', 'DONE'));
ALTER TABLE `Task` ADD CONSTRAINT `task_done_has_author` CHECK (`status` <> 'DONE' OR (`doneById` IS NOT NULL AND `doneAt` IS NOT NULL));
ALTER TABLE `TaskLot` ADD CONSTRAINT `task_lot_origin_known` CHECK (`origin` IN ('EXPIRY', 'FREEZE', 'WRITE_OFF'));
ALTER TABLE `TaskLot` ADD CONSTRAINT `task_lot_date_status_known` CHECK (`dateStatus` IN ('NEAR', 'EXPIRED'));
ALTER TABLE `ScheduledRun` ADD CONSTRAINT `scheduled_run_result_known` CHECK (`result` IN ('RUNNING', 'OK', 'FAILED'));
