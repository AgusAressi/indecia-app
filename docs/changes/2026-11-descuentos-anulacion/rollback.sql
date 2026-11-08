-- Reversión de F1.4 + F1.5 (migración 202611080004_discounts_parameters). La corre Agus, con respaldo previo.
-- Orden: primero se vuelve al código anterior (sin las rutas nuevas) y después se corre esto.
-- F1.5 no tiene migración: anular en un paso usa las mismas tablas de siempre.
--
-- Atención antes de correrlo:
-- 1) Se pierden las reglas por medio, el tope de la vendedora y los meses marcados como pasados al contador.
--    La auditoría de esos cambios queda en AuditEvent (nada se borra ahí).
-- 2) El código anterior vuelve a usar CommercePolicy.cashDiscountPercent (descuento fijo por efectivo, todos los días).
--    Revisá su valor antes de volver: F1.4 no lo tocó.
-- 3) Los PriceAdjustment.reason de las ventas confirmadas con F1.4 conservan el motivo real (columna que ya existía).

-- 4) Solo vale ANTES de F3: cuando la exportación al contador complete AccountantExport, borrarla permitiría cargar ventas
--    en meses ya pasados al contador. Este control corta la reversión con un error (1242) si la tabla tiene filas:
--    en ese caso, NO revertir y consultar.
SELECT IF(COUNT(*) = 0, 'ok', (SELECT 1 UNION ALL SELECT 2)) AS control_previo FROM `AccountantExport`;
DROP TABLE IF EXISTS `AccountantExport`;
DROP TABLE IF EXISTS `PaymentMethodDiscountRule`;
DROP TABLE IF EXISTS `Parameter`;
DELETE FROM `_prisma_migrations` WHERE `migration_name` = '202611080004_discounts_parameters';
