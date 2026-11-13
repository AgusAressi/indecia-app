-- F2.1 (RF-VTO-01, RF-VTO-03, RN-VTO-02; D-85 a D-87 de dudas): tipo de vencimiento y umbral de "próximo a vencer".
-- Aditiva: columnas nuevas que aceptan NULL (NULL = hereda) y un parámetro nuevo. No usa nombres de categorías:
-- los valores de D-9 se cargan desde la pantalla.

-- AlterTable
ALTER TABLE `Category` ADD COLUMN `expiryType` ENUM('SHORT', 'NORMAL', 'NONE') NULL,
    ADD COLUMN `nearExpiryDays` SMALLINT UNSIGNED NULL;

-- AlterTable
ALTER TABLE `Product` ADD COLUMN `expiryType` ENUM('SHORT', 'NORMAL', 'NONE') NULL,
    ADD COLUMN `nearExpiryDays` SMALLINT UNSIGNED NULL;

ALTER TABLE `Category` ADD CONSTRAINT `category_near_expiry_days` CHECK (`nearExpiryDays` IS NULL OR `nearExpiryDays` BETWEEN 1 AND 365);
ALTER TABLE `Product` ADD CONSTRAINT `product_near_expiry_days` CHECK (`nearExpiryDays` IS NULL OR `nearExpiryDays` BETWEEN 1 AND 365);

-- D-85: el tipo es obligatorio en el rubro (categoría sin padre). Arranca en NORMAL; los subrubros heredan.
UPDATE `Category` SET `expiryType` = 'NORMAL' WHERE `parentId` IS NULL;

-- D-86: umbral general provisorio de 30 días, editable desde "Descuentos y parámetros".
INSERT INTO `Parameter` (`key`, `value`, `kind`) VALUES ('expiry.nearDays.default', '30', 'DECIMAL');
