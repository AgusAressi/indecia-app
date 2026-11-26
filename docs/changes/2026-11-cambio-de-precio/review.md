# Vender · modal "Cambió un precio" (RN-VEN-04) · review

> Carril normal (chico) · 26/11/2026 · Rama `tp2/vender-cambio-precio` · Plan: `plan.md` (aprobado por Agus el 26/11,
> con sus precisiones y los desvíos)

## Qué cambió (solo `apps/web`; la API no cambia)
**`features/sales/quoteChanges.ts` (nuevo, funciones puras, sin punto flotante)**
- **`quoteChanges(anterior, nueva)`:** compara las dos vistas previas sin recalcular nada. Devuelve:
  - los precios que cambiaron y los descuentos que cambiaron, también los dos en el mismo renglón;
  - el total, el vuelto y el saldo, antes y después;
  - si se puede confirmar directo (`canConfirm` y `blockedBy`);
  - si hay diferencias (`hasDifferences`).
- **`withTenderedProbe` y `cashShortfall`:** arman el "Entregó" de relleno para sondear el total nuevo y calculan cuánto
  falta, solo para mostrar.
- **`nextConfirmation`:** arma el intento de "Confirmar con el total nuevo", con la vista previa nueva y una clave
  nueva. Devuelve null en tres casos:
  - si no se puede confirmar;
  - si no hay vista previa siguiente (el sondeo nunca la deja);
  - si la entrada llevara el "Entregó" de relleno.

**`Commerce.tsx` (Vender)**
- **Cuándo se dispara:** ante un 409 `QUOTE_CHANGED`, o un 400 `TENDERED_INSUFFICIENT` al confirmar.
- **Qué hace:** vuelve a pedir la vista previa con la misma entrada y la compara.
  - Si lo entregado ya no alcanza, sondea el total con el "Entregó" de relleno.
- **Cuándo se abre el modal:** solo si hay diferencias. Si no, va el mensaje del error original, como antes.
- **Qué muestra el modal "Cambió un precio mientras armabas la venta":**
  - cada producto con el precio anterior y el nuevo;
  - el total anterior y el nuevo;
  - el vuelto nuevo, o lo que falta en efectivo;
  - el saldo, si lo hay;
  - el aviso a la vendedora para que le diga el total nuevo al cliente.
- **Botones:**
  - "Confirmar con el total nuevo", solo si el cobro sigue cerrando y no cambia el saldo a cuenta corriente;
  - "Revisar la venta" o "Revisar el cobro".
- **Si falla la segunda vista previa:** se muestra ese error. Ante un 401 se conserva la revisión, como en el resto de
  la confirmación.

**`api.ts`:** mensaje nuevo para `TENDERED_INSUFFICIENT`: "Lo que entregó el cliente no alcanza para el total. Corregí
"Entregó" o agregá otro medio de pago." (antes, "Revisá los datos ingresados y volvé a intentar.").

**`sale-editor.css`:** los estilos del modal, en la capa `components`.

## Decisiones de Agus cumplidas (26/11/2026)
| Decisión | Dónde | Test |
|---|---|---|
| Confirmar directo solo si el cobro sigue cerrando | `quoteChanges`, `nextConfirmation` | Efectivo que no alcanza, tarjeta con importe fijo |
| El vuelto nuevo en efectivo | `quoteChanges`, modal | Precio que sube |
| Avisarle el total nuevo al cliente | Texto del modal, en todas sus variantes | Navegador A y B |
| Saldo a cuenta corriente que cambia: solo revisar el cobro | `blockedBy: 'account'` | Todo a cuenta y pago parcial |
| El modal solo con diferencias | `hasDifferences` | Efectivo de menos sin cambio de precio y otro hash con el mismo total |
| Solo precios de venta, sin costos (RN-COM-04) | Modal | — (`Quote` no trae costos) |
| Sin evento de auditoría nuevo | — | — |

## Desvíos (en `plan.md`)
1. **El 400 `TENDERED_INSUFFICIENT` al confirmar se trata como el 409.** El servidor controla lo entregado antes que el
   `quoteHash`.
2. **El "Entregó" de relleno,** para mostrar el total nuevo cuando lo entregado ya no alcanza. Nunca llega a una
   confirmación (ver Revisión).
3. **Mensaje nuevo para `TENDERED_INSUFFICIENT`.**

## Comandos (Node 24)
- `npm run typecheck`: pasa.
- `npm test`: API 179 pasan y 8 omitidos; web 167 de 167, con 14 tests nuevos en `quote-changes.test.ts`.
- `npm run build`: pasa.
- `verify-auth`, `verify-cash-commerce` (sin navegador), `verify-shared-shift`, `verify-abm` y `verify-procurement`:
  ver la descripción del PR.

## Navegador (`capturas/`, datos ficticios en `indecia_flow_ui_dev`)
**Cómo se armó:** la vendedora revisa la venta. La dueña cambia el precio del Budín de $ 2.000 a $ 2.100 por la API, en
otra sesión. Después, la vendedora confirma. El jueves tiene el descuento de efectivo del 5 %.

| Caso | Resultado |
|---|---|
| **A** · escritorio, entregó $ 5.000 | Modal con el precio, el total ($ 1.900 → $ 1.995), el vuelto ($ 3.100 → $ 3.005) y el aviso. "Confirmar con el total nuevo" confirma **una sola** venta de $ 1.995 y abre el ticket (`escritorio-1` y `escritorio-2`) |
| **B** · celular, entregó $ 1.900 justos | Modal con "Falta en efectivo $ 95,00" y solo "Revisar el cobro". Vuelve al cobro con el total nuevo y el mensaje de efectivo insuficiente (`celular-1` y `celular-2`) |
| **C** · escritorio, entregó $ 1.000, sin cambio de precio | No hay modal. La vista previa del cobro ya lo rechaza, con el mensaje nuevo (`escritorio-3`) |

**Lo que no cubre el navegador:**
- **"Sin diferencias, no hay modal" en la confirmación.** La revisión no puede pasar con efectivo de menos si nada
  cambia en el medio, así que el caso C no llega a la confirmación. Lo cubre el test unitario.
- **El caso de cuenta corriente.** La base de prueba no tiene clientes con cuenta. Lo cubren los tests unitarios.

## Revisión
**`seguridad`: sin bloqueantes.** Conclusión sobre el control que pidió Agus: **el "Entregó" de relleno no puede llegar
a `POST /sales` por ningún camino de la web, ni a la cola de reintentos.**
- La entrada con el sondeo no se guarda en ningún estado: se usa solo como cuerpo de `/sales/quote`.
- En la rama del sondeo, `next` es `null` y `canConfirm` es `false`.
- "Revisar el cobro" deja la revisión vacía y la clave en blanco.
- La cola de reintentos solo guarda los `POST /sales` que dieron 0, 5xx o 401, y esos siempre llevan la entrada
  original.
- **Lo que haría el servidor si igual llegara:**
  - con el hash viejo responde 409;
  - con la entrada y el hash del sondeo **la aceptaría**, y guardaría un entregado y un vuelto absurdos. Por eso el
    control es del cliente y ahora queda fijado con un test (ver abajo).
- **También confirmó:**
  - nunca se confirma un importe distinto del que vio la vendedora (RN-VEN-04, CP-SEG-08);
  - la clave nueva no puede duplicar una venta (RN-VEN-02/03);
  - el modal no muestra costos (RN-COM-04);
  - el sondeo no escribe, no audita y no deja el cuerpo en los logs.

**`revisor`: sin bloqueantes de código.** Confirmó:
- las decisiones de Agus, una por una;
- que no hay punto flotante;
- la idempotencia, el `busy` y el reintento pendiente;
- que la confirmación normal y Cobros no cambian.

**Corregido después de las revisiones**
- **Test del cuerpo de la confirmación nueva** (lo pedían el plan, el `revisor` y `seguridad`). Lleva el `quoteHash`
  nuevo y la clave nueva, nunca el "Entregó" de relleno. `nextConfirmation` además lo rechaza explícitamente si
  apareciera.
- **La captura A** ahora muestra el modal. La primera se había sacado antes de que se abriera.
- **Ante un 401 en la segunda vista previa** se conserva la revisión.
- **Si en un renglón cambian el precio y el descuento,** se informan los dos.

**Anotado**
- **Defensa en profundidad,** con cambio de API (decide Agus): que `POST /sales` rechace un `tendered` absurdo respecto
  de lo aplicado.
- **El total que queda en el formulario después del sondeo** (`calculatedTotal`) supone que el efectivo cubre todo, así
  que puede incluir el descuento por efectivo. No es un riesgo de dinero: todo se vuelve a cotizar y a revisar.
- **El mensaje de efectivo insuficiente** puede salir repetido en el panel de cobro, como ya pasaba con otros errores de
  la vista previa. El texto fijo reemplaza al "faltan $ X" del servidor, pero el formulario muestra cuánto falta.
- **El descuento con decimales** sale con punto ("5.5 %"), igual que en el panel de revisión.
- **El "$" puede quedar separado del número** en un corte de línea. Viene de `money()`, que usa un espacio común: va en
  un PR aparte.
- **Pregunta para Agus:** un 409 sin diferencias visibles (por ejemplo, la fecha) muestra el texto de siempre, "Cambió
  el precio o descuento…". ¿Querés uno más neutro?
