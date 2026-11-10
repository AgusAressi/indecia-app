-- F1.6 (RF-CLI-10, decisión de Agus 10/11/2026): el ticket por email sale solo a pedido.
-- Los correos que quedaron en la cola sin que nadie los pidiera pasan a "no pedido". El envío está apagado (D-29 (dudas)),
-- así que todavía no salió ninguno. Los que alguien pidió (desde la pantalla del ticket, auditados como
-- `sale.ticket.email.queued`, o al confirmar, `sale.confirmed` con `ticketEmailRequested`) siguen pendientes.
-- La cantidad que cambia se ve con el control previo y el posterior de docs/changes/2026-11-ticket-email/ (una migración
-- SQL no puede informarla).
UPDATE `TicketEmail` AS te
SET te.`status` = 'NOT_REQUESTED'
WHERE te.`status` = 'PENDING'
  AND NOT EXISTS (
    SELECT 1 FROM `AuditEvent` AS a
    WHERE a.`entity` = 'Sale'
      AND a.`entityId` = CONVERT(CAST(te.`saleId` AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci
      AND (a.`action` = 'sale.ticket.email.queued'
        -- Pedido al confirmar (código nuevo), por si corriera antes que esta migración.
        OR (a.`action` = 'sale.confirmed' AND JSON_UNQUOTE(JSON_EXTRACT(a.`changes`, '$.ticketEmailRequested')) = 'true'))
  );
