-- CreateTable
CREATE TABLE `OperationRequest` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `actorId` BIGINT UNSIGNED NOT NULL,
    `action` VARCHAR(100) NOT NULL,
    `requestKey` VARCHAR(120) NOT NULL,
    `requestHash` CHAR(64) NOT NULL,
    `result` JSON NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `completedAt` DATETIME(6) NULL,

    UNIQUE INDEX `OperationRequest_actorId_action_requestKey_key`(`actorId`, `action`, `requestKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CommercePolicy` (
    `id` VARCHAR(40) NOT NULL,
    `cashDiscountPercent` DECIMAL(9, 6) NOT NULL DEFAULT 0,
    `updatedAt` DATETIME(6) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `OperationRequest` ADD CONSTRAINT `OperationRequest_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE `CommercePolicy` ADD CONSTRAINT `commerce_discount_range` CHECK (`cashDiscountPercent` BETWEEN 0 AND 100);
