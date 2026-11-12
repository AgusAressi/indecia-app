# UI-C · Revisión

> Rama `tp2/ui-contrastes`. Cambio solo de CSS y documentación: sin API, sin base y sin migraciones.
> Plan aprobado por Agus el 11/11/2026, con verificación de carril rápido.

## Qué quedó
- **`.ui-empty` ("Sin dato") y `.products-missing` ("Sin código")** pasan a `var(--color-text-3)` (`#626962`).
- **`::placeholder`:** una sola regla para todos los campos, en `@layer components` de `ui/components.css`:
  `color:var(--color-text-3); font-style:italic; opacity:1`. Reemplaza a `.ui-input::placeholder`.
- **Cursiva real de Inter:** se importa `@fontsource-variable/inter/wght-italic.css` en `theme.css`.
  - **Por qué:** la app usa `font-synthesis:none` y sin esa fuente la cursiva no se dibujaba. La medición decía
    `italic`, pero las primeras capturas mostraban el texto derecho.
  - **Costo:** son unos 52 KB (`latin`). El navegador los descarga solo cuando hay texto en cursiva en pantalla
    (`unicode-range`).
  - Se agregó después de aprobado el plan.
- **`DESIGN.md` v1.3:**
  - salen los tres casos de la lista de pendientes;
  - el inventario de **Campo** suma "texto de ejemplo en `text-3` y cursiva".

## Medición del después
Mismo script del plan: navegador, fondo efectivo y fórmula de WCAG. Datos ficticios de `indecia_flow_ui_dev`.

| Pantalla | Elemento | Color | Fondo | Contraste | Estilo |
|---|---|---|---|---|---|
| Personas | "Sin dato" | `#626962` | `#FFFFFF` | 5,65 | regular |
| Personas | Texto de ejemplo de la búsqueda (`ui-input`) | `#626962` | `#FFFFFF` | 5,65 | cursiva |
| Productos | "Sin código" | `#626962` | `#FFFFFF` | 5,65 | regular |
| Productos | Texto de ejemplo de la búsqueda | `#626962` | `#FFFFFF` | 5,65 | cursiva |
| Ventas | Texto de ejemplo de los filtros (comprobante, cliente, vendedor) | `#626962` | `#FFFFFF` | 5,65 | cursiva |
| Nueva venta | Texto de ejemplo de la búsqueda de producto | `#626962` | `#FFFFFF` | 5,65 | cursiva |
| Caja | "Importe real" | `#626962` | `#FFFFFF` | 5,65 | cursiva |

**Contra los demás fondos** (calculado, porque en los datos ficticios no aparecen):
- fila con hover: 5,41;
- `gray-2`: 5,18;
- `surface-2`: 5,37;
- campo deshabilitado: 5,09.

En Cobros, Gastos, Compras, Cuentas y Descuentos no hay ninguno de los tres textos en la vista inicial.

## Capturas (solo del después)
Carril rápido, por pedido de Agus: solo capturas del después, de Personas, Productos y un campo con texto de ejemplo, en escritorio, y Personas también en celular. Nueva venta y Caja no tienen captura, pero sí su medición en la tabla de arriba. El antes está medido en `plan.md`.

- `capturas/escritorio-1-personas.png`: "Sin dato" y el texto de ejemplo de la búsqueda.
- `capturas/celular-1-personas.png`: el texto de ejemplo de la búsqueda. En celular, la tabla muestra solo Nombre y
  Perfil, así que "Sin dato" no aparece.
- `capturas/escritorio-2-productos.png`: "Sin código" y el texto de ejemplo.
- `capturas/escritorio-3-ventas-filtros.png`: campos con texto de ejemplo en cursiva, al lado de campos con valor
  cargado (fechas, estado).

## Revisión (`revisor`)
**Una pasada: aprobado, sin bloqueantes.** Recalculó los contrastes con la fórmula de WCAG y dieron igual. Además, `#626962` da 5,30 sobre el fondo legacy `#F7F8F4`. La cursiva importada le pareció correcta y proporcionada.

| Hallazgo | Qué se hizo |
|---|---|
| El comentario de `components.css:2` decía que nada alcanza a lo legacy | Ahora aclara que `::placeholder` es global a propósito |
| `review.md` sin el motivo de las capturas y con los comandos pendientes | Completado |
| Al sacar la lista de pendientes, DESIGN.md daba a entender que no queda texto por debajo de 4,5:1, y `.products-edit-help` (`#71806C`, 4,19:1) y otros grises legacy no se midieron | Anotado en DESIGN.md como pendiente para cuando se migren esas pantallas. No entra en este PR, porque el plan aprobado era de tres casos |

## Comandos (Node 24)
- `npm run typecheck`: OK.
- Tests de la web (`npm test -w apps/web`): 76 pasan, 0 fallan.
- `npm run build`: OK.
- No se corren los tests de la API ni los `verify-*.mjs`, por el carril rápido y porque el cambio no toca la API.
