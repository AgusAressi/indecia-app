# F1.2 · Turno compartido de la caja menor y apertura con diferencia

> Estado: **aprobado por Agus el 07/11/2026, con ajustes**. Implementado; cierre en `review.md`.

> Requisitos: RF-CAJ-04, RF-CAJ-05 y M-14 (`docs/tp1/04-logica.md`), RT-29, más D-1, D-2 y D-3 (`docs/changes/2026-11-tp2-fase-0/dudas.md`). Rama nueva: `tp2/f1-2-turno-compartido`, que sale de `tp2/f1-1-redondeo` (no está mergeada).

## Contexto
Hoy el turno es **de una persona**:
- Se abre uno por caja **y** uno por persona: `treasury/store.ts:137`.
- Solo vende, cobra o devuelve efectivo quien lo abrió: `commerce/store.ts:37`, `commerce/corrections.ts:45`, `procurement/payments.ts:42`, `treasury/corrections.ts:18`.
- La apertura **se bloquea** si lo que se cuenta no coincide con el saldo (`treasury/store.ts:138`).

Con una sola caja física, mientras la vendedora tiene el turno la dueña no puede cobrar en efectivo. Además, una diferencia en el fondo frena la apertura.

El TP1 pide otra cosa:
- un solo turno abierto en la caja menor, donde vende cualquiera y queda registrado quién cobró;
- apertura con efectivo esperado, conteo y diferencia con motivo, sin bloquear;
- estado **en cierre**, en el que se rechaza el efectivo mientras alguien cuenta.

**Decisiones de Agus de este turno:**
- **Efectivo esperado al abrir** = saldo actual de la caja. Es el fondo que dejó el turno anterior más los movimientos auditados que haya hecho la administración entre turnos.
- **Sin turno abierto**, la administración puede mover efectivo de la caja menor: devolver un cobro, corregir un turno cerrado o pagar a un proveedor. El movimiento queda en la caja sin turno y el turno siguiente lo encuentra en el esperado. Si hay un turno abierto, va a ese turno. Si está **en cierre**, se rechaza.
- **En cierre:** cancela o confirma **quien empezó a contar o la administración**.

Ya está resuelto antes de esta funcionalidad:
- D-1 ya está en la tabla de `03` (v1.18).
- Que al confirmar el cierre se cierre la sesión (`08` §4.3, CP-SEG-05) queda para **F3.8**.

## Ajustes de Agus al aprobar
1. **`allowSellerDifferences`** es una opción de `prismaTreasuryStore(db, policy)`. Vale `true` por defecto, y `server.ts` no la pasa, así que hoy la vendedora puede registrar diferencias al **cerrar**. **La apertura no usa esa política:** quien abre, incluida la vendedora, siempre puede abrir registrando la diferencia con motivo. La política queda solo para el cierre, con el mismo nombre y comportamiento.
2. **El control antes de desplegar** suma una condición: que haya **una sola caja menor activa**.
3. **Orden de merge:** la rama sale de `tp2/f1-1-redondeo`. Se mergea en orden `tp2/fase-0` → `tp2/f1-1-redondeo` → `tp2/f1-2-turno-compartido`, y F1.2 nunca antes que F1.1.
4. En `dudas.md`, para F3.8: con turno compartido, al confirmar el cierre, ¿a quién se le cierra la sesión?

## 1. Contrato
Se mantienen las convenciones del prototipo (D-4): `idempotencyKey` va en el cuerpo y todo pasa por `runOperation`.

| Operación | Ruta | Roles | Cambio |
|---|---|---|---|
| Turno actual de la caja | `GET /cash/shifts/current` | V A S | Devuelve el turno **de la caja menor** (abierto o en cierre), no el del usuario. Si no hay turno, devuelve `{shift:null, expectedOpeningCash}` para mostrar el esperado en la apertura. |
| Abrir | `POST /cash/shifts` | V A S | Agrega `openingDifferenceReason?`, obligatorio si lo contado ≠ esperado. Ya no responde `OPENING_CASH_MISMATCH`. Responde 409 `SHIFT_ALREADY_OPEN` si la caja ya tiene un turno abierto o en cierre, sea de quien sea. |
| Empezar cierre | `POST /cash/shifts/:id/closing` (**nueva**) | V A S | Pasa de abierto a **en cierre**. Registra quién y cuándo. |
| Cancelar cierre | `POST /cash/shifts/:id/closing/cancel` (**nueva**) | quien lo empezó, A, S | Vuelve de en cierre a abierto. Un tercero que no sea administración recibe 403 `CLOSING_NOT_OWNED`. |
| Confirmar cierre | `POST /cash/shifts/:id/close` (cuerpo igual) | quien empezó, A, S | **Solo desde en cierre**; si no, 409 `SHIFT_NOT_CLOSING`. Registra quién cerró (`closedById`). Ya no exige motivo cuando cierra otra persona: D-3 dice "cierra quien termina su turno". El motivo sigue siendo obligatorio si hay diferencia. El traslado a caja mayor sigue siendo solo de administración. |
| Vender / cobrar | `POST /sales`, `POST /payments` (cuerpo igual, `shiftId`) | V A S | El servidor valida que `shiftId` sea el turno abierto o en cierre de la caja, **sin mirar quién lo abrió**. Con el turno en cierre, un componente en efectivo da 409 `SHIFT_CLOSING` ("La caja está cerrando…"); tarjeta, QR, transferencia y cuenta corriente se aceptan. |
| Devolver cobro en efectivo | `POST /payments/:id/reverse` (`shiftId` pasa a opcional) | A S | Usa el turno abierto de la caja, o ninguno si no hay. Si está en cierre, 409. |
| Corregir turno cerrado | `POST /cash/shifts/:id/corrections` (`shiftId` pasa a opcional) | A S | Igual que la devolución. |
| Pago a proveedor desde la caja menor | `procurement/payments.ts` | A S | Igual que la devolución. |
| Traslados y ajustes | `/cash/transfers`, `/cash/shifts/:id/adjustments` | A S | Si el turno está en cierre, 409. Hoy el traslado busca solo turnos abiertos: hay que sumar el estado en cierre. |

**Permisos (`08` §4.2):** "Abrir y cerrar su turno" ✔ V A S; "Corregir turno confirmado, retiro a caja mayor" solo A S. Se reutilizan `shifts.open.own` / `shifts.close.own`, sin permisos nuevos. La vendedora sigue sin editar un turno confirmado (`SHIFT_CLOSED`). No ve saldos de otras cuentas, solo el efectivo esperado del turno de la caja, que es "su turno" (`06` §4.3).

**DTO del turno:** suma `openedBy` (id y nombre), `status` en `OPEN|CLOSING|CONFIRMED`, `expectedOpeningCash`, `openingDifference`, `closingStartedBy` / `closingStartedAt` y `closedBy`.

## 2. Migración de datos (aditiva y reversible)
`apps/api/prisma/migrations/2026110X0001_shared_shift/` (`datos-migraciones`):
- `ShiftStatus` suma `CLOSING`: `ALTER TABLE Shift MODIFY status ENUM('OPEN','CLOSING','CONFIRMED')`.
- `Shift` suma:
  - `expectedOpeningCash DECIMAL(18,2) NULL` (fondo_esperado);
  - `openingDifferenceReason VARCHAR(255) NULL`;
  - `closingStartedAt DATETIME(6) NULL`;
  - `closingStartedById`, FK User, NULL;
  - `closedById`, FK User, NULL.

  `openingCash` sigue siendo el fondo **contado** (fondo_contado de `05`).
- `AccountMovement` suma `authorId`, FK User, NULL. Así queda "quién cobró" (`05`: "autor de cada movimiento de cuenta"). Es NULL en los registros viejos y siempre se completa en los nuevos.
- **Turnos que ya existen:**
  - Hoy `openShift` ya impide dos turnos abiertos en la misma caja (`store.ts:137`). Por eso el turno abierto al momento de desplegar **se vuelve el turno compartido sin tocar datos**.
  - Las columnas nuevas quedan en NULL para los turnos viejos. En ellos la DTO muestra el esperado de apertura igual al contado, porque en el prototipo tenían que coincidir.
  - No se reescribe ninguna fila.
- **Control antes de desplegar.** Es SQL de solo lectura que corre Agus en producción:
  ```sql
  SELECT accountId, COUNT(*) FROM Shift WHERE status='OPEN' GROUP BY accountId HAVING COUNT(*)>1;
  ```
  Tiene que devolver 0 filas.
- **Reversión** (`docs/changes/2026-11-turno-compartido/rollback.sql`, revisado y no ejecutado por agentes):
  1. Dejar sin turnos en cierre (cancelarlos desde la app).
  2. Volver al commit anterior.
  3. Sacar las FK y las columnas nuevas.
  4. Devolver el enum a `('OPEN','CONFIRMED')`.

  Las diferencias de apertura quedan como `CashAdjustment` con su movimiento, y el código viejo las lee bien porque suman al saldo.
- No hay índice único en la base para "un turno no confirmado por caja": MySQL necesitaría una columna generada que Prisma no modela. Lo garantiza el servicio con `lockAccounts` (`SELECT … FOR UPDATE` sobre la caja), igual que hoy.

## 3. Lógica (`backend`)
**`treasury/store.ts`:**
- **`openShift`:**
  - Bloquea la caja. Si hay un turno abierto o en cierre en la caja, devuelve 409.
  - `expected = accountBalance(caja)`.
  - Si lo contado ≠ esperado:
    - pide el motivo (`validReason`);
    - aplica la política `allowSellerDifferences`, la misma que en el cierre;
    - crea un `CashAdjustment` por la diferencia, con `shiftId` = el turno nuevo;
    - crea su `AccountMovement` **sin `shiftId`**, para que `expectedFor` = contado + movimientos del turno no lo cuente dos veces;
    - originKey `…:opening-difference` y auditoría `cash.shift.opening_difference`.
  - Guarda `expectedOpeningCash` y `openingDifferenceReason`.
- **`startClosing` / `cancelClosing`** (nuevas): bloquean el turno, validan el estado, registran quién y cuándo, y auditan `cash.shift.closing_started` / `cash.shift.closing_cancelled`.
- **`closeShift`:**
  - Exige el estado en cierre y que lo confirme quien lo empezó o administración.
  - Saca la regla `userId !== actor`.
  - Guarda `closedById`.
  - El resto se mantiene: diferencia con motivo, traslado solo de administración y fondo retenido.
- **`currentShift`** devuelve el turno de la caja menor, no el del usuario. Si hay más de un turno abierto o en cierre entre las cajas menores, 409 `AMBIGUOUS_OPEN_SHIFT`, como ya pasa hoy.
- **`shifts`:** la vendedora ve los turnos que abrió o cerró y el turno actual de la caja.

**Helper compartido `cashShiftFor(tx, accountId, {allowClosing, requireShift})`** en `treasury/operation.ts`. Reemplaza los cuatro chequeos de "turno propio":
- bloquea el turno abierto o en cierre de la caja;
- con el turno en cierre rechaza el efectivo (`SHIFT_CLOSING`);
- según el caso, exige que haya turno (ventas y cobros) o acepta `null` (operaciones de administración, por la decisión de Agus).

Dónde se usa:
- `commerce/store.ts`: `lockShift` y `paymentAccounts`. Si hay efectivo y el turno está en cierre, 409.
- `commerce/corrections.ts`: `reversePayment`.
- `treasury/corrections.ts`: `correctClosedShift`.
- `procurement/payments.ts`: `ownCashShift`.
- `treasury/store.ts`: `transfer` / `adjustment`.

**Autor:** cada `accountMovement.create` nuevo graba `authorId = ctx.actor.id`. Aplica en cobro, devolución, traslado, ajuste, diferencias, corrección y pago a proveedor. `Sale.sellerId` y `PaymentReceipt.authorId` ya registran al actor, no al dueño del turno.

**Orden de bloqueos (sin cambios):** cuentas → turno → cliente → SKUs → cobrables. Dos cobros a la vez en el mismo turno se serializan con el `FOR UPDATE` del turno. Una venta en efectivo contra "empezar cierre" también se serializa: o la venta entra antes y suma al esperado, o se rechaza.

## 4. Pantallas (`frontend`, según `07` y `DESIGN.md`)
- **`Treasury.tsx`:**
  - **Sin turno:** formulario de apertura con "Efectivo esperado $X (fondo que dejó el turno anterior)" y "Efectivo contado". Si difieren, muestra la diferencia y pide el motivo.
  - **Turno abierto:** "Abierto por {nombre} a las {hora}", efectivo esperado y botón "Empezar cierre".
  - **En cierre:** aviso "La caja está cerrando: no se aceptan cobros en efectivo". El formulario de conteo actual (contado, fondo que queda, traslado solo para administración, motivo) más "Cancelar cierre" y "Confirmar cierre". Esos botones se muestran solo a quien empezó o a administración.
- **`Commerce.tsx`:**
  - El contexto toma el turno de la caja.
  - En cierre muestra un aviso y deshabilita "Efectivo" en `PaymentEditor`.
  - Cambian los textos "Necesitás tu turno abierto": la caja se abre en "Caja y turnos".
- **`Procurement.tsx`:** usa el turno de la caja si hay uno; sin turno, el pago en efectivo de administración se permite.
- **`api.ts`:** mensajes para `SHIFT_CLOSING`, `SHIFT_NOT_CLOSING`, `CLOSING_NOT_OWNED` y `SHIFT_ALREADY_OPEN`.

## 5. Tests (`qa-ux`, a partir de los CA)
**Unitarios con fixtures falsos** (`treasury.test.ts`, `sale-registration.test.ts`, `procurement-payments.test.ts`; se actualizan los que daban por hecho el turno propio):
- Vender en el turno de otra persona funciona y el actor queda como autor.
- Con el turno en cierre: efectivo → 409 `SHIFT_CLOSING`; débito → 200.
- Apertura con diferencia sin motivo → 400; con motivo → abre y crea el ajuste.
- Confirmar sin haber empezado el cierre → 409. Cancelar el cierre de otra persona siendo vendedora → 403; siendo administración → 200.

**Integración con MySQL**, `scripts/verify-shared-shift.mjs` (nuevo; se suma a CI con la misma base desechable):
1. **CA-CAJ-04:** la vendedora abre y la dueña (ADMIN) vende $2.000 en efectivo en ese turno → 200. `Sale.sellerId`, `PaymentReceipt.authorId` y `AccountMovement.authorId` = dueña; `Shift.userId` = vendedora; el esperado del turno sube $2.000.
2. **CA-CAJ-05:** el turno anterior dejó $10.000 y la vendedora cuenta $9.900.
   - Sin motivo → 400.
   - Con motivo → abre, con `expectedOpeningCash` 10.000, `openingCash` 9.900, `CashAdjustment` −100 y saldo de la caja 9.900. El esperado del turno arranca en 9.900.
3. **RT-29:**
   - Empezar cierre.
   - Una venta en efectivo → 409 `SHIFT_CLOSING`; con débito → 200 (queda pendiente en Payway).
   - Cancelar → abierto, y el efectivo vuelve a entrar.
   - Empezar de nuevo y confirmar.
4. **Quién puede:**
   - Otra vendedora cancela o confirma el cierre que empezó la dueña → 403.
   - La administración cancela el de la vendedora → 200.
   - Confirmar sin empezar el cierre → 409.
5. **RNF-03:** la vendedora y la dueña cobran en efectivo **a la vez** (`Promise.all`, 10 pares). Todas las operaciones confirman, no se pierden movimientos y el esperado es igual a la suma.
   - Carrera entre "empezar cierre" y una venta en efectivo: o la venta queda en el esperado o se rechaza; nunca entra después del inicio del cierre.
6. **Sin turno (decisión de Agus):** con la caja cerrada, la administración devuelve un cobro en efectivo. El movimiento queda sin turno y la apertura siguiente lo tiene en el esperado.
7. **RF-CAJ-02 y RF-CAJ-03:** la vendedora no traslada a caja mayor (403) ni corrige un turno confirmado (403). Con el turno en cierre, un traslado de administración → 409.
8. **Idempotencia:** reintentar abrir, empezar cierre, cancelar o confirmar con la misma clave devuelve lo mismo, sin duplicados.

`scripts/verify-cash-commerce.mjs` se ajusta: el cierre pasa a dos pasos, y la prueba del navegador ("Confirmar cierre") también.

## 6. Verificación
- Corro con Node 24 (solo en mi shell) `npm run typecheck`, `npm test`, `npm run build` y `npm run db:validate`.
- **MySQL desechable**, como en F1.1:
  - contenedor `indecia-flow-f12` en `127.0.0.1:3317` con credenciales de prueba;
  - `DATABASE_URL` solo en la línea de comandos;
  - `db:migrate` y después `verify-cash-commerce.mjs`, `verify-shared-shift.mjs` y los tests MySQL;
  - al terminar, `docker rm -f`;
  - nunca contra `indecia_dev`, nunca leyendo `.env`.
- **Migración:**
  - aplicar sobre una base que ya tiene un turno abierto del prototipo, creado con el código anterior en el contenedor desechable, y comprobar que sigue operable como turno compartido;
  - probar el `rollback.sql` en el mismo contenedor.
- **Navegador** (panel de la app):
  - API y web locales contra el contenedor desechable, con usuarios ficticios creados por el script (contraseña generada, no se muestra);
  - recorrer abrir con diferencia → venta de la dueña en el turno de la vendedora → empezar cierre (efectivo deshabilitado) → cancelar → confirmar;
  - en celular y en escritorio.

## 7. Revisión y cierre
- `revisor` y `seguridad`: toca dinero y permisos.
- `docs/changes/2026-11-turno-compartido/` con `plan.md` (al empezar), `review.md` y `rollback.sql`.
- `PLAN_IMPLEMENTACION`: TUR-01 y F1.2 → Terminado.
- En `dudas.md`, "Pendiente de llevar al diseño":
  - `06` §4: rutas de empezar y cancelar cierre, y `shiftId` opcional en las correcciones de administración;
  - `08` §4.2: "cancelar o confirmar un cierre ajeno: A S".
- Commit propuesto (sin push): `feat(caja): turno compartido de la caja menor con apertura y cierre en dos pasos (RF-CAJ-04/05)`.

**Orden de agentes (CLAUDE.md):** `datos-migraciones` → `backend` y tests unitarios → `frontend` → `qa-ux` (script MySQL y usabilidad del mostrador) → `revisor` y `seguridad` → `documentador`. Yo orquesto, verifico cada etapa y te muestro el resultado antes de commitear.
