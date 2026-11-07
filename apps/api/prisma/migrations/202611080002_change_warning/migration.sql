-- Ajuste de F1.3 (decisión de Agus): advertir en la revisión cuando el vuelto supera N veces lo aplicado. N configurable.
-- Aditiva: la fila existente toma el valor por defecto (5).
ALTER TABLE `CommercePolicy` ADD COLUMN `changeWarningMultiple` DECIMAL(9, 2) NOT NULL DEFAULT 5.00;
ALTER TABLE `CommercePolicy` ADD CONSTRAINT `commerce_policy_change_warning_positive` CHECK (`changeWarningMultiple` > 0);
