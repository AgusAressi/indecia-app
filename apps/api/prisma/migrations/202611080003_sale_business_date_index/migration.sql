-- D-36: el listado de ventas filtra y ordena por fecha del comprobante; índice aditivo.
CREATE INDEX `Sale_businessDate_id_idx` ON `Sale`(`businessDate`, `id`);
