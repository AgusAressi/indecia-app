-- D-59 (decisión de Agus, 10/11/2026): el correo del cliente guardado al vender es inmutable; el destino de cada envío
-- sigue en `recipient`. Aditiva.
ALTER TABLE `TicketEmail` ADD COLUMN `saleRecipient` VARCHAR(254) NULL;

-- Relleno: el correo guardado al vender es el `recipient` actual, salvo que alguien lo haya cambiado después
-- (auditado como `sale.ticket.email.queued` con `recipientChanged`) o que venga de un pedido a otro correo (`redacted`).
-- En esos casos queda NULL: no hay referencia y cualquier envío sale sin datos del cliente (el lado seguro).
UPDATE `TicketEmail` AS te
SET te.`saleRecipient` = te.`recipient`
WHERE te.`recipient` IS NOT NULL
  AND te.`redacted` = false
  AND NOT EXISTS (
    SELECT 1 FROM `AuditEvent` AS a
    WHERE a.`entity` = 'Sale'
      AND a.`entityId` = CONVERT(CAST(te.`saleId` AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci
      AND a.`action` = 'sale.ticket.email.queued'
      AND JSON_UNQUOTE(JSON_EXTRACT(a.`changes`, '$.recipientChanged')) = 'true'
  );
