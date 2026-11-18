# G5 · Tablas y superficies · review

> Carril rápido · 18/11/2026 · Rama `tp2/ui-g5-superficies` · Plan general: `../plan.md` (fila G5)

## Plan acordado
- **`RecordTable`:** radio de 18 px, encabezado `surface-2` sin mayúsculas y hover.
- **`Modal`** de 24 px, **`SidePanel`** y **popups de `Dropdown`** de 20 px.
- **Las clases viejas** (`table`, `th`, `td`, `.form-panel` como tarjeta, `.message` y `.error-message`) toman lo
  mismo. El 18 y el 20 van como px fijos, sin tokens nuevos.

## Qué cambió
**`ui/components.css`**
- **Tabla:**
  - contenedor de 18 px con borde `border` y fondo `surface`;
  - encabezado `surface-2` en 12,5/600, en `text-2` y sin mayúsculas;
  - celdas de 40 px con relleno de 8 × 12 px;
  - texto en `text-2`, y la primera columna en `text`;
  - hover `surface-2`.
- **Panel lateral:**
  - radio de 24 px del lado interno, 0 en el celular, donde ocupa todo el ancho;
  - fondo `surface`, bordes `border` y relleno de 22 px a los lados.
- **Popups de menú:** radio de 20 px con borde `border`. Ítems de 36 px con radio de 14 px.
- **Celular:** celdas de tabla, nombres clicables de las filas (`.ui-row-button`) e ítems de menú de 44 px (DESIGN.md
  §8). En G4 los nombres clicables medían 15 px.

**`modules.css`**
- **Modal de 24 px**, como el prototipo.
- **Los paneles viejos (`.form-panel`) son tarjetas:**
  - `surface`, borde `border`, radio de 24 px;
  - `--shadow-soft`;
  - relleno de 18 × 20 px y 18 px entre bloques.
- **Panel de bienvenida:** también tarjeta.
- **`h2`:** 15/600, el título de tarjeta.
- **Tablas viejas:** los mismos valores que `RecordTable`.
- **`.message`:** radio `lg`.
- **`.error-message`:** radio `lg`, con borde rojo.
- **Cajas de contexto de Cobros y resúmenes de Caja:** `surface-2`, `border` y radio `lg`.

## Desvíos menores (los decidí yo)
- **El relleno del modal y del panel es de 20 × 22 px:** 22 a los lados, como pide DESIGN.md, y 20 arriba y abajo, como
  hasta ahora.
- **Tareas y Recibir mercadería no toman la forma de tarjeta en este PR:** usan sus propias clases de pantalla. Se
  emparejan en sus PR, P5 y P9.

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 142 de 142.

## Capturas (`capturas/`)
- **Las 15 secciones de la dueña, Cambiar contraseña y el ingreso**, en escritorio y celular.
- **Prototipo:** `*-00-*`.
- **Nuevas:**
  - `*-17-playground-menu`: menú abierto;
  - `*-18-playground-panel-izquierdo`;
  - `*-19-panel-crear-persona`: panel lateral, presentado como modal en escritorio;
  - `*-20-modal-peso`: el modal del granel en Nueva venta;
  - `*-19-carrito-granel`: el carrito con 1,250 kg.

**Medido:**
- tablas con radio de 18 px y tarjetas con radio de 24 px;
- en el celular, ninguna celda mide menos de 44 px;
- ninguna página se desborda a lo ancho.

## Revisión
**`revisor`: sin bloqueantes.**

**Corregido**
- **Esquinas de abajo de modales y paneles con pie:** el fondo del pie tapaba el radio. Ahora el pie hereda el radio de
  esas esquinas (`escritorio-19`).
  - No se usó `overflow:hidden` en el panel: los menús se montan dentro del panel y quedarían recortados.
- **Carrito de Nueva venta:** las tablas viejas le subían el relleno de las celdas de 8 a 12 px. Conserva sus 8 px.
  - Verificado con 1,250 kg de granel: el campo mide lo mismo que en G4 y el valor entra entero (`*-19-carrito-granel`).
- **Encabezado de la tabla y botón de ordenar:** 44 px en el celular.
- **Pantallas táctiles grandes (`pointer:coarse`):** las reglas táctiles de las tablas y los menús también se aplican
  ahí, como en G3 y G4.
- **Radio de 24 px:** pasa a `var(--radius-xl)`.
- **Relleno de las celdas de `RecordTable`:** 9 × 12 px (DESIGN.md: 9 a 12 px).

**Anotado**
- **Superficies de Nueva venta todavía con el estilo viejo** (radio 8 y grises): `.sale-card`,
  `.sale-reviewed-payments`. Van en P2 y P3, como Tareas y Recibir.
- **Popup con ancho máximo de 340 px (DESIGN.md §5, Popover):** queda para el popover de preferencias del cliente
  (F3.1).

**Pregunta para Agus**
- **¿Las tablas llevan sombra?** DESIGN.md §3.4 asigna `--shadow-soft` a "tarjetas y tablas", pero el prototipo no le
  pone sombra a las tablas. Hoy van sin sombra, como el prototipo.
