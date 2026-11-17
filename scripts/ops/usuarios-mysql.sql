-- OPS-04b (D-136) · Base y los dos usuarios de MySQL de la PC servidor.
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
