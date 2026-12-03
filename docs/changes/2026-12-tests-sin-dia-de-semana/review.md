# Tests que venden, sin depender del día de la semana · review

> Cambio chico · 03/12/2026 · Rama `tp2/tests-sin-dia-de-semana`. Lo pidió Agus el 03/12/2026, cuando el CI del #78
> falló un jueves en `customers-integration`.

## Qué pasaba
La migración `202611080004_discounts_parameters` siembra las reglas de descuento por medio de pago: 5 % los jueves y
viernes, y 10 % los miércoles desde $30.000 (D-5, D-40). `customers-db` y `anonymize-db` venden un producto de $10.000
con la fecha de hoy y pagan $10.000 en efectivo: el jueves y el viernes el total baja a $9.500 y la venta da
`OVERPAYMENT`. Con el código de `main` fallaba igual: no era del #78. El #12 ya había arreglado `verify-shared-shift` y
`verify-abm`, cada uno con su propio `updateMany`.

## Qué cambió
- **Ayudante compartido** `disablePaymentMethodDiscountRules` (`apps/api/test/support/discount-rules.ts`): apaga todas
  las reglas activas y devuelve una función que vuelve a encender exactamente esas. Sirve con el `PrismaClient` y con el
  `tx` de una transacción.
- **Lo usan todas las pruebas que venden con la fecha de hoy:**
  - `customers-db`, `stock` y `write-offs`, dentro de su transacción que se revierte;
  - `anonymize-db`, en las dos pruebas; la segunda confirma datos y las vuelve a encender al final;
  - `verify-abm` y `verify-shared-shift`, que reemplazan su `updateMany` por el ayudante.
- **Las que fijan la fecha:**
  - `ticket-db` vende el 01/01/2000, sin efectivo;
  - `verify-cash-commerce` vende el miércoles, jueves y lunes de hace una o dos semanas y deja explícitas, por la API,
    las reglas que espera. Cambios:
    - tolera una regla extra: la semilla son las dos primeras (se sigue controlando exacta) y al empezar se apagan todas
      las activas, no solo la semilla;
    - la venta con descuento manual y las de F1.5 (anular una venta pagada) llevan la fecha de hoy: ahora corren sin
      reglas, con el ayudante. Antes pasaban cualquier día porque sus controles eran relativos al total cotizado, pero no
      cumplían la regla nueva (observación del `revisor`).
- **Las que no venden:** `sales-history-db` (solo histórico), `opening-db`, `expiry-db`, `daily-review`,
  `receipts-seller`, `verify-auth`, `verify-procurement` y los dos `verify-*-browser`.
- **La regla**, en `CLAUDE.md` y en `.claude/agents/revisor.md`: "Ningún test que venda puede depender del día de la
  semana: usa el ayudante o fija la fecha". El `revisor` lo controla.

## Verificación (Node 24)
- `npm run typecheck`, `npm test` (246 pasan y 12 se omiten, 212 y 58) y `npm run build`: pasan.
- **Con una regla de 5 % todos los días** (`weekdayMask` 127) cargada después de migrar, como en el #12. Cubre el
  jueves y el viernes, y también el miércoles, porque toda venta en efectivo queda con descuento:
  - pasan `customers-db` + `anonymize-db`, `stock` + `write-offs`, `ticket-db`, `sales-history-db`, `opening-db`,
    `expiry-db`, `daily-review` y `receipts-seller`;
  - pasan los cinco `verify-*`: `auth`, `abm`, `cash-commerce`, `procurement` y `shared-shift`.
- **Antes del arreglo,** con la regla o un jueves, `customers-db` y `anonymize-db` fallan con `OVERPAYMENT`.
- **`revisor`:** sin bloqueantes. Aplicado:
  - la venta manual y F1.5 de `verify-cash-commerce` sin reglas;
  - en `anonymize-db`, la desconexión aunque falle volver a encender las reglas;
  - en el ayudante, la nota de que los `*-db` se corren de a uno contra la misma base (`--test-concurrency=1`), porque
    el `updateMany` deja bloqueadas las filas de reglas hasta el final de la transacción;
  - el mismo texto de la regla en `CLAUDE.md` y en el `revisor` ("o fija la fecha y deja explícitas las reglas que
    espera"), y la cita correcta: D-5 y D-41 (el día de la fecha del comprobante), no D-40.

  No aplicado: controlar que la migración siembre exactamente dos reglas. Habría que distinguir la semilla por
  `createdById` nulo, y la regla de la comprobación también se carga por SQL con ese campo nulo.
- **Nota:** `ticket-db` necesita que la base ya tenga los roles. En una base recién migrada, sin ellos, falla antes de
  vender, sin relación con este cambio. Se corrió con los roles cargados.
