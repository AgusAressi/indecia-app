# G3 · Botones · review

> Carril rápido · 18/11/2026 · Rama `tp2/ui-g3-botones` · Plan general: `../plan.md` (fila G3)

## Plan acordado
- **`Button` (DESIGN.md §5):**
  - píldora;
  - primario `ink` con hover `accent`;
  - secundario blanco con `border-strong`;
  - peligro con borde y texto rojos;
  - alto de 38 px y tamaño nuevo `lg` de 44 px.
- **Las clases viejas** `.primary-button`, `.secondary-button` y `.text-button` toman los mismos valores.

## Qué cambió
**`ui/components.css`**
- **Todas las variantes:** radio `full`.
- **Primario:** `ink`, con la sombra liviana de §3.4 y hover `accent`.
- **Secundario:** `surface` con borde `border-strong` y hover `surface-3`.
- **Terciario:** sin borde, en `text-2`.
- **Peligro:** fondo blanco con borde y texto en `tag-red` (4,9:1); hover `tag-red-bg`.
- **Tamaños:**
  - `sm`: 28 px;
  - `md`: 38 px;
  - `lg`: 44 px, nuevo, con letra de 15 px;
  - en pantallas angostas o táctiles, `md` y `lg` miden al menos 44 px (DESIGN.md §8).

**`ui/Button.tsx`:** acepta `size="lg"`.

**`modules.css`:** las clases viejas toman los mismos valores, con 44 px en el celular. `.text-button` queda como el
terciario chico, de 28 px.

**`ui/Playground.tsx`:** un ejemplo del botón `lg`.

## Desvíos menores (los decidí yo)
- **`sm` pasa de 24 a 28 px en escritorio;** en el celular mide 44 px (ver Revisión). Las pantallas que ya tenían
  reglas propias de 44 px en el celular las mantienen.
- **Foco:** sigue con el contorno verde de 2 px, no con el `--ring` de DESIGN.md §3.1. Se ve igual de bien sobre `ink`
  y no cambia el comportamiento.
- **Botones propios de cada pantalla** (por ejemplo, las pestañas de Compras o los chips de Ventas) no se tocan: van en
  los PR de pantalla.

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 142 de 142.

## Capturas (`capturas/`)
- **Las 15 secciones de la dueña y Cambiar contraseña**, en escritorio y celular: `*-01` a `*-16`.
- **Prototipo, para comparar:** `*-00-*`.
- **Playground** con todas las variantes: `*-17`.
- **Pantalla de ingreso:** `*-18`.

**Medido en todas:**
- los botones `md` y los viejos miden 38 px en escritorio;
- en el celular, todos los botones miden al menos 44 px;
- ningún texto de botón se corta;
- ninguna página se desborda a lo ancho.

## Revisión
**`revisor`: sin bloqueantes.**

**Corregido**
- **Objetivos táctiles de 44 px en el celular (DESIGN.md §8)** para todos los botones dentro de la app:
  - `sm`, `.text-button` y "…" de las filas de las tablas;
  - la regla del celular para los botones viejos usaba `:where()`, que no suma especificidad, y perdía contra la regla
    base de `.text-button`. Ahora usa `:is()`;
  - medido con un script en el celular: en Cobros y en Productos no queda ningún botón de menos de 44 px.
- **Columna de acciones de la tabla:** pasa de 40 a 56 px.
- **Botón "Ingresar"** de la pantalla de ingreso: también en `ink` y píldora (`login.css`). Captura `*-18-ingreso`.
- **Captura del Playground** renombrada a `*-17-playground-botones`.

**Anotado para los PR de pantalla y para G4**
- **En el celular, las filas de Productos y stock quedan altas:** cada fila tiene seis acciones apiladas de 44 px. Lo
  que corresponde es un menú "…", como en Clientes y proveedores, pero eso cambia la pantalla.
- **Campos de 32 px al lado de botones de 38 px:** se emparejan en G4 (campos).
- **Botones de solo ícono:** cerrar un panel y la hamburguesa del celular quedan ovalados. Se ve bien, y DESIGN.md no
  pide que sean círculos.
- **Pestaña elegida de Ventas:** pierde su fondo en hover. Ya pasaba antes; va en el PR de Ventas.
