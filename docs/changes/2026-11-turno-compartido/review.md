# F1.2 · Turno compartido de la caja menor · Revisión de cierre

> 07/11/2026 · Rama `tp2/f1-2-turno-compartido`, que sale de `tp2/f1-1-redondeo` · RF-CAJ-04, RF-CAJ-05, M-14, RT-29. Plan en `plan.md`, con los ajustes de Agus.
> Agus revisó el resultado y aprobó el commit (sin push ni merge).

## Qué cambió
- **Un solo turno por caja.** El turno ahora es de la caja menor, no de la persona. Cualquier usuario vende y cobra en el turno abierto. Cada venta, cobro y movimiento de cuenta registra **quién lo hizo** (`AccountMovement.authorId`, que es nuevo), no el dueño del turno.
  - Se quitaron los 4 chequeos de "turno propio": ventas y cobros, devolución de cobro, corrección de turno cerrado y pago a proveedor.
- **Apertura.**
  - El efectivo esperado es el saldo de la caja: lo que dejó el turno anterior más los movimientos de la administración entre turnos.
  - Quien abre cuenta el efectivo. Si hay diferencia, se registra con motivo y **nunca se bloquea**, tampoco para la vendedora (`allowSellerDifferences` aplica solo al cierre).
  - La diferencia queda como `CashAdjustment` con su movimiento **sin turno**, para que el esperado del turno no la cuente dos veces.
  - Si el saldo cambió entre que se mostró y se confirmó, la apertura da 409 `OPENING_EXPECTED_CHANGED`.
- **Cierre en dos pasos (M-14).** Primero "empezar cierre" (estado en cierre), después "confirmar" o "cancelar".
  - En cierre se rechaza **todo** movimiento de efectivo de la caja: venta, cobro, devolución, traslado, ajuste, corrección y pago a proveedor. Tarjeta, QR, transferencia y cuenta corriente se aceptan (RT-29).
  - Confirma o cancela quien empezó el cierre o administración (decisión de Agus).
  - Se registra quién cerró (`closedById`). El traslado a caja mayor sigue siendo solo de administración.
- **Sin turno abierto (decisión de Agus).** La administración puede devolver cobros en efectivo, corregir turnos cerrados y pagar a proveedores desde la caja menor. El movimiento queda sin turno, con autor y auditoría, y la apertura siguiente lo encuentra en el esperado.
- **Pantallas.**
  - `Caja y turnos`: efectivo esperado, diferencia y motivo al abrir; "Abierto por"; "Empezar cierre", "Cancelar cierre" y "Confirmar cierre".
  - `Ventas`: aviso "caja en cierre" y efectivo deshabilitado.
  - `Compras`: ya no exige "tu turno".
- **Datos.** Migración aditiva `202611070001_shared_shift`:
  - `Shift`: `CLOSING`, `expectedOpeningCash`, `openingDifferenceReason`, `closingStartedAt`, `closingStartedById`, `closedById` y 2 CHECK.
  - `AccountMovement`: `authorId`.
  - Los turnos del prototipo quedan intactos: el que esté abierto al desplegar pasa a ser el turno compartido.
- **CI:** job nuevo `shared-shift-integration`.

## Verificación
| Qué | Resultado |
|---|---|
| `npm run typecheck`, `npm run build` | OK |
| `npm test` (Node 24.22.1) | API: 101 OK, 0 fallas, 2 omitidos (MySQL). Web: 27 OK |
| `scripts/verify-shared-shift.mjs` (nuevo), MySQL desechable | PASS, en 4 corridas |
| `verify-cash-commerce`, `verify-abm`, `verify-procurement`, `verify-auth` | PASS (adaptados al cierre en dos pasos) |
| Tests MySQL (`TICKET_DB_TEST`, `SALES_HISTORY_DB_TEST`) | 2 OK |
| Migración sobre una base con turnos del prototipo (uno abierto y uno confirmado) | OK, filas intactas. `rollback.sql` probado ida y vuelta. `precheck.sql` OK |
| Navegador (API y web locales contra MySQL desechable, usuarios ficticios) | Ver detalle abajo |

**Detalle de la prueba en el navegador:**
- Apertura con esperado $10.000, conteo $9.900 y motivo: muestra "Diferencia de apertura $ -100,00 · motivo".
- Empezar cierre: en `Ventas` aparece el aviso, "Efectivo (caja en cierre)" está deshabilitado y el medio por defecto es Débito.
- Cancelar cierre: el turno vuelve a abierto.
- En el celular (375 px) no hay scroll horizontal.

Lo que no se pudo mirar: el panel no estaba visible, así que no hay capturas. Se verificó con el texto y la estructura de la página.

**Qué cubre `verify-shared-shift.mjs`:**
- **CA-CAJ-05:** apertura con diferencia y motivo. Sin motivo da 400; el reintento no duplica.
- **CA-CAJ-04:** la dueña vende en el turno de la vendedora y queda como autora en la venta, el cobro y el movimiento.
- **RNF-03:** 20 cobros simultáneos de la vendedora y la dueña, con 11 y 10 movimientos por autor.
- **Carrera entre "empezar cierre" y una venta en efectivo:** ningún cobro entra después de empezar el cierre.
- **En cierre:** efectivo, traslado, devolución, ajuste y corrección dan 409; la tarjeta se acepta. Cancelar vuelve a abierto.
- **Permisos:** otra vendedora recibe 403 al cancelar o confirmar. La administración cancela.
- **Otros controles:**
  - confirmar sin haber empezado el cierre → 409;
  - la vendedora no puede retirar a caja mayor ni corregir;
  - idempotencia de empezar, cancelar y confirmar.
- **Devolución sin turno:** queda en la caja y la apertura siguiente la ve en el esperado.
- **Esperado desactualizado:** la apertura da 409.
- **N2:** la vendedora no ve el conteo ni el retiro del cierre que confirmó la dueña.

## Revisiones
- **revisor:** aprobado con un cambio menor; ya está aplicado.
  - **Aplicado:**
    - no se puede deshabilitar ni borrar una caja con el turno en cierre;
    - orden de las precondiciones de `rollback.sql`;
    - el motivo de apertura se muestra aunque no haya esperado;
    - aviso en la fila de efectivo cuando la caja entra en cierre;
    - se quitó el mensaje muerto `SHIFT_NOT_OWNED`;
    - tests de ajuste y corrección en cierre.
- **seguridad:** sin bloqueantes.
  - **Aplicado:**
    - el esperado visto se manda al abrir (409 si cambió);
    - la auditoría de la diferencia de apertura suma el turno anterior y quién lo cerró;
    - el DTO no expone el login (si no hay persona, muestra "Usuario sin nombre");
    - la vendedora no recibe conteo, fondo retenido ni diferencia de un cierre que confirmó otra persona (de ahí sale el retiro a caja mayor, N2);
    - la caja en cierre no se deshabilita.
  - **Riesgo residual:** con el turno compartido, todo se atribuye a la sesión abierta en el mostrador. El cierre de sesión al confirmar la caja es F3.8 (D-26); R-SEG-05 sigue en 6 hasta entonces.

## Decisiones de Agus al revisar
1. **Conteo a ciegas al abrir: sí (D-27).** Se implementó como ajuste de F1.2, en un commit propio (ver abajo).
2. **Diferencias de apertura en un informe: sí (D-28).** Van en la Fase 3 (F3.9), junto con las de cierre.
3. **No se usa en el local hasta F3.8** (D-26).

## Ajuste · Conteo a ciegas (D-27)
- `GET /cash/shifts/current` sin turno ya no devuelve el esperado.
- Nueva `POST /cash/shifts/opening-count` (V A S): bloquea la caja, audita el conteo declarado (`cash.shift.opening_count_declared`) y recién ahí devuelve el esperado y la diferencia.
- Se puede **recontar**: cada conteo queda en la auditoría con autor y hora.
- `POST /cash/shifts` exige el esperado visto (409 `OPENING_EXPECTED_CHANGED` si cambió) y que lo contado sea el **último conteo declarado por esa persona** desde el turno anterior (409 `OPENING_COUNT_NOT_DECLARED`). Así ningún conteo que vio el esperado queda sin auditar.
- Pantalla: "Efectivo contado" → "Ver diferencia" → motivo si hay diferencia → "Abrir turno" o "Recontar".
- **Verificación:**
  - typecheck OK; `npm test`: API 101 OK, web 27 OK;
  - `verify-shared-shift` (sin esperado antes de contar, recuento auditado, conteo viejo o ajeno → 409), `verify-cash-commerce`, `verify-abm`, `verify-procurement` y `verify-auth`: todos PASS en MySQL desechable;
  - navegador: el esperado no aparece antes de contar; recontar funciona; abre con motivo; sin scroll horizontal en el celular.
- **Revisiones del ajuste** (`revisor`: aprobado con cambios; `seguridad`: sin bloqueantes). Lo aplicado:
  - Sin un conteo declarado, abrir da siempre `OPENING_COUNT_NOT_DECLARED`, se mande el esperado que se mande. Antes, la diferencia entre ese error y `OPENING_EXPECTED_CHANGED` permitía adivinar el saldo sin dejar rastro.
  - El esperado que se registra al abrir es el del conteo auditado y tiene que seguir siendo el saldo actual.
  - El conteo se ata al último turno de la caja **por id, no por hora**: así no depende de que Node y MySQL tengan el mismo reloj o la misma zona horaria. Un conteo de antes del turno anterior no sirve (está probado en `verify-shared-shift`).
  - "Recontar" vacía el campo.
- **Limitación aceptada (seguridad M-1):** el conteo a ciegas protege el traspaso de la caja entre personas. A quien estuvo en el turno anterior no le oculta el esperado. Por ejemplo, el historial deja ver el `expectedCash` de un turno que esa persona abrió y que cerró otra sin retiro y sin diferencia. El dato es del propio turno de la vendedora; no es N2.
- **Para más adelante:**
  - índice `(action, entity, entityId)` en `AuditEvent` si la tabla crece (`datos-migraciones`);
  - mostrar la cantidad de recuentos de cada apertura (F3.9).

## Pendiente de llevar al diseño (en `../2026-11-tp2-fase-0/dudas.md`)
- `06` §4: rutas nuevas y `shiftId` opcional.
- `08` §4.2: cancelar o confirmar un cierre ajeno, solo A S.
- `05` TURNO: campos nuevos.
- `04` M-14: la compensación sin turno abierto queda en la caja sin turno. El `CashAdjustment` de esa compensación referencia el turno corregido, porque la columna no admite nulos.

## Despliegue (lo hace Agus)
1. Correr `precheck.sql` contra la base real: tiene que dar 1 caja menor activa y 0 cajas con turnos duplicados.
2. Respaldo.
3. Aplicar la migración **antes** del código nuevo. El código viejo funciona con las columnas nuevas; al revés, no.
4. Desplegar el código.
5. Si hay que volver atrás, seguir `rollback.sql`.

## Commit propuesto (sin push)
`feat(caja): turno compartido de la caja menor con apertura y cierre en dos pasos (RF-CAJ-04/05)`
