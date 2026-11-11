# UI-14 · Revisión

> Rama `tp2/ui-texto-14`. Cambio solo de CSS y documentación: sin API, sin base de datos y sin migraciones.

## Qué quedó
- **Tokens en `theme.css`:**
  - `--text-base` (14 px), nuevo;
  - `--text-md` (13 px), que ya existía;
  - `--text-field-touch` (16 px), nuevo.
- **Las 58 reglas que tenían `font-size: 13px`:**
  - 36 suben a `var(--text-base)`;
  - 20 quedan en `var(--text-md)`;
  - 2 títulos quedan escritos a mano en 13 px.
- **12 reglas de texto que ya tenían 14 px** pasan a `var(--text-base)`, sin cambio visible.
- **Campos en pantallas chicas o táctiles:** 16 px, con la regla en `@layer utilities` de `theme.css`. No se usa
  `maximum-scale`.
- **Menú lateral en 13 px**, porque con 14 px "Descuentos y parámetros" se corta en 220 px.
- **Productos:** `.products-table td` pasa de `overflow-wrap:anywhere` a `break-word`, para que "Sin categoría" no se
  parta a mitad de palabra.
- **Carrito en celular:** las columnas de cantidad y descuento pasan a 80 y 64 px, para que "1,250" se lea entero.
- **Documentación:**
  - `DESIGN.md` v1.2;
  - `PLAN_IMPLEMENTACION.md`: UI-14 y UI-T (PR #21) pasan a terminado.

## Revisión (`revisor`)
**Primera vuelta: no aprobado, con un bloqueante. Segunda vuelta: aprobado, sin bloqueantes.**

| # | Hallazgo | Qué se hizo |
|---|---|---|
| B-1 | En Productos (escritorio), "Sin categoría" se partía en "Sin categorí / a" por `overflow-wrap:anywhere` | `break-word`. La columna crece hasta que la palabra entra. Captura `despues/escritorio-7-productos.png` |
| A-1 | Faltaban capturas de pantallas con reglas tocadas | Se sumaron, en escritorio y celular: menú abierto (10), detalle de venta (11), anulación (12), descuentos y parámetros (13), compras (14) y el panel de cobro de la venta (15); el ingreso pasa a 16. El paso "Revisar antes de confirmar" (`.sale-reviewed-payments li`) sigue sin captura: texto sin alto fijo, riesgo bajo |
| A-2 | Cantidad de granel en el carrito en celular: con 16 px no entraba | Columnas de cantidad y descuento ensanchadas. La captura del carrito ahora carga "1,250" |
| A-3 | Captura de cobro sin texto ni el mismo desplazamiento | El campo se centra y lleva "Cliente demo", antes y después |
| A-4 | Faltaba `review.md` | Este archivo |
| A-5 | `plan.md` con CRLF | Guardado en LF |
| S | Títulos de 13 px tokenizados como texto secundario | `.sale-ticket-email h2` y `.sale-customer-embedded h3` vuelven a 13 px escritos a mano |
| S | El plan no decía que `--text-base` también redefine la clase de Tailwind | Anotado en `plan.md` |
| S | Fila UI-14 del plan exageraba "todas las reglas de texto" | Corregida |

**Fuera del alcance:** `styles.css` tiene `td:first-child{overflow-wrap:anywhere}` en las tablas legacy. No cambió
con este PR y esas pantallas no aparecen en las capturas. Queda anotado para cuando se migren a `ui/`.

## Verificación
**Capturas** en `capturas/antes` y `capturas/despues`: 15 pantallas en escritorio y celular, más el ingreso.
- **Datos:** ficticios de `indecia_flow_ui_dev`, en `indecia-test-db`.
- **Campos:** 13 px antes; después, 14 px en escritorio y 16 px en celular.
- **Textos cortados en elementos de alto fijo:** ninguno. Solo aparecen las dos etiquetas `sr-only` del carrito, que
  son así a propósito.
- **Desborde horizontal de la página:** ninguno.

**Comandos:** `npm run typecheck`, `npm test`, `npm run build` y los cinco `verify-*.mjs`, con los resultados en la
descripción del PR.

## Para Agus
1. **Menú lateral en 13 px.** Se decidió al implementar. Las otras opciones:
   - ensanchar el menú;
   - usar 13,5 px, como el prototipo;
   - acortar el rótulo.
2. **`pointer:coarse`:** si la PC del mostrador tiene pantalla táctil, ahí los campos quedan en 16 px y el resto del
   texto en 14 px.
3. **Nombre del token de 13 px:** se usa `--text-md` en lugar del `--text-sm` que pediste, porque `--text-sm` ya es el
   12 px de Tailwind.
