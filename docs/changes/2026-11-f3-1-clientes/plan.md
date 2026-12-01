# F3.1 · Clientes: cuenta corriente, DNI y ficha · plan

> Carril normal · 27/11/2026 · Rama `tp2/f3-1-clientes` · **Aprobado por Agus el 27/11/2026** con las decisiones 1 a 6 y 8 y los ajustes de la sección 3
> · Revisan `revisor` y `seguridad` (dinero, permisos y datos personales)

## 1. Alcance
Sale de `changes/2026-11-tp2-fase-0/plan.md` (F3.1), más lo que otros planes mandaron acá: D-29 y D-36 (destinatario a
mano), F1.6 (consentimiento entero en F3.1) y F3.8 (la anonimización, CP-SEG-12 y 13, sigue en F3.1).

| Requisito | Hoy | Falta |
|---|---|---|
| **RF-CLI-05** búsqueda por nombre o DNI desde la venta | `GET /commerce/customers` busca solo por nombre (`commerce/store.ts`) | Buscar también por DNI, sin devolverlo completo |
| **RF-CLI-08** cuenta corriente por cliente | `Customer.creditEnabled` existe y la venta lo valida; no hay API ni pantalla para cambiarlo | Habilitar y deshabilitar desde la ficha (A y S) |
| **RF-CLI-09** límite de deuda opcional, advierte sin bloquear (CA-CLI-09) | Nada | Columna, aviso en la vista previa y en Vender |
| **RF-CLI-10** consentimiento de mensajes con fecha | Nada (F1.6 lo pasó entero a F3.1) | Columnas, interruptor en la ficha, auditoría sin valores; con consentimiento el ticket se encola solo (D-18) |
| **RF-CLI-11** suspender la cuenta: compra al contado y paga, sin deuda nueva | Nada | Columna, rechazo en la venta a cuenta, acción en la ficha (A y S) |
| **RN-CLI-04** DNI opcional y único | `Person.document` sin índice único | Normalizar, índice único, 409 legible |
| **D-24 / `08` §4.2** la vendedora crea la ficha básica | La API da 403 y la web lo oculta | Alta básica para la vendedora |
| **D-19** qué ve la vendedora en `/people` | Recibe DNI, correo y teléfono completos | Según la decisión 1 |
| **CP-SEG-12 y 13** anonimizar | El "borrar" de `/people` es lógico y conserva todo | Acción de A y S, rechazo con saldo deudor, copias de D-32, auditoría sin valores |
| **D-29** destinatario a mano | Cualquier rol escribe otro correo y sale sin datos del cliente (D-56) | Nada: se mantiene D-56 (decisión 7) |

Ya hecho y fuera de alcance: la auditoría `person.contacts.updated` sin valores (F3.8 PR B). Las etiquetas y su
consentimiento son de F3.2; la anonimización de oficio a los 24 meses no está aprobada.

## 2. Propuesta: dos PR
**PR A · Ficha, cuenta corriente, consentimiento y DNI**
- **Datos** (migración aditiva, `datos-migraciones`):
  - `Customer`: `creditSuspended Boolean @default(false)`, `debtLimit Decimal(18,2)?`, `messagingConsent Boolean
    @default(false)`, `messagingConsentAt DateTime?`.
  - `Person.documentKey` (solo dígitos y letras, en mayúsculas, sin puntos, guiones ni espacios) con `@unique`; nulo si
    no hay documento. Se calcula en la API al crear y al editar, y la migración lo llena para los existentes.
  - **Control previo** (`precheck.sql`, solo lectura, **lo corre Agus sobre la base real**; ver "Cómo correr el control
    previo"). Si da repetidos, la migración falla a propósito en el índice único y se resuelven antes (decisión 3).
- **Permiso nuevo `customers.manage`** (A y S): cuenta corriente (habilitar, suspender, límite) y anonimizar. La
  vendedora sigue con `customers.write` para el alta básica.
- **API** (`backend`):
  - `PATCH /people/:id/customer-account` (A y S, con motivo y auditoría con los valores de cuenta, que no son datos
    personales): `creditEnabled`, `creditSuspended`, `debtLimit`.
  - `PATCH /people/:id/consent`: alta o baja del consentimiento, con la fecha del servidor; auditado sin el correo.
  - La venta a cuenta con la cuenta suspendida da 409 `CREDIT_SUSPENDED`, dentro de la misma transacción.
  - La vista previa suma `creditLimitExceeded: true` cuando la deuda más lo nuevo supera el límite (decisión 5 para lo
    que ve cada rol). No bloquea.
  - `ticketEmailStatus` suma el consentimiento: con el envío activo (`TICKET_EMAIL_ENABLED=true`), email válido y
    consentimiento, `PENDING` aunque no se marque la casilla. **Con el envío apagado (D-29, D-57) el consentimiento no
    encola nada:** queda `NOT_REQUESTED`, como hoy.
  - **La cuenta suspendida sigue siendo cuenta corriente para D-47 y D-50:** "revertir solo un cobro" se permite (mira
    `creditEnabled`, no `creditSuspended`).
  - `GET /commerce/customers?q=` busca por nombre o por `documentKey` exacto.
  - Alta básica de la vendedora (decisión 2) y vista de `/people` según la decisión 1.
  - Violación del único: 409 `DOCUMENT_TAKEN` ("Ya hay una persona con ese documento"), sin decir quién.
- **Web** (`frontend`): en la ficha, la sección "Cuenta corriente" (A y S) y el interruptor del consentimiento con la
  leyenda del art. 6; en Vender, el aviso del límite y el mensaje de la cuenta suspendida; la búsqueda dice "nombre o
  DNI"; el alta para la vendedora.
- **Tests:** CA-CLI-09 (límite $30.000, deuda $25.000, venta $10.000: aviso y se confirma), cuenta suspendida (al
  contado sí, a cuenta no, el cobro sí, "revertir solo un cobro" sí por D-47), DNI duplicado con y sin puntos, consentimiento y ticket con el envío apagado (no encola) y encendido (encola sin la casilla), permisos por rol
  (la vendedora: 403 en cuenta corriente y nunca recibe deuda ni límite), migración con el control previo.

**PR B · Anonimización**
- `POST /people/:id/anonymize` (A y S, con motivo): nombre "Cliente anonimizado #id"; documento, teléfono, correo y
  consentimiento a nulo; las copias de D-32 (`SaleTicket.payload`, `TicketEmail.recipient`,
  `HistoricalSale.customerName`); auditoría sin valores. Rechaza con saldo deudor (CP-SEG-13). Una sola transacción.
- Una función `anonymizeCustomer(tx, …)` como único punto donde F3.2 suma las etiquetas.
- **Tests:** CP-SEG-12 y 13, idempotencia, que no quede el nombre en ninguna copia.

## 3. Decisiones de Agus (mi recomendación primero)
1. **D-19, qué ve la vendedora en `/people`:** nombre y si tiene cuenta corriente; documento, teléfono y correo
   **enmascarados** (como el `emailHint` de F1.6). Busca por DNI igual, porque la búsqueda es en el servidor.
2. **Alta básica de la vendedora:** nombre, DNI, teléfono, correo y consentimiento (lo da el cliente en el mostrador);
   solo como cliente, sin proveedor y sin cuenta corriente. Después no edita el documento (como hoy). **Ajuste de Agus:**
   al marcar el consentimiento en el alta se ve el texto del art. 6.
3. **DNI único en toda `Person`** (un cliente que también es proveedor es la misma persona), normalizado. Si el control
   previo encuentra repetidos en la base real, los resolvés vos antes de migrar (unir o corregir). Una persona borrada
   conserva su documento: para volver a cargarla se la reactiva.
4. **Cuenta corriente de los importados:** queda habilitada como está; la revisás en la instalación.
5. **Aviso del límite:** la vendedora ve solo "Este cliente supera su límite de cuenta corriente", sin importes
   (RF-CLI-07, D-33). Administración ve deuda, límite y la venta.
6. **Suspensión y "revertir solo un cobro":** se permite, porque corrige un error y no es deuda nueva. **Ajuste de
   Agus:** la cuenta suspendida sigue contando como cuenta corriente para D-47. Con su test.
7. ~~Destinatario a mano~~ **No (Agus, 27/11):** choca con D-56. Cualquiera puede mandar el ticket a otro correo, que sale
   sin datos del cliente. El PR B no cambia quién escribe un correo a mano.
8. **Dos PR** (A y B) como arriba, cada uno con `revisor` y `seguridad`.

## 4. Cómo correr el control previo (Agus, sobre la base real)
- Archivo `docs/changes/2026-11-f3-1-clientes/precheck.sql`: **solo `SELECT`**, sin escrituras ni tablas temporales.
- **Solo devuelve cantidades:** personas con documento, documentos repetidos después de normalizar (grupos y personas
  afectadas, separando clientes, proveedores y borradas) y documentos que quedarían vacíos al normalizar. Nunca
  muestra un documento, un nombre ni un id.
- Se corre en la PC del local con el cliente de MySQL, con la base real seleccionada, antes de instalar el PR A. Si los
  repetidos dan 0, se sigue; si no, los resolvés vos desde la ficha (corregir o unir) y se vuelve a correr.
- Ningún agente lo corre contra la base real: en el desarrollo se prueba solo contra el MySQL de prueba.

## 5. Flujo
Contrato en `06` §4 (línea de cambios) → `datos-migraciones` → `backend` + tests → `frontend` → `qa-ux` → `revisor` y
`seguridad` → `documentador`. Verificación completa con los `verify-*` y el navegador antes del commit; despliegue en la
descripción del PR (control previo, respaldo, migración antes del código, reversión).
