-- F3.1 PR A · Control previo al despliegue (SOLO LECTURA). Lo corre Agus contra la base real, en la PC del local, con
-- la base seleccionada, antes de aplicar la migración 202611280001_f3_1_customers. Ningún agente lo ejecuta contra
-- producción. Solo SELECT, sin tablas temporales, y solo devuelve CANTIDADES: nunca un documento, un nombre ni un id.
--
-- M4 de `seguridad`: la sesión queda de solo lectura también para el motor (cualquier escritura da error).
-- Si la base real todavía no tiene personas (primera instalación), este control da 0: el que cuenta es el del
-- archivo aprobado, `npm run people:preview <archivo>` (campo `repeatedDocumentGroups`, solo la cantidad).
--
-- Normalización (la misma de la migración y de `normalizeDocumentKey` en la API): se descarta todo lo que no sea
-- A-Z, a-z o 0-9 ASCII (acentos y ñ incluidos), se pasa a mayúsculas y, si no queda nada, NULL.
--   NULLIF(UPPER(REGEXP_REPLACE(`document`, '[^A-Za-z0-9]', '', 1, 0, 'c')), '')
--
-- Qué tiene que dar para seguir: (b) y (c) en 0. Si no, resolver los repetidos desde la ficha (corregir o unir) y
-- volver a correr este archivo. La migración falla a propósito en el índice único si quedan repetidos.
SET SESSION TRANSACTION READ ONLY;
START TRANSACTION READ ONLY;

-- (a) Informativo: personas con documento cargado (no nulo), en total y por tipo.
SELECT
  COUNT(*)                                                     AS personas_con_documento,
  SUM(c.`id` IS NOT NULL)                                      AS de_ellas_clientes,
  SUM(s.`id` IS NOT NULL)                                      AS de_ellas_proveedores,
  SUM(p.`deletedAt` IS NOT NULL)                               AS de_ellas_borradas
FROM `Person` p
LEFT JOIN `Customer` c ON c.`personId` = p.`id`
LEFT JOIN `Supplier` s ON s.`personId` = p.`id`
WHERE p.`document` IS NOT NULL;

-- (b) Documentos repetidos después de normalizar. Debe dar 0 en las dos columnas.
SELECT
  COUNT(*)              AS grupos_repetidos,
  COALESCE(SUM(n), 0)   AS personas_en_grupos_repetidos
FROM (
  SELECT k, COUNT(*) AS n
  FROM (
    SELECT NULLIF(UPPER(REGEXP_REPLACE(`document`, '[^A-Za-z0-9]', '', 1, 0, 'c')), '') AS k
    FROM `Person`
    WHERE `document` IS NOT NULL
  ) normalized
  WHERE k IS NOT NULL
  GROUP BY k
  HAVING COUNT(*) > 1
) g;

-- (c) Desglose de las personas de (b): cuántas son clientes, proveedores y borradas lógicamente (`deletedAt`).
--     Una persona puede ser cliente y proveedor a la vez: las columnas no se suman. Debe dar 0.
SELECT
  COUNT(*)                                 AS personas_afectadas,
  COALESCE(SUM(c.`id` IS NOT NULL), 0)     AS clientes,
  COALESCE(SUM(s.`id` IS NOT NULL), 0)     AS proveedores,
  COALESCE(SUM(p.`deletedAt` IS NOT NULL), 0) AS borradas
FROM (
  SELECT `id`, `deletedAt`, NULLIF(UPPER(REGEXP_REPLACE(`document`, '[^A-Za-z0-9]', '', 1, 0, 'c')), '') AS k
  FROM `Person`
  WHERE `document` IS NOT NULL
) p
JOIN (
  SELECT k
  FROM (
    SELECT NULLIF(UPPER(REGEXP_REPLACE(`document`, '[^A-Za-z0-9]', '', 1, 0, 'c')), '') AS k
    FROM `Person`
    WHERE `document` IS NOT NULL
  ) normalized
  WHERE k IS NOT NULL
  GROUP BY k
  HAVING COUNT(*) > 1
) dup ON dup.k = p.k
LEFT JOIN `Customer` c ON c.`personId` = p.`id`
LEFT JOIN `Supplier` s ON s.`personId` = p.`id`;

-- (d) Informativo: documentos cargados que quedan vacíos al normalizar (por ejemplo "", "-" o solo símbolos o letras
--     no ASCII). Quedan con `documentKey` NULL: no bloquean, pero conviene revisarlos.
--     También: claves que son solo ceros ("0", "00", "0-0"...), que suelen ser "sin documento" cargado a mano.
SELECT
  SUM(NULLIF(UPPER(REGEXP_REPLACE(`document`, '[^A-Za-z0-9]', '', 1, 0, 'c')), '') IS NULL)   AS quedan_vacios,
  SUM(REGEXP_LIKE(`document`, '[^\\x00-\\x7F]', 'c'))                                         AS con_caracteres_no_ascii,
  SUM(REGEXP_LIKE(REGEXP_REPLACE(`document`, '[^A-Za-z0-9]', '', 1, 0, 'c'), '^0+$', 'c'))     AS solo_ceros
FROM `Person`
WHERE `document` IS NOT NULL;

COMMIT;

-- ============================================================================================================
-- Control POSTERIOR: va comentado porque antes de migrar la columna `documentKey` no existe. Después de
-- `prisma migrate deploy`, copiar y correr el SELECT de abajo. `con_document_key` y `con_documento_normalizable`
-- tienen que ser iguales y `distintas_mal_calculadas` tiene que dar 0.

/*
SELECT
  SUM(`documentKey` IS NOT NULL)                                                                         AS con_document_key,
  SUM(NULLIF(UPPER(REGEXP_REPLACE(`document`, '[^A-Za-z0-9]', '', 1, 0, 'c')), '') IS NOT NULL)          AS con_documento_normalizable,
  SUM(NOT (CAST(`documentKey` AS BINARY)
           <=> CAST(NULLIF(UPPER(REGEXP_REPLACE(`document`, '[^A-Za-z0-9]', '', 1, 0, 'c')), '') AS BINARY)))   AS distintas_mal_calculadas
FROM `Person`;
*/

