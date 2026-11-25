# Cobros, Ventas y Pérdida por mermas · review

> Carril rápido · 24/11/2026 · Rama `tp2/ui-cobros-ventas-mermas` · Orden de Agus (paso 3) · Origen:
> `../2026-11-interfaz-prototipo/c1/review.md` §4

## Plan acordado
- **Ventas (listado):** las pestañas "Ventas del sistema / Histórico Loguisoft" en píldora, sin perder el fondo con el
  mouse encima.
- **Cobros:** el turno en una tarjeta con un botón de verdad, y las tarjetas de los medios de pago sin `!important`.
- **Pérdida por mermas:** los tres totales en `KpiCard` y aire antes de "Bajas con costo".

## Qué cambió
**Ventas (`sales.css`)**
- **Las pestañas van en píldora,** como el filtro de Tareas:
  - fondo `surface-3`;
  - la elegida, en `ink` con texto blanco;
  - 44 px de alto en el celular.
- **La elegida mantiene su fondo con el mouse encima.** Los selectores llevan el prefijo `.sales-list` y le ganan al hover
  de `.ui-button` (G3).
- **La vendedora** sigue sin ver las pestañas.

**Cobros (`Commerce.tsx`, `commerce.css` y `modules.css`)**
- **La línea del turno pasa a una tarjeta** (radio xl, borde y sombra suave):
  - "Actualizar turno y cuentas" pasa de enlace de texto a `Button`, con ícono;
  - en el celular, el botón va a todo el ancho y mide 44 px.
- **Las tarjetas de los medios de pago** salen de la capa `legacy` y pierden los cuatro `!important`.
  - Van en `components`, con tokens: borde, radio lg, relleno de 16 px (12 en el celular) y fondo `surface`.
  - Alcanza con la clase porque el reseteo de `fieldset` de `styles.css` está en `legacy`.
- **No cambian** los textos, el estado, los handlers ni la API.

**Pérdida por mermas (`WriteOffReport.tsx` y `features/stock/stock.css`)**
- **Los totales pasan a tres `KpiCard`:** Vencido, Roto y Total del mes, este último como `hero`.
  - Van en un grupo con el nombre "Totales del mes".
- **Hay 24 px de aire** hasta "Bajas con costo".

## Desvío menor (lo decidí yo)
- **La regla `.ui-main .commerce-context` de `modules.css` se borró** y su contenido (margen y tamaño de letra) pasó a la
  regla nueva de `commerce.css`. Las dos tenían la misma especificidad, y la de `modules.css` ganaba por orden y dejaba
  la tarjeta con el fondo y el radio viejos.

## Comandos (Node 24)
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 153 de 153.

## Capturas (`capturas/`) y medidas
Con la dueña y la vendedora, con datos ficticios, a 1280 × 800 y en el celular (390 × 844):

| Pantalla | Medida | Desborde |
|---|---|---|
| Ventas | La píldora es redonda. La elegida queda en `ink` también con el mouse encima. Botones de 36 px en escritorio y 44 en el celular | No |
| Cobros | La tarjeta del turno tiene radio xl y fondo `surface`. El botón mide 38 px en escritorio y 44 en el celular | No |
| Pérdida por mermas | Tres `KpiCard`, una `hero`, y 24 px hasta "Bajas con costo" | No |

- **La vendedora** no tiene las pestañas de Ventas ni la pantalla de Pérdida por mermas, como antes.
- **La tarjeta de un medio de pago** está medida en el panel de cobro de Vender, que usa el mismo editor: borde de 1 px,
  radio de 14 px y relleno de 16 px. Cobros no muestra medios en las capturas porque la base de prueba no tiene clientes
  con deuda.

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que no cambian la lógica, la API ni el estado: `ContextStatus` conserva el texto, el `disabled` y el `onClick`;
- que las reglas no se escapan a otras pantallas, Vender incluida;
- que los tokens existen y que no queda ningún `!important` en `commerce.css`;
- RN-COM-04: la vendedora sigue sin las pestañas de Ventas, y Pérdida por mermas se filtra por `stock.adjust` en el menú
  y en el servidor.

**Corregido**
- **El estilo del texto del turno también tomaba los avisos** de error y de "sin cuentas" de la misma tarjeta. Ahora
  excluye `.message` y `.error-message`.
- **Se borraron las reglas viejas de `.commerce-context` de la capa `legacy`,** que ya no tenían efecto.
- **En el celular, la píldora de Ventas va a todo el ancho,** con las dos opciones del mismo tamaño, como en Tareas.

**Anotado (para decidir Agus)**
- **`ui/SegmentedControl` ya existe** (DESIGN.md §5) y las pestañas de Ventas y de Tareas copian la píldora a mano. Pasar
  a ese componente cambia la semántica, porque pasan de botones con `aria-pressed` a un grupo de radios con flechas. Eso
  es lógica de componente y queda fuera del carril rápido. Se puede hacer más adelante, Ventas y Tareas juntas.
