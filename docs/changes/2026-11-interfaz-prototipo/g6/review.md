# G6 · Componentes nuevos, parte 1 · review

> Carril rápido · 18/11/2026 · Rama `tp2/ui-g6-tarjetas` · Plan general: `../plan.md` (fila G6)

## Plan acordado
- **`Card`, `KpiCard`** (`default` y `hero`), **`LockNote`** y **estado vacío**.
- **Sin estado propio**, con su entrada en el Playground.

## Qué cambió
**`ui/Card.tsx`: tarjeta**
- `surface`, borde `border`, radio `xl`, `--shadow-soft` y relleno de 18 × 20 px.
- Título 15/600 en `h2` o `h3` (`headingLevel`); con `as="section"`, la región toma ese título como nombre.
- Descripción y acciones a la derecha, opcionales.

**`ui/KpiCard.tsx`: tarjeta de número**
- Ícono en un círculo de 36 px (`accent-soft` y `accent`).
- Botón circular de 34 px para ir al detalle, con nombre accesible "Ver detalle de…". Mide 44 px en el celular.
- Etiqueta en 13,5 px, monto en 26/700 tabular y detalle en 12,5 px.
- **`variant="hero"`:**
  - degradé `ink` → `ink-2` a 140°;
  - texto blanco al 80 %;
  - botón blanco.
- **No calcula ni formatea, y no decide quién lo ve:** la pantalla pasa el valor listo y controla el rol (RN-COM-04).

**`ui/LockNote.tsx`: bloqueo por rol**
- Franja `surface-3` con candado.
- Es solo aviso: el permiso lo controla el servidor.

**`ui/EmptyState.tsx`: estado vacío (DESIGN.md §5 y §7)**
- Ícono verde de 28 px (`tag-green`, el verde de "ok" del prototipo), título y una línea.
- Para "Sin acceso", la pantalla pasa el candado como ícono.

**Archivos que acompañan**
- **`ui/index.ts`:** exporta los cuatro.
- **`ui/Playground.tsx`:** una sección "Tarjetas" con:
  - una tarjeta destacada y dos comunes;
  - una tarjeta con acciones y `LockNote`;
  - una tarjeta con estado vacío.

  Todos los datos son ficticios.
- **`ui/playground.css`:** la grilla de la sección.

**Ninguna pantalla los usa todavía.** Entran en los PR de pantalla, empezando por Inicio (P1).

## Desvíos menores (los decidí yo)
- **El estado vacío se llama `EmptyState` (`.ui-empty-state`),** no `ui-empty`: `.ui-empty` ya es el "Sin dato" de las celdas
  (UI-C), y no se toca.
- **No agregué una grilla de tarjetas de número a `ui/`.** La disposición (2, 3 o 4 columnas) la arma cada pantalla.
  Con P1 se ve si conviene un componente.

## Contraste medido
| Elemento | Contraste |
|---|---|
| Etiqueta y detalle de la destacada (blanco al 80 %) sobre `ink-2` | 5,08:1, la peor parte del degradé |
| Texto de `LockNote` sobre `surface-3` | 5,30:1 |

**Botón de detalle:** 34 × 34 px en escritorio y 44 × 44 px en el celular. Ninguna página se desborda.

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 142 de 142.

No hay tests nuevos: son componentes sin estado ni reglas de negocio.

## Capturas (`capturas/`)
- **Prototipo:**
  - `*-00-prototipo-tarjetas`: los números del local de Inicio;
  - `*-00-prototipo-estado-vacio`: Inicio con "Ver estado vacío".
- **App:**
  - `*-01-playground-tarjetas`, en escritorio y celular;
  - `celular-02`: el resto de la sección.

## Revisión
**`revisor`: sin bloqueantes.**

**Corregido**
- **`Card` tenía siempre un `h2`:** ahora tiene `headingLevel` (2 o 3). En el Playground usa 3, porque va dentro de una
  sección con `h2`.
- **`Card` se anunciaba siempre como región:** ahora es `div` por defecto, con `as="section"` para cuando sí conviene.
  Con muchas tarjetas, como en Inicio, no se llena de regiones.
- **Sombra de la destacada:** usa `--shadow-raised`.
- **README de `ui/`:** explica los cuatro componentes, incluido que `KpiCard` y `LockNote` no deciden permisos.
- **Comandos:** corridos con Node 24.22.1 (`.nvmrc`).

**Desvíos anotados**
- **`KpiCard` solo tiene `onOpen`, sin `href`:** la navegación de la app es por estado, no por URL. Si algún día hay
  rutas, se suma `href`.
- **`.ui-empty-state` en lugar del `ui-empty` de DESIGN.md §5,** para no pisar el "Sin dato". La fila de DESIGN.md se
  actualiza en el próximo PR de docs.
- **`white` como literal** en la destacada, igual que en el prototipo: no hay token para el blanco.
