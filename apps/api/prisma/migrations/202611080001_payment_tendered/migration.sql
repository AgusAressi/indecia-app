-- F1.3 · RF-COB-03 (D-7): se guarda el efectivo entregado; el vuelto es entregado - importe aplicado.
-- Aditiva: los componentes existentes quedan en NULL (se muestran sin vuelto).
ALTER TABLE `PaymentComponent` ADD COLUMN `tenderedAmount` DECIMAL(18, 2) NULL;

-- Solo en efectivo y nunca menor que lo aplicado (a la caja entra solo lo aplicado).
ALTER TABLE `PaymentComponent` ADD CONSTRAINT `payment_component_tendered_cash` CHECK (`tenderedAmount` IS NULL OR (`method` = 'CASH' AND `tenderedAmount` >= `amount`));
