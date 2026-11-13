-- F2.1 · Reversión de la migración 202611130001_expiry_types. NO SE EJECUTA SOLA: la corre Agus solo si hace falta.
-- Antes: respaldo completo y desplegar el código anterior (el código anterior no lee estas columnas, así que con
-- volver al código alcanza; este script solo hace falta si se quiere dejar la base exactamente como antes).
-- Pierde los tipos y umbrales cargados desde la pantalla (D-9): exportarlos antes si se quieren conservar:
--   SELECT id, name, parentId, expiryType, nearExpiryDays FROM Category WHERE expiryType IS NOT NULL OR nearExpiryDays IS NOT NULL;
--   SELECT id, expiryType, nearExpiryDays FROM Product WHERE expiryType IS NOT NULL OR nearExpiryDays IS NOT NULL;
-- La auditoría (category.expiry.updated, product.expiry.updated) no se borra: nada confirmado se borra.

ALTER TABLE `Category` DROP CHECK `category_near_expiry_days`;
ALTER TABLE `Product` DROP CHECK `product_near_expiry_days`;
ALTER TABLE `Category` DROP COLUMN `expiryType`, DROP COLUMN `nearExpiryDays`;
ALTER TABLE `Product` DROP COLUMN `expiryType`, DROP COLUMN `nearExpiryDays`;
DELETE FROM `Parameter` WHERE `key` = 'expiry.nearDays.default';
DELETE FROM `_prisma_migrations` WHERE `migration_name` = '202611130001_expiry_types';
