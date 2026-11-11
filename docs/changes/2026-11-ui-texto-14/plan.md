# UI-14 · Texto base a 14 px

> Rama `tp2/ui-texto-14` desde `main` (`70ecf41`). Plan aprobado por Agus el 10/11/2026, con tres agregados.
> Fuente: `DESIGN.md` §3.2 ("Texto base 14 px, sube de 13 px: legibilidad en el mostrador").

## Qué pidió Agus
1. Pasar las reglas de 13 px a tokens: `--text-base: 14px` para las que suben y un token de 13 px para las que se
   quedan. Las que se quedan no cambian nada a la vista, pero el próximo ajuste se hace en un solo lugar. Ningún
   `font-size` de texto base queda escrito a mano.
2. Campos de formulario (`input`, `select`, `textarea`) a 16 px en pantallas chicas, porque Safari en iPhone hace zoom
   al enfocar un campo de menos de 16 px. Sin `maximum-scale`. Se prueba en las capturas de celular de cobro, carrito
   y gasto.
3. En la revisión de capturas, además de desbordes, mirar las alturas fijas: filas de tabla, botones de 44 px, chips y
   badges, y que el texto no se corte.

## Tokens (`apps/web/src/ui/theme.css`)
| Token | Valor | Para qué |
|---|---|---|
| `--text-base` | 14 px | Nuevo. Cuerpo, tablas, botones, campos, avisos, menús emergentes |
| `--text-md` | 13 px | Ya existía. Ayudas, notas, rótulos, descripción del encabezado y menú lateral |
| `--text-field-touch` | 16 px | Nuevo. Campos en pantallas de hasta 767 px o con puntero táctil |

**Desvío del pedido, en el nombre:** Agus pidió `--text-sm: 13px` para las reglas que se quedan. En `theme.css`,
`--text-sm` ya vale 12 px y es el token de Tailwind para la clase `text-sm`. Hoy no hay usos de `text-sm` ni de
`var(--text-sm)`, pero redefinirlo dejaría dos tokens de 13 px y cambiaría la clase de Tailwind sin aviso. Por eso las
reglas que se quedan usan `--text-md`, que ya valía 13 px. Si Agus prefiere el nombre `--text-sm`, el cambio es un
reemplazo en 20 reglas y en `theme.css`.

`--text-base` también existe en Tailwind (16 px, clase `text-base`). Redefinirlo a 14 px cambia esa clase; hoy no hay
usos de `text-base` en `apps/web/src`, y es justamente el token que pide `DESIGN.md`, así que se redefine a propósito.

## Reglas
**58 reglas con `font-size: 13px`:**
- **36 suben a `var(--text-base)`:** el contenedor de `ui-*`, `.ui-main`, botones, campos, tablas y sus celdas,
  mensajes, `ui-alert`, `ui-popup`, `ui-row-button`, la lista de pagos del ticket, los totales del editor de venta, el
  detalle de ventas, la anulación, y las pantallas legacy (`styles.css`: botones, mensajes, navegación, tablas,
  revisión).
- **20 quedan en `var(--text-md)`** (19 de entrada y el menú lateral): ayudas (`products-help`, `treasury-help`, `procurement-note`,
  `people-action-description`, `form-description`), la descripción del encabezado del módulo, `label` y `.topbar` en
  legacy, `<del>` del precio anterior, los totales `dt` de la venta, `legend` de los días del descuento, el pie del
  usuario del menú y el playground.
- **El menú lateral (`.ui-sidebar-item`) queda en `var(--text-md)`:** se había clasificado para subir, pero con
  14 px "Descuentos y parámetros" se corta con puntos suspensivos en el ancho de 220 px. El prototipo usa 13,5 px en el
  menú. No se cambia el ancho del menú, que es una decisión de diseño aparte.

**12 reglas que ya tenían `font-size: 14px` de texto** pasan a `var(--text-base)` sin cambio visible: los `dd` de
totales (venta, ticket, resumen de ventas), las celdas y el pie del ticket, el campo del ingreso, el total en vivo del
editor y los párrafos de bienvenida y del encabezado legacy.

**Se dejan escritos a mano los títulos de 13 px** (`.sale-ticket-email h2` y `.sale-customer-embedded h3`) **y los de 14 px** (`.sale-card-heading h2`, `.sale-confirmation h3`,
`.procurement-line h3`, `.service-card h3` y `.sale-cart-empty strong`): no son texto base. Si mañana el texto base
cambia, los títulos no tienen por qué cambiar con él.

**Los encabezados de tabla no suben:** `.ui-record-table th` y `table th` tienen su propia regla de 12 px, que va
después de la combinada `th,td`, y los badges siguen en 12 px.

## Campos en celular
- **La regla va en `theme.css`, dentro de `@layer utilities`, con `@media (max-width:767px),(pointer:coarse)`.**
  - **Por qué esa capa:** el orden de capas es `theme, base, legacy, components, utilities`, así que la regla le gana
    a `.ui-input` y a las reglas de `modules.css` sin subir la especificidad ni usar `!important`.
  - **Por qué `pointer:coarse`:** cubre el iPad, que también hace zoom y mide más de 767 px.
- **Alcanza a `input` (salvo casilla, opción, rango y color), `select` y `textarea`.**
- **Sin `maximum-scale` en el `viewport`:** bloquear el zoom le quita a quien lo necesita la posibilidad de agrandar
  la pantalla.
- **Alturas:** los campos de `ui-*` miden 32 px con `line-height: 1.5`, así que 16 px dan 24 px de línea y entran
  igual; los de `.ui-main` tienen `min-height: 32px` y pasan a 38 px; los legacy fuera de `.ui-main`, `min-height: 46px`.
- **Carrito en celular:** las columnas de cantidad y descuento pasan de 60 y 55 px a 80 y 64 px (y la tabla, de 560 a
  590 px de mínimo, dentro de su contenedor con desplazamiento), para que una cantidad de granel como `1,250` se lea
  entera con 16 px. Ya se cortaba con 13 px.

## Verificación
- **Capturas antes y después** (`capturas/`), en escritorio (1280 × 860) y celular (375 × 812), con datos ficticios
  de `indecia_flow_ui_dev`:
  - inicio, ventas, carrito con un producto, cobro (con el campo enfocado), gasto, caja, productos, personas, ticket
    e ingreso.
- **En cada pantalla, el script mide:**
  - el tamaño de los campos visibles: 13 px antes; 14 px en escritorio y 16 px en celular después;
  - los elementos de alto fijo con el texto cortado: botones, celdas, badges, chips, `label`, `dd` y `dt`;
  - el desborde horizontal de la página.
- **Resultado:** sin desbordes ni textos cortados, salvo las dos etiquetas `sr-only` del carrito, que están ocultas a
  propósito y miden 1 px por diseño.
- **Después:** `npm run typecheck`, `npm test`, `npm run build` y los `verify-*.mjs`. El cambio es solo de CSS, pero
  se corre todo una vez antes del commit.
