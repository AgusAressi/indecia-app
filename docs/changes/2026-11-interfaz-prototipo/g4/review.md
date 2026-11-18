# G4 · Campos y etiquetas · review

> Carril rápido · 18/11/2026 · Rama `tp2/ui-g4-campos` · Plan general: `../plan.md` (fila G4)

## Plan acordado
- **`TextInput`:** radio `lg`, fondo `surface-2`, borde `border-strong`, error en rojo con ícono y variante `search` en
  píldora.
- **`Badge`** en píldora, y **`Checkbox`**.
- **Las reglas viejas** de `input`, `select` y `label` toman lo mismo.

## Qué cambió
**`ui/TextInput.tsx`**
- **Prop `error`:** pone `aria-invalid`, borde y fondo rojos, y debajo un mensaje con ícono y `role="alert"`, unido al
  campo por `aria-describedby` (DESIGN.md §5 y §7). La pantalla decide el texto.
- **Prop `variant="search"`:** buscador en píldora.

**`ui/components.css`**
- **Campo:**
  - 38 px de alto, como los botones de G3; 44 px en el celular;
  - radio `lg`, fondo `surface-2` y borde `border-strong`;
  - hover con borde `text-3`;
  - el ícono, centrado.
- **Etiqueta del campo:** 12,5 px en `text-2`.
- **Ayuda:** 12 px en `text-2`.
- **Mensaje de error:** el ícono en rojo y el texto en el color principal, en 600, igual que `Alert`.
  - El rojo de los tags sobre el degradé del fondo da entre 4,2 y 4,5:1 y no llega a AA en todos los puntos.
  - El estado igual se lee en el ícono, en el borde y fondo rojos del campo y en el texto.
- **`Badge`:** píldora, 11,5 px en 600 (DESIGN.md §5), con los mismos colores.
- **`Checkbox`:** 18 px con borde `border-strong`; 20 px en el celular.

**`modules.css`, campos viejos:**
- los mismos valores que `TextInput`;
- `select` en píldora (DESIGN.md §3.3, "selectores");
- `[aria-invalid="true"]` se ve en rojo;
- etiquetas en `text-2`;
- los `radio` quedan fuera de la regla de campo, igual que las casillas.

**`ui/Playground.tsx`:** buscador en píldora, un campo con error, un campo deshabilitado y una casilla.

## Desvíos menores (los decidí yo)
- **El buscador en píldora no lleva el botón circular de búsqueda adentro.** Ese botón es una acción, y cada pantalla ya
  tiene su botón "Buscar". Se suma en los PR de pantalla si hace falta.
- **Ninguna pantalla usa todavía `error` ni `variant="search"`.** Los errores actuales de cada pantalla siguen como
  están, hasta su PR.
- **Texto del error en el color principal** y no en rojo, por contraste (ver arriba).

## Diferencias con el prototipo (manda DESIGN.md)
- **El prototipo dibuja los campos con radio de 14 px y 36 px de alto.** Acá el radio es el mismo y el alto es de
  38 px, para emparejar con los botones (DESIGN.md: "alto 36–40 px").

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 142 de 142.

## Capturas (`capturas/`)
- **Las 15 secciones de la dueña, Cambiar contraseña y el ingreso**, en escritorio y celular.
- **Prototipo:** `*-00-*`.
- **Playground con los campos:** `*-17-playground-campos`.

**Medido en todas:**
- los campos miden 38 px en escritorio y 44 px en el celular;
- ninguna etiqueta se corta;
- ninguna página se desborda a lo ancho.

**Visto al pasar, va en G5:** el nombre clicable de cada fila en Clientes y proveedores (`.ui-row-button`) mide 15 px.

## Revisión
**`revisor`: sin bloqueantes.**

**Corregido**
- **Recibir mercadería en el celular:** `receiving.css` fijaba `top:14px` en los íconos de los campos y los dejaba
  arriba. Se quitó y quedan centrados (`celular-06`).
- **Descuento del pago (`.sale-discount-control`):** medía 30 px en el celular. Ahora mide 44 px en pantallas táctiles.
- **Carrito:** el relleno lateral de sus campos pasa a 8 px (antes 10, y 12 con G4), para que la cantidad y el descuento
  entren enteros.
  - Verificado con una línea de granel de 1,250 kg en escritorio y celular: el valor entra entero.
  - Captura `*-19-carrito-granel`.
- **Campos de la pantalla de ingreso:** toman el estilo de G4 (`surface-2`, `border-strong`, radio `lg`, 44 px).

**Para que decida Agus**
1. **Contraste de tres colores de etiqueta**, a 11,5 px en 600:
   - verde `#00824D`: 4,36:1;
   - amarillo `#A06E00`: 4,15:1;
   - naranja `#D14E00`: 3,87:1.

   Ya estaban por debajo de 4,5:1 antes de G4. DESIGN.md §5 dice "sin cambios de color" y §3.1 dice "ningún texto por
   debajo de 4,5:1": las dos reglas chocan. Propuesta: oscurecer esos tres tokens en un PR chico propio.
2. **Borde de los campos:** `border-strong` sobre `surface-2` da 1,38:1, debajo del 3:1 de WCAG 1.4.11. Lo fijan
   DESIGN.md y el prototipo. El fondo de color del campo ayuda a distinguirlo.

**Anotado para los PR de pantalla**
- **Campos generales de la venta:** siguen con fondo gris en escritorio (`sale-editor.css`), y parecen deshabilitados.
  Ya pasaba antes.
- **Mensaje de error:** monta el `role="alert"` junto con su texto, y algunos lectores de pantalla pueden no anunciarlo.
  Hoy no lo usa ninguna pantalla; se revisa cuando una lo use.
