# Productos en el celular · review

> Carril rápido · 21/11/2026 · Rama `tp2/ui-productos-celular` · Orden de Agus (paso 2), PR B de 2 · Sigue a
> `../2026-11-productos-escritorio/`

## Plan acordado
- **En el celular, cada producto pasa a una tarjeta,** como los renglones de Vender (P4) y los lotes (P6).
- **El nombre arriba, el "…" en la esquina y los datos de a dos,** con su etiqueta.
- **Sin scroll horizontal y con botones de 44 px.**
- **Pendientes del PR A:** el plural "1 unidades" y los botones de página.

## Qué cambió
**`products.css`:** desde 767 px para abajo.
- **La tabla pasa a tarjetas.**
  - Cada fila es una tarjeta (radio xl) en dos columnas.
  - El encabezado queda oculto a la vista, pero sigue para los lectores de pantalla.
  - Cada dato lleva su etiqueta arriba (`data-label`, con texto alternativo vacío para que no se lea dos veces).
- **El nombre, el código, la marca y la categoría** van a todo el ancho. El "…" va arriba a la derecha y mide 44 px.
- **Alto de las celdas:** se anula el alto fijo de 40 px de `modules.css`, que encimaba los textos de dos renglones.

**`Products.tsx`**
- **La tabla declara sus roles** (`table`, `rowgroup`, `row`, `columnheader`, `cell`) y las etiquetas de cada celda. Con
  `display:block`, VoiceOver puede dejar de anunciarla como tabla (como en P4).
- **El stock dice "1 unidad" o "-1 unidad"** y, si no, "unidades".
  - Lo resuelve una función pura nueva (`features/products/stockUnit.ts`), con su test, que trabaja sobre el texto
    decimal de la API.
  - Reemplaza a la constante `stockUnits`.

**Sin cambios:** el estado, los handlers, la API y los permisos. El escritorio queda como en el PR A, medido otra vez a
1280 px.

**Botones de página:** en el celular siguen en 44 px de alto, con el relleno de `products.css`. No hizo falta tocarlos.

## Comandos (Node 24)
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 153 de 153, con 1 test nuevo.

## Capturas (`capturas/`) y medidas
Con la dueña y la vendedora, con datos ficticios:

| Medida | Scroll horizontal | Desborde de la página | Menú |
|---|---|---|---|
| Celular 390 × 844 | **No** (antes sí) | No | La dueña ve las seis acciones; la vendedora, "Lotes" |
| 1280 × 800 | No | No | Igual que en el PR A |

- **Las tarjetas miden entre 297 y 315 px de alto** con los datos de prueba.
- **La vendedora no ve el costo.**

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que no cambian el estado, los handlers, la API ni los permisos;
- RN-COM-04: a la vendedora la celda del costo no le llega al HTML;
- que el escritorio no cambia respecto del PR A;
- la semántica de la tabla, igual que en P6;
- que `stockUnit` no usa punto flotante;
- que las reglas no se escapan a otras tablas.

**Corregido**
- **El test de `stockUnit`** suma los bordes `-1.000`, `01`, `1.0001`, `10.000`, `0.1` y el texto vacío.
- **En el celular, los números pueden cortar de renglón** (`white-space:normal`). Medido a 320 px: sin desborde y sin
  celdas cortadas.
- **El comentario de `products.css`** nombra bien el archivo (`Products.tsx`).

**Anotado**
- **"-1 unidad" va en singular,** como corresponde en castellano. El plan hablaba solo de "1 unidades".
- **`stockUnit` se llama dos veces por valor.** Es cosmético y se deja así.
