-- F1.6 · Control previo y posterior de la migración 202611100001_ticket_email_not_requested. SOLO LECTURA (solo SELECT).
-- Corre Agus en el local. Antes de la migración: cuántos correos van a pasar a "no pedido" y cuántos quedan pendientes
-- porque alguien los pidió. Después: cuántos quedaron en "no pedido". Los números de "cambian" y de "no pedido (después)"
-- tienen que coincidir (más los que ya estuvieran en NOT_REQUESTED, que antes de la migración son 0).

-- Antes de la migración
SELECT
  SUM(te.`status` = 'PENDING' AND NOT EXISTS (
        SELECT 1 FROM `AuditEvent` a
        WHERE a.`entity` = 'Sale' AND a.`entityId` = CONVERT(CAST(te.`saleId` AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci
          AND (a.`action` = 'sale.ticket.email.queued' OR (a.`action` = 'sale.confirmed' AND JSON_UNQUOTE(JSON_EXTRACT(a.`changes`, '$.ticketEmailRequested')) = 'true')))) AS cambian_a_no_pedido,
  SUM(te.`status` = 'PENDING' AND EXISTS (
        SELECT 1 FROM `AuditEvent` a
        WHERE a.`entity` = 'Sale' AND a.`entityId` = CONVERT(CAST(te.`saleId` AS CHAR) USING utf8mb4) COLLATE utf8mb4_unicode_ci
          AND (a.`action` = 'sale.ticket.email.queued' OR (a.`action` = 'sale.confirmed' AND JSON_UNQUOTE(JSON_EXTRACT(a.`changes`, '$.ticketEmailRequested')) = 'true')))) AS quedan_pendientes_pedidos,
  SUM(te.`status` = 'NOT_REQUESTED') AS no_pedido_antes,
  SUM(te.`status` = 'SENDING') AS enviando,
  SUM(te.`status` = 'SENT') AS enviados,
  SUM(te.`status` = 'FAILED') AS fallidos,
  SUM(te.`status` = 'UNKNOWN') AS inciertos,
  SUM(te.`status` = 'NO_RECIPIENT') AS sin_correo
FROM `TicketEmail` te;

-- Después de la migración
SELECT `status`, COUNT(*) AS cantidad FROM `TicketEmail` GROUP BY `status` ORDER BY `status`;
