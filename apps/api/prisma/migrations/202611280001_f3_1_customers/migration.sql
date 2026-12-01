-- F3.1 PR A (RN-CLI-04, RF-CLI-09, RF-CLI-10, RF-CLI-11; decisión 3 del plan): DNI único normalizado y cuenta corriente.
-- Aditiva: columnas nuevas, nulas o con valor por defecto; no cambia ni borra datos existentes.
--
-- `Person.documentKey` = `document` sin nada que no sea A-Z, a-z o 0-9 (ASCII), en mayúsculas; NULL si no queda nada.
-- Misma regla que `normalizeDocumentKey` (apps/api/src/imports/document-key.ts). El REGEXP_REPLACE va con
-- match_type 'c' (sensible a mayúsculas) para que la collation `utf8mb4_unicode_ci` no haga que el ICU acepte letras
-- no ASCII por plegado de mayúsculas (p. ej. el signo Kelvin): las letras acentuadas, la ñ y cualquier otro carácter
-- no ASCII se descartan, igual que en la API.
--
-- IMPORTANTE: si después de normalizar hay documentos repetidos (en cualquier `Person`, borradas lógicamente
-- incluidas), esta migración FALLA A PROPÓSITO al crear `Person_documentKey_key` (ER_DUP_ENTRY). Antes de instalar se
-- corre `docs/changes/2026-11-f3-1-clientes/precheck.sql` sobre la base y los repetidos deben dar 0.
-- Por eso la parte de `Person` va primero y la de `Customer` al final: si falla el índice, lo único que quedó aplicado
-- (MySQL no revierte DDL) es la columna `Person.documentKey`. Para reintentar después de resolver los repetidos:
--   ALTER TABLE `Person` DROP COLUMN `documentKey`;
--   npx prisma migrate resolve --rolled-back 202611280001_f3_1_customers
--   npx prisma migrate deploy

-- AlterTable
ALTER TABLE `Person` ADD COLUMN `documentKey` VARCHAR(40) NULL;

-- Backfill de las personas existentes, con la misma normalización que la API.
UPDATE `Person`
SET `documentKey` = NULLIF(UPPER(REGEXP_REPLACE(`document`, '[^A-Za-z0-9]', '', 1, 0, 'c')), '')
WHERE `document` IS NOT NULL;

-- CreateIndex (recién después del backfill: acá falla si hay repetidos)
CREATE UNIQUE INDEX `Person_documentKey_key` ON `Person`(`documentKey`);

-- AlterTable
ALTER TABLE `Customer` ADD COLUMN `creditSuspended` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `debtLimit` DECIMAL(18, 2) NULL,
    ADD COLUMN `messagingConsent` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `messagingConsentAt` DATETIME(6) NULL;

-- El límite de deuda es opcional; si está cargado, no puede ser negativo (RF-CLI-09).
ALTER TABLE `Customer` ADD CONSTRAINT `customer_debt_limit_nonnegative` CHECK (`debtLimit` IS NULL OR `debtLimit` >= 0);
