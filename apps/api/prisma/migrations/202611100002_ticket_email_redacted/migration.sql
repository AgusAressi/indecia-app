-- F1.6 (decisión de Agus, 10/11/2026): un pedido a un correo que no es el del cliente sale sin datos del cliente.
-- Aditiva: los registros existentes quedan en false (salen completos, como hasta ahora).
ALTER TABLE `TicketEmail` ADD COLUMN `redacted` BOOLEAN NOT NULL DEFAULT false;
