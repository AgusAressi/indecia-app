# UI-C · Los tres contrastes pendientes de DESIGN.md

> Rama `tp2/ui-contrastes` desde `main` (`d33459f`). Es un PR chico, solo de color, pedido por Agus el 10/11/2026.
> Estado: **aprobado por Agus el 11/11/2026, tal cual**, con verificación de carril rápido.

## Medición actual
Medí el contraste en el navegador, sobre el fondo efectivo de cada elemento: el color de fondo del ancestro, con las
transparencias compuestas. Los datos son ficticios, de `indecia_flow_ui_dev`. Usé la fórmula de contraste de WCAG 2.

| Texto | Regla | Dónde aparece | Color | Contraste (blanco · fila con hover) |
|---|---|---|---|---|
| "Sin dato" | `.ui-empty` (`components.css:30`) | Personas: celdas de texto, email, teléfono y badge vacías (`ui/cells`) | `gray-8` `#B3B3B3` | 2,10 · 2,01 |
| "Sin código" | `.products-missing` (`products.css:2`) | Productos: columna Barras | `#71806C` | 4,19 · 4,02 |
| Placeholder de `ui-input` | `.ui-input::placeholder` (`components.css:23`) | Personas: búsqueda | `gray-8` `#B3B3B3` | 2,10 · — |
| Placeholder del resto de los campos | No hay regla: usa el del navegador | Ventas (filtros), nueva venta (buscar producto), productos (búsqueda), caja ("Importe real") | Chrome `#757575` | 4,61 · — |

**El último caso no aparecía en DESIGN.md.** Esos campos dependen del navegador:
- en Chrome pasan raspando (4,61:1);
- en Safari (iPhone) y en Firefox el placeholder es más claro, por debajo de 4,5:1. Firefox, además, le aplica una
  opacidad de 0,54.

Por eso propongo fijarlo para todos los campos y no solo para `ui-input`.

**Fondos donde aparecen** (contra todos se mide el mínimo de 4,5:1):
- blanco `#FFFFFF`;
- fila con hover `#FAFAFA` (`rgba(0,0,0,.02)` sobre blanco);
- `gray-2` `#F5F5F5`;
- `surface-2` `#F7FAF5`;
- campo deshabilitado `gray-3` `#F3F3F3` y, en las pantallas legacy, `#F2F4EF`. WCAG exime los controles
  deshabilitados, pero igual se miden.

## Propuesta
**Un solo color para los tres:** `--color-text-3` `#626962`.
- Es el token que se definió en UI-T como el valor más claro, con el tono de la paleta, que pasa 4,5:1 en todos los
  fondos de la app.
- No hace falta un color nuevo.

| Fondo | `#626962` |
|---|---|
| Blanco | 5,65 |
| Fila con hover | 5,41 |
| `gray-2` | 5,18 |
| `surface-2` | 5,37 |
| Campo deshabilitado `gray-3` | 5,09 |
| Campo deshabilitado legacy | 5,10 |

**Cambios:**
1. **`.ui-empty`:** pasa a `color: var(--color-text-3)`. Sigue en peso regular. El valor cargado de la celda va en
   `gray-12` (`#333333`), así que "Sin dato" sigue viéndose como ausencia.
2. **`.products-missing`:** pasa a `color: var(--color-text-3)`.
3. **Placeholder de todos los campos:**
   - la regla `.ui-input::placeholder` pasa a ser una sola, `::placeholder{color:var(--color-text-3);font-style:italic;opacity:1}`,
     en `@layer components`, así cubre también los campos legacy y los de `.ui-main`;
   - **cursiva:** distingue el texto de ejemplo de un valor cargado, que va en `gray-12`, regular y sin cursiva. No
     depende solo del color;
   - **`opacity:1`:** anula la opacidad que Firefox le pone por defecto, que bajaría el contraste medido.
4. **`DESIGN.md`:**
   - se sacan los tres casos de la lista de pendientes (§ "Jerarquía del texto");
   - en el inventario de componentes, para los campos, se anota: "placeholder en `text-3` y cursiva".
   - Versión v1.3.

**No entra:**
- los textos "Sin dato" que se arman como texto común: `Products.tsx:29` y `Commerce.tsx:35`. Ya van en el color de
  la celda y pasan;
- el color de texto de los campos deshabilitados (`gray-8` en `modules.css:10`, `#687562` en `styles.css:3`). WCAG
  lo exime y no está en la lista.

## Verificación
- **Medición antes y después**, con el mismo script, en todas las pantallas donde aparecen: Personas, Productos,
  Ventas, Nueva venta, Caja, Cobros, Gastos, Compras, Cuentas y Descuentos. El resultado va en `review.md`.
- **Capturas antes y después**, en escritorio y celular:
  - Personas, con "Sin dato" y el placeholder de la búsqueda;
  - Productos, con "Sin código" y el placeholder;
  - filtros de Ventas;
  - Nueva venta, con la búsqueda de producto;
  - Caja, con "Importe real".
- **Comandos:** `npm run typecheck`, `npm test` y `npm run build`, una sola vez antes del commit. No se corren los
  `verify-*.mjs`, porque el cambio es solo de CSS y no toca la API ni la base.
- **Revisión:** `revisor`. No corresponde `seguridad`, porque no toca dinero, permisos ni datos personales.
