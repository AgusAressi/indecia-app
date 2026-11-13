# F2.1 · Tipo de vencimiento y umbrales · Review

> Rama `tp2/f2-1-tipos-vencimiento`. Plan aprobado por Agus el 13/11/2026 (`plan.md`). Decisiones D-85 a D-87 de
> `changes/2026-11-tp2-fase-0/dudas.md`.

## Qué se hizo
**Migración aditiva `202611130001_expiry_types`:**
- `Category.expiryType` y `Category.nearExpiryDays`;
- `Product.expiryType` y `Product.nearExpiryDays`, con CHECK de 1 a 365;
- los rubros arrancan en `NORMAL`;
- el parámetro `expiry.nearDays.default` arranca en 30.

No usa nombres de categorías.

**Lógica pura (`apps/api/src/inventory/expiry.ts`):**
- **`resolveExpiry`:** busca el tipo y el umbral en el producto, después en el subrubro, en el rubro y, al final, en el general (RN-VTO-02 y D-85).
  - Si el tipo que vale es "no vence", el umbral se ignora (D-87).
- **`dateStatus`:** calcula el estado de M-01 sin freezer, con la fecha del local.
  - El día del vencimiento todavía es "próximo a vencer".
  - Un lote sin fecha nunca da vencido.

**API (`apps/api/src/inventory/expiry-store.ts`):**
- **Rutas:**
  - `GET /catalog/categories`;
  - `PATCH /catalog/categories/:id/expiry`;
  - `PATCH /products/:id/expiry`.
- **Cómo escriben:** solo A y S (`inventory.manage`), con `runOperation` (rol leído de la base, idempotencia, una sola transacción) y `AuditEvent` con el motivo, el antes y el después.
- **Rubro sin tipo:** da 400 `EXPIRY_TYPE_REQUIRED` (D-85).
- **`GET /products`:** suma `expiry` con el valor que vale, también para la vendedora. No es un dato sensible.
- **Umbral general:** se suma a la lista cerrada de parámetros.

**Web:**
- pantalla "Vencimientos por categoría", solo para A y S;
- columna y botón "Vencimiento" en Productos; la vendedora ve el valor, pero no el botón;
- tarjeta del aviso general en "Descuentos y parámetros".

## Desvíos y por qué
- **Tarjeta del aviso general en "Descuentos y parámetros":** esa pantalla no lista los parámetros de forma genérica, así que el umbral no aparecía solo. Se agregó una tarjeta igual a la del tope de la vendedora.
- **`useAuditedChange` movido a `features/settings/`, sin cambios,** para usarlo en las tres pantallas.
- **El esquema de Fastify no valida el tipo de `expiryType` ni de `nearExpiryDays`.** Ajv convertía `0` en `null` a través del `anyOf` con null, así que esos campos los valida `expiryChanges`, en la ruta y en el store.
- **En la base de UI no reseteé:** apliqué la migración y sembré categorías ficticias. Los usuarios de prueba de esa base no se pueden volver a crear sin la contraseña de prueba guardada. Las cinco bases de los `verify-*.mjs` sí se resetearon.
- **El importador de productos** (`imports/products.ts`) crea rubros sin tipo. No lo toqué: es de una sola corrida y ya se aplicó. Un rubro sin tipo resuelve a `NORMAL`.

## Verificación (Node 24, MySQL de prueba `indecia-test-db`)
- **`npm run typecheck`:** OK.
- **`npm test`:**
  - API: 146 tests, 142 pasan y 4 se saltean porque piden MySQL;
  - web: 84 de 84.
- **`npm run build`:** OK.
- **`verify-auth`, `verify-cash-commerce`, `verify-shared-shift`, `verify-abm`, `verify-procurement`:** pasan contra bases recién reseteadas.
- **`EXPIRY_DB_TEST=1 test/expiry-db.test.ts`:** pasa. Cubre:
  - la herencia;
  - la auditoría;
  - la idempotencia y el 409;
  - el rubro obligatorio;
  - "no vence";
  - el 404;
  - el 403 de la vendedora.
- **`prisma migrate diff`** entre la base migrada y el schema: vacío.
- **Navegador, con datos ficticios** (capturas en `capturas/`):
  - el rubro pasa a corto con 7 días y el subrubro y el producto lo heredan;
  - la excepción "No vence" del producto muestra "Aviso: no aplica";
  - la auditoría queda en la base con el motivo;
  - la vendedora, en celular, no tiene el menú ni el botón, ve la columna y recibe 403 de `/catalog/categories`;
  - la pantalla de administración funciona en celular, con la tabla que se desplaza de costado como en Productos.

## Revisión
`revisor`, una pasada: **con observaciones, sin bloqueantes en el código.**
- **Corregido:**
  - la auditoría del producto suma `productId`, porque el cambio es del producto aunque se pida por SKU;
  - el filtro estricto usa `Object.hasOwn` en lugar de `in`;
  - en Productos, los otros botones también se bloquean mientras queda pendiente un reintento de vencimiento.
- **Pregunta para Agus:** el importador de productos crea los rubros sin tipo. Hoy cae en `NORMAL` por defecto, y la base no exige el tipo en el rubro, porque no hay un CHECK.
  - ¿Alcanza con ese valor por defecto?
  - ¿O el importador crea los rubros en `NORMAL`? Eso lo haría `datos-migraciones`, en otro PR.
- **Nota:** el listado de categorías corta en 500; hoy hay unas 90.
- **Ya anotado:** `05` `CATEGORIA` y `06` §4.2, pendientes de Mati (en `dudas.md`).
