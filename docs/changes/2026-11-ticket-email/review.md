# F1.6 · Ticket por email solo a pedido · Revisión al cerrar

> 10/11/2026. Rama `tp2/f1-6-ticket-email`. Plan: [`plan.md`](plan.md).

## Qué quedó hecho
- **Encolado solo a pedido:** `POST /sales` acepta `sendTicketEmail` (booleano real; `"true"` como texto da 400; no va en la vista previa ni entra en el `quoteHash`).
  - Con un correo válido, queda `PENDING` si se pidió y `NOT_REQUESTED` si no. Sin correo, `NO_RECIPIENT` (`ticketEmailStatus`).
  - La auditoría `sale.confirmed` suma `ticketEmailRequested`, sin el correo.
- **Correo enmascarado (D-022, criterio de `seguridad`):** `maskEmail` muestra el dominio entero solo si es de un proveedor masivo (gmail, hotmail, outlook, live, yahoo, icloud). Un dominio propio o de trabajo se enmascara: "a•••@e•••.com.ar".
  - `GET /commerce/customers` devuelve solo `emailHint`.
  - `GET /sales/{id}/ticket` devuelve el destinatario enmascarado.
- **Envío apagado (D-29 (dudas)):** `GET /commerce/options` informa `ticketEmailEnabled`. Con el envío apagado, la casilla no aparece, y el ticket dice "El envío por email todavía no está activo", sin controles.
- **Pantalla:**
  - **Venta:** casilla "Enviar el ticket por email" sin marcar, con el correo enmascarado al lado. Se desmarca al cambiar de cliente y se bloquea mientras una confirmación está sin respuesta.
  - **Ticket "no pedido":** "Enviar el ticket por email" con el correo enmascarado al lado, o la opción de escribir otro correo solo para ese ticket.
- **Migración `202611100001_ticket_email_not_requested`:** pasa a `NOT_REQUESTED` los `PENDING` que nadie pidió. Respeta los pedidos, que se reconocen por dos auditorías:
  - `sale.ticket.email.queued`, si se pidió desde el ticket;
  - `sale.confirmed` con `ticketEmailRequested`, si se pidió al confirmar.
  
  Si alguna vez se repite un control parecido, hay que mirar las dos.
  - `precheck.sql` (solo lectura) cuenta, antes, los que cambian y los que quedan, y después, todos los estados.
  - Usa `CONVERT(... USING utf8mb4)` porque el cliente `mysql` puede conectarse en latin1.

## Despliegue (lo hace Agus)
1. **Con el local cerrado:** entre la migración y el código nuevo, el código viejo seguiría creando `PENDING`.
2. **Control previo:** la primera consulta de `precheck.sql`.
3. **Respaldo.**
4. **Migración**, antes que el código.
5. **Código.**
6. **Control posterior:** la segunda consulta de `precheck.sql`. "No pedido" tiene que coincidir con "cambian" del control previo.
7. **Reversión:** volver al código anterior es seguro sin tocar datos.
   - El worker viejo solo toma `PENDING`.
   - La pantalla vieja muestra `NOT_REQUESTED` como pendiente, que es solo cosmético.
   - **No se revierte el `UPDATE`:** no se pueden distinguir los que cambió la migración de los que creó el código nuevo, y volverlos a `PENDING` los mandaría sin pedido.

## Revisiones
- **`seguridad`:** aprobado con cambios.
  - **Aplicado:**
    - el enmascarado del dominio;
    - el destinatario enmascarado en el ticket;
    - la excepción de la migración para los pedidos al confirmar;
    - el control previo con cada estado por separado.
  - **Pregunta para Agus (hallazgo 2):** se puede mandar el ticket de una venta con cliente identificado a otro correo cualquiera, con su nombre y sus productos (RT-15: el detalle sale solo al propio cliente). Opciones:
    - (a) otro correo solo en ventas a consumidor final;
    - (b) a otro correo, el ticket sin el nombre del cliente;
    - (c) cambiar el destinatario, solo administración.
  - **Nota previa a este cambio:** `person.contacts.updated` guarda el correo antes y después. Conviene revisarlo con la anonimización (CP-SEG-12), en F3.1.
- **`revisor`:** aprobado.
  - **Aplicado:**
    - el correo enmascarado junto a "Enviar";
    - la reversión, escrita arriba;
    - la nota sobre las dos auditorías.
  - **Pregunta para Agus (obs. 1):** con el envío apagado, el servidor igual acepta el pedido y lo deja `PENDING`, y saldría el día que se encienda el envío. ¿Se acepta o se rechaza mientras esté apagado?
  - **Detalle:** proveedores locales como fibertel y arnet salen enmascarados. Es lo conservador.

## Verificación
- **Local:** typecheck; `npm test` (API 126 y 3 omitidos, web 76); build.
- **`indecia-test-db`:**
  - pasan los 5 `verify-*.mjs` y los 3 tests de MySQL;
  - `ticket-db`:
    - sin pedido, `NOT_REQUESTED`; con pedido, `PENDING`;
    - pedirlo después pasa a `PENDING`, auditado;
    - la misma clave con otro valor da `IDEMPOTENCY_CONFLICT`;
    - la auditoría no tiene el correo;
    - el ticket lo muestra enmascarado.
- **Migración:**
  - se aplica de cero;
  - con datos plantados (un `PENDING` pedido y otro no), solo el no pedido pasa a `NOT_REQUESTED`. El control previo da 1 que cambia y 1 que queda, y el `ROLLBACK` deja la base como estaba.
- **Navegador** (datos ficticios, `indecia_flow_ui_dev`):
  - `/commerce/customers` devuelve solo "c•••@gmail.com" y "c•••@e•••.com.ar", nunca el correo.
  - **Envío apagado:** no hay casilla, y el ticket dice "El envío por email todavía no está activo.", sin controles.
  - **Envío activo** (SMTP apuntado a `127.0.0.1`, sin salir a internet, con valores ficticios):
    - la casilla aparece sin marcar, con el correo enmascarado;
    - sin marcar, el ticket dice "No se pidió el envío", y "Enviar" lo pasa a `PENDING`, auditado. El worker lo intentó y quedó `UNKNOWN`, porque no hay servidor;
    - marcada, queda `PENDING` y `sale.confirmed` registra `ticketEmailRequested`.
  - **Celular (375 px):** sin desplazamiento horizontal. El botón "Enviar" del ticket mide 32 px de alto, que es el tamaño actual de esa pantalla; queda como detalle.

## Decisiones de Agus sobre el PR (10/11/2026) y cambios
- **D-56, ticket a otro correo:** cualquiera lo puede pedir, pero a otro correo sale sin datos del cliente (ni nombre ni saldo pendiente), como el de un consumidor final.
  - **Cómo se marca:** `TicketEmail.redacted`, en la migración aditiva `202611100002_ticket_email_redacted`. Se decide al pedir: es del cliente el correo de su ficha ahora o el guardado al vender; sin correo nuevo, se mantiene la marca anterior.
  - **El correo enviado:** `ticketEmailContent(ticket, { redacted })` pone "Consumidor final" y saca la línea de saldo.
  - **Auditoría:** `sale.ticket.email.queued` registra quién y cuándo, el destino enmascarado (`recipientHint`) y `redacted`, nunca el correo completo.
  - **Pantalla:** avisa que a otro correo sale sin los datos del cliente.
- **D-57, envío apagado:** 409 `TICKET_EMAIL_DISABLED` al confirmar con `sendTicketEmail` y al pedirlo desde el ticket. El ticket ya no mostraba "Enviar" con el envío apagado.
- **D-55:** anular una venta con saldo y cobro parcial en un paso es lo decidido. `04` (v1.5) deja de preguntarlo.
- **`05`, `06` y `08`:** no cambian, porque los va a revisar Mati. Lo nuevo de `06` §4.6 queda en "Pendiente de llevar al diseño" de `dudas.md`.
- **Despliegue:** se suma la migración `202611100002`, antes que el código, junto con la `202611100001`.
- **Tests:**
  - `ticket.test.ts`: a otro correo, sin nombre ni saldo; al del cliente, con nombre;
  - `ticket-db.test.ts`:
    - 409 al confirmar y al pedir con el envío apagado;
    - al correo del cliente, `redacted` en false;
    - a otro correo, `redacted` en true, con la auditoría enmascarada;
    - al correo nuevo de la ficha, `redacted` en false.
- **Revisiones del ajuste:**
  - **`revisor`:** aprobado. Se sumó el test del reintento sin correo nuevo, que mantiene `redacted`. Quedan como detalles:
    - el aviso "sale sin los datos del cliente" también aparece en ventas a consumidor final;
    - `08` tiene que reflejar el destino enmascarado en la auditoría, cuando Mati lo revise;
    - `ticket-db.test.ts` necesita los roles `ADMIN`, `SELLER` y `SUPERADMIN` creados en la base de prueba, porque ninguna migración los crea.
  - **`seguridad`:** aprobado. Dejó dos preguntas para Agus:
    1. **El fiado se deduce:** en el correo redactado, total menos pagos deja ver lo que quedó a cuenta corriente, y "Sin cobro en esta venta" lo dice directamente. Opciones:
       - aceptarlo;
       - con saldo, mostrar solo el total;
       - no permitir el envío a otro correo si la venta tiene saldo.
    2. **Correo cambiado en la ficha:** la vendedora puede cambiar el correo de la ficha (queda auditado) y pedir el ticket completo a ese correo. Opciones:
       - contar como del cliente solo el correo guardado al vender;
       - aceptarlo.
  - **Nota previa a F1.6:** la auditoría `person.contacts.updated` guarda correo, teléfono y documento completos.
- **Verificación del ajuste:**
  - typecheck; `npm test` (API 127 y 3 omitidos, web 76); build; `prisma validate`; `migrate diff` vacío contra la base migrada;
  - pasan los 5 `verify-*.mjs` (`verify-shared-shift` repetido solo, porque la primera corrida chocó con el `revisor` usando la misma base) y los 3 tests de MySQL.

## Ajuste posterior (PR chico, 10/11/2026), decisiones de Agus
- **D-58:** el fiado deducible en el ticket a otro correo se acepta, porque no identifica a nadie.
- **D-59:** cuenta como del cliente solo el correo guardado al vender (`TicketEmail.recipient` mientras no venga de un pedido a otro correo).
  - **Qué cambia:** un pedido a un correo distinto sale sin datos del cliente, aunque coincida con el correo actual de la ficha. Si el cliente cambió su correo, se actualiza antes de confirmar la venta.
  - **Consecuencias:**
    - si al vender no tenía correo, cualquier correo cuenta como otro;
    - después de un pedido a otro correo, el guardado al vender ya no está, y un pedido posterior también sale sin datos. Es el lado seguro.
  - **Test** (`ticket-db.test.ts`):
    - al correo nuevo de la ficha sale redactado;
    - al guardado al vender, sin importar mayúsculas ni espacios, sale completo;
    - sin correo al vender, cualquiera sale redactado.
- **Auditoría `person.contacts.updated`** con datos completos: anotada como tarea de F3.1.
- **`seguridad` sobre D-59:** apto, sin bloqueantes.
  - **Aplicado:** `recipientChanged` compara los correos normalizados.
  - **Para Agus (informativo):** un pedido a otro correo pisa el correo guardado al vender, y desde ahí el cliente ya no puede recibir el ticket completo, aunque se lo pida a su correo original. Es el lado seguro. Si hiciera falta conservarlo, sería una columna `saleRecipient`.

## Correo guardado al vender inmutable (PR chico, 10/11/2026, decisión de Agus)
- **`TicketEmail.saleRecipient`:** el correo del cliente al vender. Lo escribe solo la venta y nunca cambia. Es la referencia de D-59.
- **`recipient`:** queda como el destino de cada envío.
- **La marca `redacted`:** sale de comparar el destino con `saleRecipient`, normalizados.
- **Migración aditiva `202611100003_ticket_email_sale_recipient`:** agrega la columna y la rellena con el `recipient` actual, salvo que se haya cambiado antes (`sale.ticket.email.queued` con `recipientChanged`) o venga de un pedido a otro correo. En esos casos queda NULL, el lado seguro: cualquier envío sale sin datos del cliente.
  - Probado con datos plantados y `ROLLBACK`: el ticket cambiado quedó NULL y el intacto, con su correo.
- **Test** (`ticket-db.test.ts`):
  - después de un envío a otro correo, `saleRecipient` sigue igual y el pedido al correo del cliente sale completo;
  - el correo nuevo de la ficha sale redactado y la referencia no cambia;
  - si no había correo al vender, cualquier correo sale redactado.
- **Despliegue:** las tres migraciones (`202611100001`, `…002` y `…003`), en orden, antes del código y con el local cerrado.
- **Revisión y verificación:**
  - **`seguridad`:** aprobado, sin bloqueantes. Confirmó que solo la venta escribe `saleRecipient`, que el relleno no puede dejar como del cliente un correo cambiado y que la normalización es consistente.
  - **Opcional (`seguridad`):** un trigger que haga `saleRecipient` inmutable también en la base. Hoy no hace falta.
  - **Relleno:** se probó a mano con datos plantados (correo cambiado e intacto). El caso `redacted=true` queda cubierto por la condición, pero no se plantó.
  - **Verificación:** typecheck; `npm test` (API 127 y 3 omitidos, web 76); build; `prisma validate` y `migrate diff` vacío; los 5 `verify-*.mjs` y los 3 tests de MySQL.
