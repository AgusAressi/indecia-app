# F2.2 · Recepción según el TP1, también para la vendedora · Review

> Rama `tp2/f2-2-recepcion`. Plan aprobado por Agus el 13/11/2026 (`plan.md`). Decisiones D-89 a D-94 de
> `changes/2026-11-tp2-fase-0/dudas.md`.

## Qué se hizo
**Permisos:**
- `receipts.write`: vendedora, administración y superadmin;
- `receipts.cost`: solo administración y superadmin.

El resto de compras sigue con `procurement.manage`.

**Migración aditiva `202611130002_lot_reception`:**
- `Lot.receivedOn` y `Lot.internalCode`, único;
- un CHECK sobre `Lot.origin` (`RECEIPT`, `OPENING`);
- completa los lotes de recepción que ya existen.

**Recepción (`procurement/receipts.ts`):**
- **Fecha por renglón, según el tipo de F2.1:**
  - falta en un producto corto o normal: `EXPIRY_REQUIRED`;
  - es anterior a hoy, en la fecha del local: `EXPIRY_PAST`;
  - una fecha igual a hoy se acepta.
- **Lote interno:** `INT-AAAAMMDD-NNNNNN` cuando el envase no trae código.
- **Costo:** opcional para A y S y pendiente si falta (D-89).
- **La vendedora no puede mandar costo ni documento:** se rechaza en la ruta y otra vez dentro de la transacción, con el rol de la base.
- **Remito:** obligatorio, con "Vino sin remito" que lo deja nulo (D-93).

**Rutas:**
- `GET /procurement/suppliers/options`: solo id y nombre;
- `GET /procurement/receipts/mine`: lo de hoy de la persona; para la vendedora, sin costos (D-90);
- `PATCH /procurement/receipts/:id/lines/:lineId/cost`: A y S, solo si el costo está vacío (D-14);
- el filtro `pendingCost` en el listado de A y S.

La vendedora recibe un DTO armado con lista blanca de campos (`sellerReceiptDto`).

**Web:**
- **"Recibir mercadería":** para los tres roles, usable en celular.
- **Compras (A y S):** "Costo pendiente", el filtro y el botón "Cargar costo".
- **El formulario viejo de recepción de Compras** se reemplazó por la pantalla nueva.

## Desvíos y por qué
- **Motivo precargado** "Recepción de mercadería", editable. El endpoint lo exige y escribirlo en cada recepción frena el trabajo en el depósito. Si Agus prefiere el campo vacío, se cambia `DEFAULT_REASON`.
- **Reemplazo del formulario de Compras:** así no hay dos formularios con reglas distintas. El vínculo con la factura se sigue haciendo después, desde el listado.
- **Texto del prototipo:** se sacó el "costo pendiente" que el prototipo le mostraba a la vendedora (RN-COM-04: ningún texto de costo).
- **Productos "no vence":** el lote y la fecha quedan habilitados y opcionales, porque la API guarda la fecha si viene.
- **`verify-procurement.mjs`:**
  - una aserción vieja esperaba un lote de recepción sin fecha en un producto normal, que RF-VTO-02 ahora prohíbe. Se cambió por el lote interno con fecha de recepción;
  - se sumó un bloque de la vendedora y del costo pendiente. Al final se anula la recepción de prueba, para que los controles de stock de más abajo sigan midiendo lo mismo.
- **El doble de `procurement-receipts.test.ts`** usa un producto "no vence", que es el caso en que la fecha puede faltar (CA-VTO-02b).

## Verificación (Node 24, MySQL de prueba `indecia-test-db`)
- **`npm run typecheck`:** OK.
- **`npm test`:** API 147 pasan y 5 se saltean porque piden MySQL; web 98 de 98.
- **`npm run build`:** OK.
- **Los cinco `verify-*.mjs`:** pasan contra bases recién reseteadas.
- **`RECEIPT_DB_TEST=1` y `EXPIRY_DB_TEST=1`:** 7 de 7. Cubren:
  - CA-COM-08;
  - CA-VTO-02a y c;
  - el lote interno;
  - sin remito dos veces el mismo día;
  - el costo pendiente: idempotente, una sola vez, 403 para la vendedora y auditado;
  - que nada quede a medias.
- **`prisma migrate diff`:** vacío.
- **Migración sobre lotes que ya existen:** completa `receivedOn` y genera `INT-…` solo si falta el código del proveedor.
- **Navegador, con datos ficticios** (capturas en `capturas/`):
  - **la vendedora, en celular:** la pantalla bloquea el renglón sin fecha, confirma "Vino sin remito" con lote interno y muestra "Lo que registraste hoy" sin ningún texto de costo;
  - **la dueña, en escritorio:** usa el filtro de costo pendiente, carga el costo con motivo y el stock no cambia;
  - **en la base:** el costo quedó en 850,50 y están las auditorías `receipt.created` (sin costo, con `pendingCostLines`) y `receipt.cost.set`.

## Pendientes que no son de este PR
- **D-92:** corregir un costo ya cargado, un cambio chico antes de la tanda 2.
- **Para Mati:**
  - `05` `LOTE.origen` como texto con CHECK (D-91);
  - `06` §4.2: las rutas nuevas y "hoy solo A S" deja de valer;
  - `08` §4.2: la fila de recepciones para la vendedora.
- **Próximo PR de docs:** MIG-11 y el calendario, porque las recepciones se cargan en los dos sistemas durante la convivencia (D-94).

## Revisión
**`seguridad`: aprobado, sin bloqueantes.** Dejó dos observaciones bajas, que quedaron como preguntas para Agus:
- **D-95:** la vendedora puede poner cualquier fecha de recepción pasada;
- **D-96:** una recepción "Vino sin remito" se puede duplicar si la pantalla pierde la clave del reintento.

**`revisor`: aprobado con observaciones, sin bloqueantes.**
- **Corregido:**
  - el comentario del `-03:00` fijo en `localDayBounds`;
  - el P2002 se traduce a "remito repetido" solo si no viene de `Lot.internalCode`;
  - para la vendedora, `/mine` ni siquiera lee el costo ni el documento (`omit`), como prometía el plan;
  - un test de CA-VTO-02c en el cambio de día de Córdoba.
- **Preguntas para Agus:**
  1. El motivo precargado "Recepción de mercadería", ¿le sirve para auditar o es un trámite? La alternativa es que la API acepte la recepción sin motivo y lo pida solo en las correcciones.
  2. ¿La dueña quiere vincular la factura en el mismo paso de la recepción, o le alcanza con hacerlo después?
  3. ¿Quiere el costo anterior precargado al recibir? Toca M-10, que va en la tanda 2.
- **Docs para Mati:** ya anotadas en `dudas.md` (`05` `LOTE`, `06` §4.2 y `08` §4.2, líneas 208 y 212).

Después de las correcciones: typecheck OK, la API 148 tests, MySQL 7 de 7 y `verify-procurement` pasan.
