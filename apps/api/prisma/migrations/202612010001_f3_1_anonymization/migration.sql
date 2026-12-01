-- F3.1 PR B (`08` 2.2, CP-SEG-12; `06` 4.8; D-143): marca de cliente anonimizado.
-- Aditiva: una columna nula, sin datos que cambiar. Reversión: puede quedar (el código anterior la ignora).
ALTER TABLE `Person` ADD COLUMN `anonymizedAt` DATETIME(6) NULL;
