# F3.1 · PR B: anonimización de clientes · review

> Carril normal · 01/12/2026 · Rama `tp2/f3-1-anonimizacion` · Plan: `plan-pr-b.md`, aprobado por Agus el 01/12 con
> dos ajustes (D-143) · Contrato: `06` §4.8 (v1.9) · Lo hicieron:
> - `backend`: la API y sus tests;
> - `frontend`: la pantalla;
> - la sesión principal: contrato, migración, ajustes de las revisiones, CI, verificación y capturas.

## Qué cambió
**Datos:** la migración aditiva `202612010001_f3_1_anonymization` agrega `Person.anonymizedAt`, nula.

**API**
- **Endpoint:** `POST /people/{id}/anonymize`.
  - Lo usan A y S, con el permiso `customers.manage` y motivo. La vendedora recibe 403.
  - Corre en una sola transacción `ReadCommitted`.
  - Bloquea Person → Customer → Collectible, el mismo orden que la venta y el cobro.
- **Única función:** todo pasa por `anonymizeCustomer` (`apps/api/src/customers/anonymize.ts`). F3.2 suma ahí el borrado
  de las etiquetas.
- **Rechazos (409):** no cambian nada.
  - `CUSTOMER_HAS_DEBT` (CP-SEG-13).
  - `CUSTOMER_HAS_CREDIT`: es defensivo, hoy no puede darse (RF-CLI-08).
  - `PERSON_IS_SUPPLIER`.
  - `PERSON_HAS_USER`.
- **Si se repite el pedido:** responde `alreadyAnonymized: true`, sin cambios ni auditoría.
- **Qué se limpia:**
  - en la persona, el nombre pasa a "Cliente anonimizado #id" y los datos personales a nulo; el consentimiento queda
    apagado;
  - en las copias:
    - el nombre en el ticket guardado y en la respuesta idempotente de la venta (`OperationRequest.result`);
    - `TicketEmail.recipient` y `saleRecipient` (es la excepción a D-59);
    - en la cola, los correos sin enviar pasan a `NO_RECIPIENT`; el que está en `SENDING` termina;
    - en el histórico de Loguisoft, `customerName` (con los alias);
    - las filas crudas de importación que todavía no se purgaron.
  - **La auditoría no se toca** (RNF-05). `person.anonymized` registra solo cantidades.
- **Después de anonimizar:**
  - 409 `PERSON_ANONYMIZED` al editar, activar o desactivar, borrar, cambiar la cuenta corriente o el consentimiento,
    vender (también en la vista previa) y revertir un cobro.
  - No aparece en `/commerce/customers`.
  - `/people` lo devuelve con `anonymized: true`.
  - Anular una venta suya sigue permitido: no cambia el saldo.
- **Reubicado:** `customerDebt` y sus fragmentos pasaron a `commerce/customer-balance.ts`, sin cambios en el SQL.

**Web**
- **Ficha (A y S):** una sección "Anonimizar cliente" con un botón de peligro, que no aparece para un proveedor.
- **Diálogo:** avisa que no se puede deshacer y pide el motivo; el texto de ayuda dice que no se escriban datos
  personales ni de salud.
- **Errores:** cada rechazo tiene su texto para el mostrador.
- **Anonimizado:** marca "Anonimizado" en la lista y ficha de solo lectura, también para la vendedora.

**CI:** un job nuevo, `customers-integration`, corre `customers-db.test.ts` y `anonymize-db.test.ts` contra MySQL.

## Verificación (Node 24)
- `npm run typecheck`: pasa.
- `npm test`: en la API, 232 tests, de los que pasan 221 y 11 se omiten (son los de MySQL); en la web, 205 de 205.
- `npm run build`: pasa.
- **MySQL de prueba**, cada script con su base reseteada:
  - los cinco `verify-*` pasan;
  - `customers-db` y `anonymize-db` pasan, 3 de 3.
  - El de anonimización cubre:
    - CP-SEG-12, con todas las copias, y que los resúmenes sigan sumando;
    - CP-SEG-13;
    - el saldo a favor forzado;
    - los rechazos;
    - la repetición;
    - los estados del correo;
    - los 409 posteriores;
    - **una carrera real con dos conexiones**: edición y reenvío del ticket durante la anonimización.
  - Los tests se niegan a correr contra `indecia_dev`.
- **Navegador:**
  - `verify-abm-browser` pasa, con `playwright-core` **1.65.1** (versión exacta, en una carpeta temporal fuera del repo,
    ya borrada) y el Chrome instalado con un perfil temporal, solo `127.0.0.1`.
  - Capturas en `capturas-pr-b/`, con datos ficticios:
    - Administración:
      - la sección en la ficha;
      - el diálogo, vacío y con el motivo;
      - la lista con la marca;
      - la ficha de solo lectura;
      - el rechazo por deuda;
      - el diálogo en el celular.
    - Vendedora: la lista con la marca.

## Revisión
- **`seguridad` y `revisor`** coincidieron en dos bloqueantes, que están corregidos y confirmados en la segunda pasada:
  - **B1:** `patch` y `manage` de `people.ts` corrían en REPEATABLE READ. Una edición que esperaba el bloqueo leía la foto
    vieja y volvía a escribir datos personales sobre un cliente ya anonimizado. Ahora corren en `ReadCommitted`.
  - **B2:** `requestTicketEmail` tenía el mismo problema y podía volver a guardar el correo y encolar el ticket completo.
    Ahora también corre en `ReadCommitted`.
- **Mejoras aplicadas:**
  - `OperationRequest` se actualiza por ids y no recorriendo la tabla;
  - el texto de `PERSON_ANONYMIZED` sirve para Vender y Cobros;
  - textos honestos para la deuda y el saldo a favor;
  - en `06`, los 409 de la venta y de la reversión, y la versión;
  - el job de CI;
  - los tests de MySQL se niegan a correr contra `indecia_dev`.

## Riesgo residual aceptado
- **Auditoría:** queda el `recipientHint` enmascarado de los envíos (`a•••@gmail.com`), por decisión de Agus (RNF-05,
  D-143). También pueden quedar datos personales en los textos libres de eventos viejos (motivos).
- **Textos libres fuera de la persona:** no se limpian las referencias de transferencias
  (`PaymentComponent.externalReference`), los títulos de tareas ni las descripciones de gastos. No se pueden detectar
  automáticamente.
- **Seudónimos:** `HistoricalSale.sourceHash` (hash de la fila original) y `ExternalPersonReference.sourceId` (el id de
  Loguisoft) siguen vinculados. Con una exportación de Loguisoft se podría volver a identificar a la persona.
- **Correos ya enviados:** la cuenta que manda los tickets puede guardar copias, y eso queda fuera del sistema.
- **Restaurar una copia vieja** devuelve los datos. Queda para la prueba de restauración (D-023).
- **Otro correo a mano:** si alguien escribe a mano el correo del ex cliente para mandarle un ticket (D-56), ese correo
  queda en `TicketEmail.recipient`.

## Preguntas para Agus: respondidas el 01/12 (D-143)
1. **Volver a anonimizar** limpia todo de nuevo, sin auditar otra vez. **Hecho en este PR**, con su test (una copia
   filtrada a propósito se repara).
2. **"Consumidor final" de Loguisoft:** no se anonimiza (409 `GENERIC_CUSTOMER`). Se reconoce por el nombre, sin tildes,
   mayúsculas, signos ni espacios de más. **Hecho en este PR**, con test unitario y de MySQL.
3. **Reimportar el historial:** no es una sola vez. Queda como condición de MIG-04/05: el importador respeta a los
   anonimizados (en `PLAN_IMPLEMENTACION.md`).
4. **Anonimizar un cliente borrado:** queda en pendientes (`PLAN_IMPLEMENTACION.md`).
5. **Seudónimos de Loguisoft** (`sourceHash`, `sourceId`): riesgo residual documentado (arriba).

Quedan dos preguntas chicas del `revisor` para Agus, que no bloquean: "Consumidor final 2" (con número) también se
reconoce como el genérico, ¿está bien?; y ¿hace falta esconder el botón de anonimizar en el "Consumidor final" (hoy
recién avisa al confirmar)?

Además, a pedido de Agus, los textos de pantalla no nombran a nadie: "avisale al administrador del sistema" (saldo a
favor, usuario, proveedor).

## Anotado
- **`05` §6.4 y `08` H-SEG-03** todavía dicen que la auditoría se anonimiza. Queda para Mati en D-143.
- **En la lista,** el nombre "Cliente anonimizado #id" se corta en escritorio cuando lleva la marca. Es legible al pasar
  el mouse y en la ficha.
- **El test de concurrencia** deja datos ficticios confirmados en la base de prueba, con un prefijo al azar. La base se
  resetea antes de cada corrida, y en CI es nueva cada vez.
