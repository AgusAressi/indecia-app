# G2 · Encabezado de módulo · review

> Carril rápido · 18/11/2026 · Rama `tp2/ui-g2-encabezado` · Plan general: `../plan.md` (fila G2)

## Plan acordado
- **`ModuleHeader`** con antetítulo, título 28/700, metadato a la derecha y ruta opcional (DESIGN.md §3.2 y §4).
- **Encabezados viejos** (`.page-heading`, `.eyebrow`, `h1`) con el mismo estilo.
- **Relleno del módulo** de §3.6.

## Qué cambió
**`ui/ModuleHeader.tsx`**
- **Props nuevas, todas opcionales:** `eyebrow`, `meta` y `breadcrumb`.
- **`description` también pasa a ser opcional:** el prototipo no la usa, pero todas las pantallas actuales la pasan y se
  mantiene.
- **La ruta** va en un `<nav aria-label="Ruta">`.

**`modules.css`**
- **Título 28/700:** con `--text-display`, que ya existía, `letter-spacing: -0.02em` y color `text`.
- **Antetítulo:** 12,5 px en `accent`.
- **Descripción:** en `text-2`.
- **Metadato:** 13 px y tabular.
- **Ruta:** 12 px, con enlaces subrayados en `accent`.
- **Relleno del módulo:** 24 / 28 / 28 px; en el celular, 20 / 16 / 24 px.
- **Celular:** el encabezado va en una columna y las acciones a la derecha.
- **Reglas viejas:**
  - el título vale para cualquier `h1` dentro de la app, así que "Cambiar contraseña" deja Georgia;
  - el `.eyebrow` viejo vuelve a mostrarse, con el estilo del antetítulo.

**Textos:** los cinco antetítulos viejos pasan de mayúsculas a oración, porque DESIGN.md §3.2 reserva las mayúsculas para
las etiquetas de sección:
- "Cuentas corrientes";
- "Bienvenido a Indecia";
- "Cuidá tu acceso";
- "Mercadería y obligaciones";
- "Administración del dinero".

**`ui/Playground.tsx`:** un ejemplo con ruta, antetítulo, metadato y acciones.

**Ninguna pantalla usa todavía `eyebrow`, `meta` ni `breadcrumb`.** Se usan en los PR de pantallas: por ejemplo, Inicio
con la fecha, y el detalle de vencimientos con la ruta.

## Desvíos menores (los decidí yo)
- **Las acciones van arriba, a la altura del título,** y no alineadas abajo como en el prototipo. La app tiene una
  descripción debajo del título, y alineadas abajo quedarían a la altura de la descripción.
- **Por ahora, cinco pantallas tienen antetítulo y las demás no** (las que usan el encabezado viejo). Se emparejan en
  los PR de pantallas. El antetítulo es opcional según DESIGN.md §4.
- **La separación debajo del encabezado** pasa de 28 a 20 px, cerca de los 18 px entre bloques de §3.6.

## Diferencias con el prototipo (manda DESIGN.md)
- **El prototipo no tiene descripción debajo del título; la app sí.** Se mantiene: es ayuda que hoy existe.

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 142 de 142.

## Capturas (`capturas/`)
- **Las 15 secciones de la dueña y Cambiar contraseña,** en escritorio (1280 × 860) y celular (390 × 844): `*-01` a
  `*-16`. En todas se midió:
  - el título en Inter 28/700;
  - ninguna página se desborda a lo ancho.
- **Prototipo, para comparar:**
  - `*-00-prototipo-inicio`: antetítulo, título, fecha y acciones;
  - `*-00-prototipo-detalle-con-ruta`: vencimientos de un producto, con la ruta.
- **Playground con el encabezado completo:** `*-17-playground-encabezado`.

## Revisión
**`revisor`: sin bloqueantes.**

**Corregido**
- **El estilo del título pisaba el saludo del ticket de venta** ("¡Gracias por tu compra!"): lo pasaba de 23/500 a
  28/700.
  - La regla quedó acotada a `.ui-module-header h1`, `.page-heading h1` y `.form-panel > h1`.
  - Verificado en el navegador: el saludo vuelve a 23 px / 500.
- **Antetítulo con peso 600,** como pide DESIGN.md §3.2 (estaba en 500).
- **Enlaces de la ruta de 24 px de alto,** para que se puedan tocar.
- **Comentario de la prop `breadcrumb`:** la página actual va como texto, sin enlace.
- **Antetítulo oculto de la pantalla de ingreso** también en oración ("Bienvenido").

**Recapturado:** todas las capturas, después de las correcciones.
