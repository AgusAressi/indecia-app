-- F1.3 · Reversión de 202611080001_payment_tendered. La corre Agus, nunca un agente.
-- Precondiciones, en este orden:
--   1. Respaldo completo y verificado de la base.
--   2. Volver el código al commit anterior a F1.3 (el código viejo no lee tenderedAmount).
-- Se pierde el dato de lo entregado (el vuelto); los importes aplicados y los movimientos de caja no cambian.
ALTER TABLE `PaymentComponent` DROP CHECK `payment_component_tendered_cash`;
ALTER TABLE `PaymentComponent` DROP COLUMN `tenderedAmount`;
-- Y en _prisma_migrations (revisar antes de ejecutar):
-- DELETE FROM `_prisma_migrations` WHERE `migration_name` = '202611080001_payment_tendered';

-- Ajuste de F1.3 · Reversión de 202611080002_change_warning (ANTES que la de 202611080001, si se revierten las dos).
-- Precondición: código vuelto al commit anterior al ajuste. Se pierde solo el umbral configurado de la advertencia.
ALTER TABLE `CommercePolicy` DROP CHECK `commerce_policy_change_warning_positive`;
ALTER TABLE `CommercePolicy` DROP COLUMN `changeWarningMultiple`;
-- DELETE FROM `_prisma_migrations` WHERE `migration_name` = '202611080002_change_warning';
