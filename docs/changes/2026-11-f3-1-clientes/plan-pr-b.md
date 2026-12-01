# F3.1 · PR B: anonimización de clientes · plan

> Carril normal · 01/12/2026 · Rama `tp2/f3-1-anonimizacion` · Aprobado por Agus el 01/12 con dos ajustes (D-143).
> Contrato: `06` §4.8 (v1.9). Requisitos: `08` §2.2, CP-SEG-12 y 13, H-SEG-03; `05` §6.4; D-32.

## Qué hace
`POST /people/{id}/anonymize` (A S, permiso `customers.manage`, con motivo). Todo pasa en una sola transacción, con el
cliente bloqueado como en la venta, dentro de `anonymizeCustomer(tx, personId, actor, reason)`. Esa función es el único
lugar donde F3.2 suma el borrado de las etiquetas.

## Decisiones (Agus, 01/12)
1. **En la persona:**
   - El nombre pasa a "Cliente anonimizado #id".
   - Pasan a nulo: documento, `documentKey`, correo, teléfono, nombre de fantasía, domicilio, localidad, zona, notas,
     IIBB, tipo de documento y condición fiscal de origen.
   - El consentimiento pasa a `false`, sin fecha.
   - Se marca `anonymizedAt`.
2. **Copias:**
   - `SaleTicket.payload.customerName`.
   - `TicketEmail.recipient` y `saleRecipient`. Es una excepción legal a D-59, anotada en D-59.
   - `HistoricalSale.customerName`, por las referencias de Loguisoft, incluidos los alias.
   - `PersonImportRow.raw` de las filas que todavía no se purgaron.
   - **La auditoría no se toca** (RNF-05, ajuste de Agus). El `recipientHint` enmascarado queda ahí y es un riesgo
     residual.
3. **Correos sin enviar:**
   - `PENDING`, `FAILED` y `NOT_REQUESTED` pasan a `NO_RECIPIENT`.
   - El que está en `SENDING` termina.
   - Mandar el ticket a otro correo sigue andando (D-56), ya con el nombre anonimizado.
4. **Rechazos:**
   - con deuda, 409 `CUSTOMER_HAS_DEBT` (CP-SEG-13);
   - **con saldo a favor**, 409 `CUSTOMER_HAS_CREDIT` (ajuste de Agus). Hoy no puede darse (RF-CLI-08): es un control
     defensivo que salta si algún comprobante tiene más cobrado que su importe;
   - si también es proveedor, 409 `PERSON_IS_SUPPLIER`;
   - si tiene usuario, 409 `PERSON_HAS_USER`.
5. **Después:**
   - Es irreversible. No se edita, no se reactiva y no cambia su consentimiento ni su cuenta corriente (409
     `PERSON_ANONYMIZED`).
   - No aparece en Vender.
   - Sus ventas y cobros siguen sumando.
   - En la pantalla, un botón "Anonimizar" con un diálogo que avisa que no se puede deshacer y pide el motivo.
6. **Restaurar copias** (`08` §7.4): queda anotado para la prueba de restauración (D-023, QA-PROC). El problema es que
   una copia vieja trae una auditoría vieja, así que hace falta un registro de bajas que viva fuera de la base.

Si se repite el pedido, responde 200 con `alreadyAnonymized: true`, sin auditoría nueva.

## Flujo
1. `datos-migraciones`: `Person.anonymizedAt`, en una migración aditiva.
2. `backend`: endpoint, bloqueos en las rutas de edición y tests.
3. `frontend`: botón y diálogo, y el estado anonimizado.
4. `revisor` y `seguridad`.
5. Verificación completa y navegador.
6. Docs.

## Tests
- **CP-SEG-12:** no queda nada en ninguna copia y los resúmenes siguen sumando.
- **CP-SEG-13:** con deuda se rechaza y no cambia nada.
- **Saldo a favor:** se fuerza un cobro mayor al comprobante directo en la base de prueba.
- **Otros rechazos:** proveedor y usuario.
- **Permisos:** la vendedora recibe 403.
- **Pedido repetido:** devuelve `alreadyAnonymized` y no audita de nuevo.
- **Correos:**
  - el que está en `SENDING` no se toca;
  - un correo `PENDING` en ese momento pasa a `NO_RECIPIENT`.
- **Después:** sin edición ni reactivación, y no aparece en `/commerce/customers`.
