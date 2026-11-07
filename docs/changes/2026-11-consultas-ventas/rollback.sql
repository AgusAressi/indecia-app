-- Reversión de 202611080003_sale_business_date_index. La corre Agus, nunca un agente. No pierde datos.
DROP INDEX `Sale_businessDate_id_idx` ON `Sale`;
-- DELETE FROM `_prisma_migrations` WHERE `migration_name` = '202611080003_sale_business_date_index';
-- El punto de venta 0002 (D-34) no tiene reversión de datos: volver el código deja numerar con 0001 la siguiente venta.
