# Test de la semilla de descuentos y ticket-db autónomo · review

> Cambio chico · 03/12/2026 · Rama `tp2/test-semilla-y-ticket-db`. Lo pidió Agus el 03/12/2026, después del #79.

## Qué cambió
- **`apps/api/test/migrations-db.test.ts`** (nuevo, `MIGRATIONS_DB_TEST=1`). Sobre una base vacía con todas las
  migraciones aplicadas controla:
  - que estén aplicadas, terminadas y sin revertir todas las carpetas de `prisma/migrations`, y solo ellas;
  - que la base no tenga usuarios;
  - que haya **exactamente dos** reglas de descuento por medio de pago, las de la migración `202611080004`:
    - jueves y viernes (máscara 48), 5 %, mínimo $0;
    - miércoles (máscara 8), 10 %, mínimo $30.000.

    Las dos activas y sin autor.

  Reemplaza el control exacto que `verify-cash-commerce` dejó de hacer en el #79, cuando pasó a tolerar una regla extra.
  Ese script ahora apunta a este test en un comentario.
- **`ticket-db`** crea su rol con `upsert` dentro de la transacción que se revierte. Antes esperaba que otro test o un
  script ya hubiera creado los roles, y en una base recién migrada fallaba antes de vender. No necesita nada más.
- **CI, job `migration-integration`** (base vacía + `npm run db:migrate`): corre `migrations-db`, después `ticket-db` y
  después `opening-db`. **Desvío menor:** `ticket-db` no corría en el CI; sumarlo ahí deja comprobado de forma
  permanente que corre solo sobre una base recién migrada.

## Verificación (Node 24)
- `npm test`: pasa (247 pasan y 13 se omiten, 212 y 58).
- **`migrations-db`:** pasa en una base recién migrada y **falla** si se agrega una tercera regla.
- **`ticket-db`:** pasa solo, sobre una base recién migrada.
- **La secuencia del job** (`migrations-db` → `ticket-db` → `opening-db`) pasa en la misma base. `ticket-db` revierte
  todo, así que `opening-db` sigue encontrando la base vacía.

## Revisión
- **`revisor`:** sin bloqueantes. Repitió la secuencia del job en una base propia y confirmó que, después de
  `ticket-db`, no queda ninguna fila (roles, usuarios, ventas, auditoría, depósito) y el correlativo sigue en 0.
  Aplicado:
  - las migraciones se comparan ordenadas en JS de los dos lados (la intercalación de MySQL pone el guion bajo antes que
    los dígitos, y el repo mezcla nombres de 12 y de 14 dígitos);
  - el porcentaje se compara con los 6 decimales de la columna (con 2, una semilla de 5,004 % pasaba), y se suma
    `updatedById` nulo;
  - `ticket-db` usa el mismo control de base que el resto (nunca `indecia_dev`) y un comentario explica por qué ninguna
    regla por medio de pago le aplica.
- **Ojo:** `migrations-db` tiene que correr primero en el job, porque exige una base sin usuarios.
