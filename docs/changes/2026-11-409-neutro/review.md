# Vender · texto neutro del 409 sin diferencias (D-139) · review

> Carril rápido · 26/11/2026 · Rama `tp2/vender-409-neutro` · Sigue a `../2026-11-cambio-de-precio/`

## Plan acordado (Agus, 26/11)
- **Un 409 `QUOTE_CHANGED` sin diferencias visibles** (por ejemplo, cambió la fecha) muestra un texto neutro: "Cambiaron
  las condiciones de la venta, por ejemplo la fecha. Revisá antes de confirmar.". Solo en ese caso.
- **En `dudas.md`,** anotar que no va una defensa en la API contra un "Entregó" desproporcionado.

## Qué cambió
- **`features/sales/quoteChanges.ts`:** `noDifferencesMessage(code)` devuelve el texto neutro solo para
  `QUOTE_CHANGED`. Para el efectivo de menos sin cambios (`TENDERED_INSUFFICIENT`) devuelve null, y sigue el mensaje de
  siempre.
- **`Commerce.tsx`:** cuando `quoteChanges` no encuentra diferencias, usa ese texto en lugar del mensaje del código.
  - El texto general de `QUOTE_CHANGED` en `api.ts` ("Cambió el precio o descuento…") no cambia: lo usan las otras
    pantallas.
- **`dudas.md`:**
  - **D-138:** no va una defensa en la API. La caja registra solo lo aplicado (D-37) y ya está la advertencia de D-38.
  - **D-139:** esta decisión.

## Comandos (Node 24)
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 168 de 168, con 1 test nuevo.

## Capturas
**No hay.** Para provocar un 409 sin diferencias hay que cambiar la fecha o una condición que no se ve entre la revisión
y la confirmación, y no se puede armar con los datos de prueba sin tocar la base a mano. El texto y la condición los
cubre el test.

## Revisión
**`revisor`: aprobado, sin bloqueantes.** Confirmó:
- que el texto coincide exactamente;
- que solo aparece con un 409 sin diferencias, con el código del 409 original;
- que el mensaje general de `QUOTE_CHANGED` no cambia;
- lo que dicen D-138 y D-139.

**Aplicado:** el test compara el texto literal con `assert.equal`.
