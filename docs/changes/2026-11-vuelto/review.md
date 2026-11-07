# F1.3 · Vuelto (RF-COB-03, D-7) · Revisión de cierre

> 08/11/2026 · Rama `tp2/f1-3-vuelto`, que sale de `main`. El plan, aprobado por Agus, está en `plan.md`.

## Qué cambió
- **Contrato:**
  - cada medio de pago acepta `tendered` (lo entregado), solo en efectivo;
  - un único efectivo sin `amount` aplica lo que falta, sin superar lo entregado;
  - las respuestas suman el vuelto (`change`) por medio y el total.
- **Datos:**
  - columna `PaymentComponent.tenderedAmount` y CHECK `payment_component_tendered_cash`, en la migración aditiva `202611080001_payment_tendered`;
  - si lo entregado queda vacío, se guarda igual a lo aplicado (pagó justo).
- **Lógica:**
  - `resolvePayments` (`commerce/calculation.ts`), con `Decimal`;
  - el descuento por medio se mide con lo **aplicado**;
  - a la caja entra solo lo aplicado: el movimiento y el esperado del turno no cambian;
  - la auditoría del cobro guarda el vuelto;
  - ticket y correo: "entregó $Y · vuelto $Z";
  - `quoteHash` incluye lo entregado.
- **Pantalla:**
  - campo "Entregó" en efectivo;
  - con un solo medio en efectivo no hay importe: se aplica lo que falta y no se manda ningún importe oculto;
  - vuelto en vivo, tomado de la vista previa del servidor;
  - "Vuelto a entregar" en la revisión;
  - entregado y vuelto en el ticket de la web;
  - lo mismo en el cobro de ventas anteriores.

## Verificación
| Qué | Resultado |
|---|---|
| typecheck, build, `db:validate` | OK |
| `npm test` (Node 24) | API 106 OK, web 27 OK |
| MySQL de prueba (`indecia-test-db`): `verify-shared-shift`, `verify-cash-commerce`, `verify-abm`, `verify-procurement`, `verify-auth` | PASS |
| Tests de MySQL (`TICKET_DB_TEST`, `SALES_HISTORY_DB_TEST`) | 2 OK |

**`verify-cash-commerce`** cubre:
- venta solo con lo entregado: vuelto 828, y la caja suma 1.172;
- reintento con el mismo vuelto;
- `tenderedAmount` guardado;
- CHECK por SQL;
- venta mixta: vuelto 4.000, y la caja suma 1.000;
- cobro de una venta anterior solo con lo entregado: entregado insuficiente → 400, entregado numérico → 400.

**Navegador** (datos ficticios):
- se entregan $5.000 para $2.000: vuelto en vivo de $3.000, "Vuelto a entregar" en la revisión, y el ticket muestra lo entregado y el vuelto;
- la caja suma solo $2.000;
- sin scroll horizontal en el celular, en la pantalla de nueva venta.

## Revisiones
- **`revisor`: aprobado con cambios.** Ya están aplicados:
  - test de `/payments` con lo entregado;
  - la pantalla ya no manda un importe oculto con un solo efectivo;
  - `TENDERED_INSUFFICIENT` claro en `/payments`;
  - condición `tendered === null`;
  - venta mixta contra la caja en MySQL;
  - documentación.
- **`seguridad`: sin bloqueantes.** Confirma que a la caja entra exactamente lo aplicado, que el vuelto nunca es negativo, que el reintento devuelve el mismo vuelto, que no hay exposición nueva para la vendedora y que el CHECK es correcto.

## Para que decida Agus (no bloquean)
1. **Efectivo que no alcanza con cuenta corriente.** Si se carga solo "Entregó" con menos que el total y el cliente tiene cuenta corriente, la diferencia queda como deuda. Hoy solo lo avisa la revisión ("Saldo a cuenta corriente"), y un error de tipeo (1.000 en lugar de 10.000) genera deuda. La alternativa es exigir que lo entregado cubra lo que falta y, para dejar saldo, cargar el importe a mano.
2. **Tope de lo entregado.** Hoy se acepta cualquier monto (hasta 12 dígitos). No mueve la caja, pero un vuelto absurdo queda en el ticket y en la auditoría.
3. **Entregado vacío.** Hoy se guarda igual a lo aplicado, no en NULL, así que no se distingue "pagó justo" de "no se registró".

## Ajuste · Decisiones de Agus (08/11/2026)
Las tres decisiones se aplicaron en la rama `tp2/f1-3-ajuste-vuelto` (D-37 a D-39).
1. **Solo "Entregó" tiene que cubrir lo que falta.** Si no alcanza, no se confirma y el servidor responde `TENDERED_INSUFFICIENT` con "faltan $X". La pantalla lo muestra en vivo y en el cobro de ventas anteriores. Un efectivo corto ya no deja deuda.
2. **Advertencia de vuelto grande.**
   - La vista previa devuelve `changeWarning` cuando el vuelto supera N veces lo aplicado. La revisión muestra "Entregó $X, vuelto $Y, ¿es correcto?" y no bloquea.
   - N vive en `CommercePolicy.changeWarningMultiple`: 5 por defecto, siempre mayor que cero, configurable con `PATCH /commerce/policy/change-warning` (solo administración, con motivo y auditoría).
   - Migración aditiva: `202611080002_change_warning`.
3. **Entregado vacío queda en NULL.** Así se distingue de "pagó justo" (entregado igual al importe y vuelto 0). Sin entregado, ni el ticket ni el correo muestran vuelto.
- **Revisión del ajuste:**
  - `revisor`: aprobado.
  - `seguridad`: sin bloqueantes.
  - Correcciones aplicadas:
    - tests del endpoint nuevo: vendedora, administración inactiva o con cambio de contraseña pendiente, valor 0 o inválido, sin motivo, y la auditoría con valor anterior y nuevo;
    - cuerpo estricto;
    - bloqueo del usuario antes de releer su rol;
    - advertencia marcada por cada medio de pago, con estilo de advertencia y no de error;
    - comentario de `resolvePayments` al día con D-37 y D-39.
- **Verificación del ajuste:**
  - typecheck OK;
  - `npm test`: API 110, web 27;
  - pasan los 5 `verify-*.mjs` y los 2 tests de MySQL en el MySQL de prueba.
- **Para mirar:** `verify-shared-shift` falló 2 veces en local, bajo carga (17 y 18 de las 20 ventas concurrentes se confirmaron), y después pasó 10 veces seguidas. No se pudo reproducir. La aserción ahora informa el motivo de cada rechazo, para poder diagnosticarlo si vuelve a pasar en CI.
- **Preguntas para Agus:**
  - **Efectivo parcial con cuenta corriente:** con un único efectivo, la pantalla no muestra el campo de importe. Por D-37, para dejar saldo hay que cargar el importe, y hoy eso solo se puede agregando otro medio. ¿Se muestra el importe opcional cuando el cliente tiene cuenta corriente habilitada?
  - **Pantalla para el umbral:** hoy el umbral solo se cambia por la API.
