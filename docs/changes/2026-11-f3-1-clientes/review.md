# F3.1 · PR A: ficha del cliente, cuenta corriente, consentimiento y DNI · review

> Carril normal · 01/12/2026 · Rama `tp2/f3-1-clientes` · Plan: `plan.md` (aprobado por Agus el 27/11, D-141; ajustes
> del 01/12, D-142) · Lo hicieron `datos-migraciones` (migración), `backend` (API y tests), `frontend` (pantallas) y la
> sesión principal (ajustes de las revisiones, verificación y capturas)

## Qué cambió
**Datos** (migración aditiva `202611280001_f3_1_customers`)
- `Person.documentKey`: el documento sin puntos, guiones ni espacios y en mayúsculas, **único en toda `Person`**
  (RN-CLI-04, decisión 3). La migración lo llena para las personas existentes y recién después crea el índice; si hay
  repetidos, falla a propósito (la recuperación está en el comentario de la migración).
- `Customer`: `creditSuspended`, `debtLimit` (`Decimal(18,2)`, CHECK ≥ 0), `messagingConsent` y `messagingConsentAt`.
- El importador de Loguisoft guarda `documentKey` y su vista previa cuenta los documentos repetidos
  (`repeatedDocumentGroups`, solo la cantidad).

**API** (contrato en `06` §4.7, v1.8)
- **Permiso nuevo `customers.manage`** (A y S): `PATCH /people/{id}/customer-account` para habilitar, suspender y poner
  un límite, con motivo y auditoría del antes y el después.
- **Cuenta suspendida (RF-CLI-11):** compra al contado y paga; una venta que deja saldo a cuenta da 409
  `CREDIT_SUSPENDED` **al confirmar**, dentro de la transacción. "Revertir solo un cobro" se permite (D-47).
- **Límite (RF-CLI-09, CA-CLI-09):** la vista previa avisa sin bloquear (`creditLimitExceeded`). A y S reciben deuda,
  límite y "después de esta venta"; **la vendedora solo el aviso**.
- **Consentimiento (RF-CLI-10):** en el alta y con `PATCH /people/{id}/consent`, auditado sin el correo. Con el envío
  activo, el ticket se encola sin la casilla; **con el envío apagado no encola nada** (D-29, D-57). D-56 no cambia.
- **Vendedora (D-19, `08` §4.2):** da de alta la ficha básica de un cliente; en `/people` ve documento, teléfono y
  correo enmascarados; busca solo por nombre o DNI exacto; cambia contactos pero **no los borra** (403
  `CONTACT_REMOVAL_FORBIDDEN`, D-142).
- **Búsqueda por DNI (RF-CLI-05)** con o sin puntos, en `/people` y en `/commerce/customers` (que suma
  `creditSuspended`, `messagingConsent` y `documentHint`, nunca el documento).
- **DNI repetido:** 409 `DOCUMENT_TAKEN`, sin decir de quién es.

**Web**
- Ficha: secciones "Mensajes" (interruptor con la fecha para A y S) y "Cuenta corriente" (A y S, con motivo).
- Alta: la vendedora tiene "Nuevo cliente" (sin proveedor ni cuenta corriente); la **leyenda del art. 6** se ve siempre
  y se destaca al marcar el consentimiento.
- Vendedora: datos enmascarados en la lista y en la ficha; "Teléfono nuevo" y "Email nuevo" vacíos = no cambiar.
- Vender: "Buscar cliente (nombre o DNI)" con `DNI •••456`; aviso de cuenta suspendida (no ofrece la cuenta
  corriente); aviso del límite en el cobro y en la revisión (en el carrito, solo si va a cuenta).

## Verificación (Node 24)
- `npm run typecheck`: pasa.
- `npm test`: API 226 (217 pasan, 9 omitidos, que son los de MySQL); web 199 de 199.
- `npm run build`: pasa.
- **MySQL de prueba:** `customers-db.test.ts` (CA-CLI-09, cuenta suspendida, consentimiento con el envío apagado y
  encendido, DNI único, búsquedas), y los cinco `verify-*` (`auth`, `cash-commerce`, `shared-shift`, `abm`,
  `procurement`), cada uno con su base reseteada: pasan.
- **`precheck.sql`** corrido en una base de prueba: solo lectura, solo cantidades.
- **Navegador:** `verify-abm-browser` y el paso del navegador de `verify-cash-commerce` pasan con `playwright-core`
  **1.65.1** (versión exacta, carpeta temporal fuera del repo, ya borrada), el Chrome instalado con perfil temporal,
  solo `127.0.0.1`. `verify-abm-browser` se ajustó: al editar, el botón ahora es "Guardar datos".
- **Capturas** (`capturas/`, datos ficticios): Administración (lista, ficha con cuenta corriente, límite mal escrito,
  alta con la leyenda), vendedora (lista enmascarada, alta con el consentimiento en escritorio y celular, edición de
  contacto) y Vender (límite como dueña y como vendedora; cuenta suspendida en escritorio y celular).

## Revisión
- **`seguridad`**, dos pasadas, **sin bloqueantes**. Mejoras aplicadas:
  - M1: `ReadCommitted` en cuenta corriente y consentimiento (lecturas después de los bloqueos).
  - M2: la vista previa del importador cuenta los documentos repetidos.
  - M3: `creditLimit` con lista blanca de roles.
  - M4: `precheck.sql` en una transacción de solo lectura.
  - La vendedora no busca por correo ni teléfono; texto "Para borrar un dato, pedíselo a administración".
- **`revisor`:** un bloqueante, corregido:
  - **B1:** con la cuenta suspendida, la vista previa del carrito daba 409 y el total no aparecía. Ahora el 409 sale
    solo al confirmar (D-142).
  - Mejoras aplicadas: el aviso del límite en el carrito solo si va a cuenta; el límite solo con la cuenta utilizable;
    comentarios viejos; `06` §4.7 con la búsqueda de `/people`; test de `repeatedDocumentGroups`.
  - Sus preguntas las respondió Agus el 01/12 (D-142).

## Riesgo residual aceptado
- **La vendedora puede saber si un DNI ya está cargado** (búsqueda exacta y 409 `DOCUMENT_TAKEN`): es inherente a
  RF-CLI-05. Con la pista de 3 caracteres y búsquedas repetidas podría reconstruir un DNI; no hay límite de frecuencia
  (amenaza interna, probabilidad baja). Mitigaciones posibles, sin decidir: tope por usuario o pista de 2 caracteres.
- **La vendedora puede deducir "límite menos deuda"** variando lo que deja a cuenta en la vista previa (acepta la
  decisión 5).

## Lista de salida (antes de instalar)
- [ ] **Confirmar el texto de la leyenda del art. 6** en la consulta legal (CA-SEG-07). El domicilio del responsable ya
  está (`CONSENT_LEGEND_ADDRESS`, 01/12, `docs/changes/2026-12-leyenda-domicilio/`).
- [ ] **Confirmar en la consulta legal (D-022) si la leyenda del art. 6 necesita el texto sobre el órgano de control
  (AAIP).**
- [ ] **Control previo de documentos repetidos:**
  - si la base real ya tiene personas: `docs/changes/2026-11-f3-1-clientes/precheck.sql` (solo lectura, solo
    cantidades) tiene que dar 0 repetidos;
  - antes de la importación de personas: `npm run people:preview <archivo>` tiene que dar `repeatedDocumentGroups: 0`.
    Si no, la importación falla entera (índice único) y se deshace.
- [ ] `"0"`, `"00"` y similares no se toman como "sin documento", salvo el `'0'` exacto del importador; el control
  previo los cuenta.
- [ ] Si se migra con repetidos, el error de MySQL muestra el documento en la terminal.

## Anotado
- **F3.2:** sumar el consentimiento de etiquetas a la leyenda (CA-SEG-06).
- **Vender:** con la cuenta suspendida, el aviso queda angosto en la columna "Condición de venta" en escritorio; es
  legible, se puede ensanchar en un PR de estilos.
- **`08`** (§4.2, CA-SEG-06): lo de D-141 y D-142 queda en "Pendiente de llevar al diseño" para Mati.
