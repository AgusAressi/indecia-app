-- F1.2 · Control previo al despliegue (SOLO LECTURA). Lo corre Agus contra la base real antes de aplicar
-- la migración 202611070001_shared_shift. Ningún agente lo ejecuta contra producción.

-- (a) Una sola caja menor activa (D-2). Debe devolver 1.
SELECT COUNT(*) AS cajas_menores_activas
FROM `Account`
WHERE `kind` = 'PETTY_CASH' AND `active` = 1 AND `deletedAt` IS NULL;

-- (b) Ninguna caja con dos turnos abiertos. Debe devolver 0 filas.
SELECT `accountId`, COUNT(*) AS turnos_abiertos
FROM `Shift`
WHERE `status` = 'OPEN'
GROUP BY `accountId`
HAVING COUNT(*) > 1;

-- (c) Informativo: turno abierto al momento de desplegar (pasa a ser el turno compartido sin tocar datos).
SELECT `id`, `accountId`, `userId`, `openedAt`, `openingCash`
FROM `Shift`
WHERE `status` = 'OPEN';
