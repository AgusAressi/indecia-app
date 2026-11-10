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
