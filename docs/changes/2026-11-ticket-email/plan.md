# F1.6 · Ticket por email solo a pedido

> 10/11/2026. Rama `tp2/f1-6-ticket-email`. Plan aprobado por Agus, con tres agregados.

## Por qué
Hasta ahora, toda venta a un cliente con email dejaba el ticket en la cola de envío. El TP1 (RF-CLI-10) lo cambió: se envía solo si el cliente lo pide en el momento o si dio su consentimiento para mensajes.

## Decisiones de Agus
- **F1.6 cubre solo el envío a pedido.** Una casilla "Enviar el ticket por email", sin marcar, que aparece si el cliente tiene email. El consentimiento (columnas, interruptor y lógica) va entero en F3.1.
- **Envío apagado (D-29 (dudas)):** la API informa si el envío está activo. Mientras esté apagado, la casilla no aparece, y el ticket dice "El envío por email todavía no está activo".
- **Correo enmascarado junto a la casilla** (por ejemplo "a•••@gmail.com"), para que el cliente confirme que es el suyo, porque el ticket puede revelar compras sensibles (D-022). `GET /commerce/customers` devuelve solo `emailHint`. `seguridad` evalúa cuánto mostrar.
- **Correos que ya están en la cola sin pedido:** pasan a "no pedido" (`NOT_REQUESTED`) en la migración. Los que alguien pidió desde el ticket (auditados) siguen pendientes. La cantidad se ve con `precheck.sql`.
- **`06` §4** se actualiza en este mismo PR.
- **Despliegue con el local cerrado:** entre la migración y el código nuevo, el código viejo seguiría creando `PENDING`.

## Contrato
- `POST /sales` acepta `sendTicketEmail?: boolean`. No va en la vista previa ni entra en el `quoteHash`, pero sí en la idempotencia.
- `GET /commerce/options` suma `ticketEmailEnabled`.
- `GET /commerce/customers` suma `emailHint`.
- El estado del ticket por email puede ser `PENDING` (pedido), `NOT_REQUESTED` (no pedido) o `NO_RECIPIENT` (sin correo válido), además de los del envío.
