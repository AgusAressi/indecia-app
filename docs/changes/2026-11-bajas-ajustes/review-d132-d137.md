# D-132 y D-137 · Review

> Rama `tp2/d132-d137-costo-cache`. Decisiones de Agus del 17/11/2026 (`dudas.md`). PR chico, sin migración.

## Qué se hizo
- **D-132: "Cargar costo" a mano solo en bajas de lotes de conteo y de apertura.**
  - **API:** `setWriteOffCost` responde 409 `WRITE_OFF_COST_FROM_RECEIPT` si el lote de la baja viene de una recepción. El lote se lee después de bloquear el SKU y la baja, como el resto de la operación.
  - **Por qué:** en un lote de recepción el costo viene del renglón (D-16). Al cargarlo en Compras, `completePendingWriteOffCosts` completa las bajas pendientes de ese lote, así que la baja coincide con la factura.
  - **Informe:** cada fila suma `costFromReceipt`. El informe sigue siendo solo para A y S.
  - **Web:** el botón aparece solo si la baja está pendiente, no está anulada y el lote no es de recepción. En las de recepción se ve "Se completa con el costo de la recepción.", y el 409 tiene su texto.
- **D-137: `Cache-Control: no-store` en toda respuesta de la API.**
  - **Cómo:** un hook `onRequest` global en `app.ts` lo pone en toda ruta que no sea la de la web. Con `WEB_DIST`, eso es todo `/api`; sin `WEB_DIST`, todas las rutas.
  - **Qué se sacó:** el `no-store` parcial de `/auth` y `/admin` en `auth/routes.ts`, que el global ya cubre.
  - **La web conserva su caché:** `index.html` va con `no-cache` y `assets/` con `immutable`.

## Revisión
- **`seguridad`: aprobado, sin bloqueantes ni importantes.**
  - **Pruebas con `app.inject`:** `no-store` en 401, 403, 404, 400, 413, 415 y 503, también cuando corta el hook de autenticación.
  - **Corregido:** el control de D-132 pasa a lista blanca, solo `COUNT` y `OPENING`. Así, un origen nuevo de una importación no queda habilitado sin decidirlo.
  - **Sin cambios, a propósito:**
    - el 400 de Fastify ante una URL mal codificada, que sale antes de los hooks y sin datos;
    - el 404 de texto fijo de la web.
  - **Pregunta de negocio:** ¿una baja de un lote de recepción puede quedar pendiente para siempre? No: D-127 impide anular una recepción con bajas, y el renglón siempre puede recibir su costo en Compras (`setLineCost`).
- **`revisor`: sin bloqueantes.**
  - **Lista blanca:** la misma que pidió `seguridad`, ya aplicada.
  - **Texto del 409:** dice "Compras y proveedores", como el menú.
  - **Su pregunta sobre una recepción anulada no aplica, por dos motivos:**
    - D-127 no deja anular una recepción con bajas vigentes;
    - anulada la recepción, el lote queda en 0 y no admite bajas nuevas.
  - **Sin tocar:** los `no-store` por ruta que ahora sobran. Son inofensivos.

## Desvíos
- Ninguno.

## Verificación (Node 24, datos ficticios)
- **Tests nuevos:**
  - `write-offs.test.ts` (MySQL): la baja pendiente de un lote de recepción da 409 y después se completa desde la recepción (450).
  - `web.test.ts`: `no-store` en `/api/health`, en una ruta con datos, en una inexistente y sin `WEB_DIST`; la web sigue con `no-cache`.
  - `stock.test.ts`: `canSetCost` es verdadero solo para una pendiente que no es de recepción ni está anulada.
- **El resto de la verificación:** typecheck, `npm test`, build, los 5 `verify-*.mjs` y los tests de MySQL. El resultado va en la descripción del PR.
- **Navegador:** no se probó. El cambio de pantalla es un botón condicionado y un texto, y queda cubierto por `stock.test.ts`.
