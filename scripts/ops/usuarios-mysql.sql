-- OPS-04b (D-136) · Base y los usuarios de MySQL de la PC servidor (el del respaldo, al final, va aparte: D-146).
-- Se corre UNA vez, como root, en el cliente `mysql` de la PC servidor (la guía explica cómo).
-- Las contraseñas NO están acá: reemplazá <CLAVE_APP> y <CLAVE_MIGRACIONES> al pegarlo, con claves largas generadas por
-- tu gestor de contraseñas. No guardes este archivo con las claves puestas.

CREATE DATABASE IF NOT EXISTS indecia CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- La app (va en apps\api\.env): solo datos. No puede crear, cambiar ni borrar tablas.
CREATE USER 'indecia_app'@'localhost' IDENTIFIED BY '<CLAVE_APP>';
GRANT SELECT, INSERT, UPDATE, DELETE ON indecia.* TO 'indecia_app'@'localhost';

-- Las migraciones (solo el script de instalación; su clave no se guarda en la PC): estructura y datos.
CREATE USER 'indecia_migrate'@'localhost' IDENTIFIED BY '<CLAVE_MIGRACIONES>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON indecia.* TO 'indecia_migrate'@'localhost';

-- Comprobación: cada uno con lo suyo, nada más.
SHOW GRANTS FOR 'indecia_app'@'localhost';
SHOW GRANTS FOR 'indecia_migrate'@'localhost';

-- ---------------------------------------------------------------------------------------------------------------------
-- Respaldo cifrado (D-146) · El usuario del respaldo nocturno (scripts/ops/respaldo.mjs; guía del respaldo, paso 2).
-- Se corre aparte, como root, DESPUÉS de las migraciones (el GRANT sobre ScheduledRun necesita que la tabla exista).
-- Reemplazá <CLAVE_RESPALDO> al pegarlo, con una clave larga y nueva de tu gestor; va también en el [client] de
-- C:\Indecia-respaldo\secreto\mysql.cnf.
--
-- Solo lectura para el volcado: SELECT, SHOW VIEW y TRIGGER. Sin LOCK TABLES, PROCESS ni RELOAD: --single-transaction y
-- --no-tablespaces no los necesitan (si MySQL pidiera FLUSH_TABLES en la prueba, se agrega solo ese).
-- EXCEPCIÓN al principio 3 de `08` (permisos mínimos, D-146): INSERT y UPDATE en ScheduledRun, solo para anotar el
-- resultado de cada respaldo (job BACKUP), que es lo que lee la app para avisar a A y S. Riesgo aceptado: con este usuario
-- se puede anotar un "OK" falso, pero para eso ya hace falta tener acceso a la PC servidor.
CREATE USER 'indecia_backup'@'localhost' IDENTIFIED BY '<CLAVE_RESPALDO>';
GRANT SELECT, SHOW VIEW, TRIGGER ON indecia.* TO 'indecia_backup'@'localhost';
GRANT INSERT, UPDATE ON indecia.ScheduledRun TO 'indecia_backup'@'localhost';

-- Comprobación: solo SELECT, SHOW VIEW y TRIGGER sobre indecia, e INSERT y UPDATE sobre ScheduledRun.
SHOW GRANTS FOR 'indecia_backup'@'localhost';
