# UI-T · Tokens de DESIGN.md · Revisión al cerrar

> 10/11/2026. Rama `tp2/ui-tokens`. Plan: [`plan.md`](plan.md).

## Qué quedó hecho
- **`apps/web/src/ui/theme.css`:**
  - tokens nuevos de §3.1 a §3.4;
  - valores nuevos de `accent-hover`, `accent-soft` y `background-app`;
  - `--radius-lg` en 14 px;
  - `--text-display`;
  - `--ring` en `:root`, porque no es un espacio de nombres de Tailwind.
  
  El bloque pasa a `@theme static`: Tailwind v4 solo emite los tokens que se usan, y así quedan disponibles para los componentes. Se comprobó en el `build` que salen todos con los valores de DESIGN.md.
- **`apps/web/src/modules.css`:** el fondo de la app suma los dos degradés de §3.5, fijos al hacer scroll.
- **`apps/web/src/ui/components.css`:** `ui/Alert` usa `var(--radius-lg)` sin respaldo.
- **Lo que cambia a la vista:**
  - el fondo de la app (verde muy claro, con degradés);
  - el radio del aviso;
  - el hover del botón primario y el verde suave (`accent-soft`) donde se usa.
  
  Ninguna pantalla usa todavía los tokens nuevos ni las clases `rounded-*` de Tailwind.
- **La pantalla de ingreso también cambia** (`login.css` usa `--color-background-app`): pasa a `#EDF2EA` plano, sin degradé, y su botón primario toma el hover nuevo. No está en las capturas (obs. 4 del `revisor`).

## Capturas (datos ficticios)
Se tomaron con Chrome sin ventana (script del scratchpad, sin commitear), contra `indecia_flow_ui_dev` y el usuario ficticio `duena_demo`. Las pantallas solo muestran datos ficticios:
- clientes "Cliente demo con cuenta" y "Cliente demo contado";
- "Dueña de prueba";
- el producto "Budín de prueba";
- comprobantes 0002 de prueba.

En el aviso, el cobro pendiente es un registro ficticio sin cuerpo.

| Pantalla | Antes | Después |
|---|---|---|
| Inicio · escritorio | ![antes](capturas/antes/escritorio-1-inicio.png) | ![después](capturas/despues/escritorio-1-inicio.png) |
| Ventas · escritorio | ![antes](capturas/antes/escritorio-2-ventas.png) | ![después](capturas/despues/escritorio-2-ventas.png) |
| Nueva venta · escritorio | ![antes](capturas/antes/escritorio-3-nueva-venta.png) | ![después](capturas/despues/escritorio-3-nueva-venta.png) |
| Cobros · escritorio | ![antes](capturas/antes/escritorio-4-cobros.png) | ![después](capturas/despues/escritorio-4-cobros.png) |
| Caja y turnos · escritorio | ![antes](capturas/antes/escritorio-5-caja.png) | ![después](capturas/despues/escritorio-5-caja.png) |
| Aviso (`ui/Alert`) · escritorio | ![antes](capturas/antes/escritorio-6-aviso.png) | ![después](capturas/despues/escritorio-6-aviso.png) |
| Personas · escritorio | ![antes](capturas/antes/escritorio-7-personas.png) | ![después](capturas/despues/escritorio-7-personas.png) |
| Productos y stock · escritorio | ![antes](capturas/antes/escritorio-8-productos.png) | ![después](capturas/despues/escritorio-8-productos.png) |
| Ticket · escritorio | ![antes](capturas/antes/escritorio-9-ticket.png) | ![después](capturas/despues/escritorio-9-ticket.png) |
| Ingreso · escritorio | ![antes](capturas/antes/escritorio-10-ingreso.png) | ![después](capturas/despues/escritorio-10-ingreso.png) |
| Inicio · celular | ![antes](capturas/antes/celular-1-inicio.png) | ![después](capturas/despues/celular-1-inicio.png) |
| Ventas · celular | ![antes](capturas/antes/celular-2-ventas.png) | ![después](capturas/despues/celular-2-ventas.png) |
| Nueva venta · celular | ![antes](capturas/antes/celular-3-nueva-venta.png) | ![después](capturas/despues/celular-3-nueva-venta.png) |
| Cobros · celular | ![antes](capturas/antes/celular-4-cobros.png) | ![después](capturas/despues/celular-4-cobros.png) |
| Caja y turnos · celular | ![antes](capturas/antes/celular-5-caja.png) | ![después](capturas/despues/celular-5-caja.png) |
| Aviso (`ui/Alert`) · celular | ![antes](capturas/antes/celular-6-aviso.png) | ![después](capturas/despues/celular-6-aviso.png) |
| Personas · celular | ![antes](capturas/antes/celular-7-personas.png) | ![después](capturas/despues/celular-7-personas.png) |
| Productos y stock · celular | ![antes](capturas/antes/celular-8-productos.png) | ![después](capturas/despues/celular-8-productos.png) |
| Ticket · celular | ![antes](capturas/antes/celular-9-ticket.png) | ![después](capturas/despues/celular-9-ticket.png) |
| Ingreso · celular | ![antes](capturas/antes/celular-10-ingreso.png) | ![después](capturas/despues/celular-10-ingreso.png) |

El "antes" es el estado de `main`. El "después" incluye los tokens, el fondo, `text-3` y el cambio de grises (ver abajo). Las pantallas 7 a 10 se sumaron porque las toca el cambio de grises.

## Contraste
Medido por el `revisor` el 10/11/2026 con la fórmula de WCAG 2.1 (luminancia relativa, sRGB linealizado; relación = (L1 + 0,05) / (L2 + 0,05)), con `node -e`, sin redondeos intermedios. Mínimos: 4,5:1 texto normal; 3:1 texto grande (≥ 24 px, o ≥ 18,66 px en negrita) y elementos no textuales. El degradé claro (#FBFDF9) y el oscuro (#DFE9DA) de §3.5 son los extremos del fondo: el peor caso es #DFE9DA.

| Combinación | Texto | Fondo | Relación | Cumple 4,5:1 | Cumple 3:1 |
|---|---|---|---|---|---|
| `text` sobre `background-app` | #1C2620 | #EDF2EA | 13,72:1 | Sí | Sí |
| `text` sobre `surface` | #1C2620 | #FFFFFF | 15,58:1 | Sí | Sí |
| `text` sobre `surface-2` | #1C2620 | #F7FAF5 | 14,80:1 | Sí | Sí |
| `text` sobre `accent-soft` | #1C2620 | #E2EDDD | 12,91:1 | Sí | Sí |
| `text` sobre degradé #DFE9DA | #1C2620 | #DFE9DA | 12,47:1 | Sí | Sí |
| `text-2` sobre `background-app` | #5A665C | #EDF2EA | 5,30:1 | Sí | Sí |
| `text-2` sobre `surface` | #5A665C | #FFFFFF | 6,02:1 | Sí | Sí |
| `text-2` sobre `surface-2` | #5A665C | #F7FAF5 | 5,72:1 | Sí | Sí |
| `text-2` sobre `accent-soft` | #5A665C | #E2EDDD | 4,98:1 | Sí | Sí |
| `text-2` sobre degradé #DFE9DA | #5A665C | #DFE9DA | 4,82:1 | Sí | Sí |
| `text-3` sobre `background-app` | #8C978C | #EDF2EA | 2,67:1 | **No (bloqueante)** | No |
| `text-3` sobre `surface` | #8C978C | #FFFFFF | 3,03:1 | **No (bloqueante)** | Sí |
| `text-3` sobre `surface-2` | #8C978C | #F7FAF5 | 2,88:1 | **No (bloqueante)** | No |
| `text-3` sobre `accent-soft` | #8C978C | #E2EDDD | 2,51:1 | **No (bloqueante)** | No |
| `text-3` sobre degradé #DFE9DA | #8C978C | #DFE9DA | 2,43:1 | **No (bloqueante)** | No |
| `text-3` sobre `sidebar` | #8C978C | #F5F8F3 | 2,83:1 | **No (bloqueante)** | No |
| `gray-12` (texto actual) sobre `background-app` | #333333 | #EDF2EA | 11,12:1 | Sí | Sí |
| `gray-12` sobre `surface` | #333333 | #FFFFFF | 12,63:1 | Sí | Sí |
| `gray-12` sobre `surface-2` | #333333 | #F7FAF5 | 12,00:1 | Sí | Sí |
| `gray-12` sobre `accent-soft` | #333333 | #E2EDDD | 10,46:1 | Sí | Sí |
| `gray-12` sobre degradé #DFE9DA | #333333 | #DFE9DA | 10,11:1 | Sí | Sí |
| `gray-11` (texto actual) sobre `background-app` | #666666 | #EDF2EA | 5,06:1 | Sí | Sí |
| `gray-11` sobre `surface` | #666666 | #FFFFFF | 5,74:1 | Sí | Sí |
| `gray-11` sobre `surface-2` | #666666 | #F7FAF5 | 5,45:1 | Sí | Sí |
| `gray-11` sobre `accent-soft` | #666666 | #E2EDDD | 4,76:1 | Sí | Sí |
| `gray-11` sobre degradé #DFE9DA | #666666 | #DFE9DA | 4,59:1 | Sí (justo) | Sí |
| `accent` sobre `accent-soft` | #31533B | #E2EDDD | 7,15:1 | Sí | Sí |
| `accent` sobre `background-app` | #31533B | #EDF2EA | 7,61:1 | Sí | Sí |
| `accent` sobre degradé #DFE9DA | #31533B | #DFE9DA | 6,91:1 | Sí | Sí |
| Blanco sobre `accent-hover` (hover del primario) | #FFFFFF | #3C6347 | 6,85:1 | Sí | Sí |
| Blanco sobre `ink` | #FFFFFF | #1C3322 | 13,58:1 | Sí | Sí |
| `gray-9` (texto actual de ayudas) sobre `background-app` | #858585 | #EDF2EA | 3,25:1 | **No (bloqueante)** | Sí |
| `gray-9` sobre degradé #DFE9DA | #858585 | #DFE9DA | 2,95:1 | **No (bloqueante)** | No |
| `gray-9` sobre `accent-soft` | #858585 | #E2EDDD | 3,06:1 | **No (bloqueante)** | Sí |
| `gray-10` sobre `background-app` | #838383 | #EDF2EA | 3,34:1 | **No (bloqueante)** | Sí |

Referencia (no son combinaciones nuevas): `gray-9` sobre blanco ya daba 3,69:1 (no cumplía antes de este PR); el hover anterior (#24432D) con blanco daba 10,96:1; `border` (#E2E9DE) y `border-strong` (#CFD9CA) sobre blanco dan 1,24:1 y 1,46:1 (no llegan a 3:1, pero en este PR no se usan como único indicador de un control).

**Dónde se usaría lo que no cumple:**
- **`text-3` (#8C978C):** DESIGN.md §3.1 lo destina a "etiquetas de sección, ayudas" (texto de 11 a 13 px). No cumple 4,5:1 sobre ningún fondo; solo sirve como no textual sobre blanco (3,03:1). Hoy no lo usa ninguna pantalla, así que no rompe nada en este PR, pero **bloquea su adopción** en los pasos 2 a 4. Para llegar a 4,5:1 sobre el peor fondo (#DFE9DA) habría que oscurecerlo a ~#616861 (4,59:1), que queda casi igual a `text-2` (#5A665C): decisión de diseño para Agus.
- **`gray-9` / `gray-10` sobre el fondo nuevo:** ya en uso. Por ejemplo `.sales-summary-help` (`apps/web/src/sales.css:28`, 11 px, nota "Totales de todos los resultados filtrados…" debajo del resumen de Ventas, directo sobre el fondo de la app). Ya no cumplía sobre blanco (3,69:1); con el fondo nuevo baja a 3,25:1 y, cerca del degradé oscuro, a 2,95:1. Los `gray-9` que quedan dentro de tarjetas o tablas blancas no cambian.

### Después de las decisiones de Agus (segunda medición, 10/11/2026)
Misma fórmula y mismo método que la tabla de arriba. Las filas marcadas como "bloqueante" en esa tabla corresponden a los valores anteriores (`text-3` #8C978C y el texto en `gray-9`/`gray-10`), que este PR ya no usa como texto: quedan resueltas con esta segunda tabla.

| Combinación | Texto | Fondo | Relación | Cumple 4,5:1 |
|---|---|---|---|---|
| `text-3` sobre `background-app` | #626962 | #EDF2EA | 4,98:1 | Sí |
| `text-3` sobre `surface` | #626962 | #FFFFFF | 5,65:1 | Sí |
| `text-3` sobre `surface-2` | #626962 | #F7FAF5 | 5,37:1 | Sí |
| `text-3` sobre `accent-soft` | #626962 | #E2EDDD | 4,68:1 | Sí |
| `text-3` sobre degradé oscuro | #626962 | #DFE9DA | 4,52:1 | Sí (justo) |
| `text-3` sobre degradé claro | #626962 | #FBFDF9 | 5,52:1 | Sí |
| `text-3` sobre `sidebar` | #626962 | #F5F8F3 | 5,28:1 | Sí |
| `text-3` sobre `gray-2` | #626962 | #F5F5F5 | 5,18:1 | Sí |
| `gray-11` sobre `background-app` (p. ej. `.sales-summary-help`) | #666666 | #EDF2EA | 5,06:1 | Sí |
| `gray-11` sobre `surface` (tarjetas, ticket, ingreso, celdas) | #666666 | #FFFFFF | 5,74:1 | Sí |
| `gray-11` sobre `surface-2` | #666666 | #F7FAF5 | 5,45:1 | Sí |
| `gray-11` sobre `accent-soft` | #666666 | #E2EDDD | 4,76:1 | Sí |
| `gray-11` sobre degradé oscuro | #666666 | #DFE9DA | 4,60:1 | Sí (justo) |
| `gray-11` sobre degradé claro | #666666 | #FBFDF9 | 5,61:1 | Sí |
| `gray-11` sobre `gray-2` (encabezados de tabla, "Forma de pago" del ticket, resumen de caja, barra lateral en tono neutro) | #666666 | #F5F5F5 | 5,27:1 | Sí |
| `gray-11` sobre `gray-3` (#F9F9F9 dentro de botones) | #666666 | #F9F9F9 | 5,45:1 | Sí |

**Control del valor de `text-3`:** #636A63, un paso más claro con el mismo tono, da 4,46:1 sobre #DFE9DA y ya no cumple. #626962 es el más claro que cumple, como dice `DESIGN.md` v1.1.

**Texto gris fuera de este cambio que sigue sin llegar a 4,5:1** (es anterior a este PR y no lo empeora el fondo, porque va sobre blanco):
- `.ui-empty` (`apps/web/src/ui/components.css:30`, `gray-8` #B3B3B3 sobre blanco): **2,10:1**. Es el "Sin dato" de las celdas, por ejemplo Documento y Teléfono en Personas (captura 7).
- `.products-missing` (`apps/web/src/products.css:2`, #71806C sobre blanco): **4,19:1**. Es el "Sin código" de Productos (captura 8).
- Placeholder de `.ui-input` (`gray-8`): 2,10:1. Los placeholders de campos con etiqueta visible no son el único rótulo; se anota para el paso 3.
- Los estados deshabilitados (`gray-8`, #A9BFAE sobre `accent` 4,42:1) quedan exentos por WCAG 1.4.3.

Estos casos contradicen la nota nueva de `DESIGN.md` §3.1 ("Ningún texto usa un gris por debajo de 4,5:1"): o se corrigen o se ajusta la nota (decisión de Agus).

## Decisiones de Agus sobre el contraste (10/11/2026), en este mismo PR
1. **`--color-text-3`:** pasa de `#8C978C` a **`#626962`**, el valor más claro con el mismo tono que da 4,5:1 sobre todos los fondos, incluido el degradé (de 4,52:1 sobre `#DFE9DA` a 5,65:1 sobre blanco). También cambió en `DESIGN.md` §3.1 (v1.1), con el motivo: legibilidad en el mostrador. Allí también se anotó que la jerarquía entre `text-2` y `text-3` se marca con tamaño y peso, no con el color.
2. **Texto en `gray-9`/`gray-10` → `gray-11`:** 30 reglas. Solo la propiedad `color` de textos; no se tocaron bordes, separadores ni fondos. Se dejó afuera `.ui-input-icon` (ícono). No había texto en `gray-10`.
   - **Ventas** (`sales.css`): etiquetas del resumen y del detalle, y la nota bajo el resumen.
   - **Nueva venta** (`sale-editor.css`): condición del cliente, cantidad de renglones, carrito vacío, nota de acciones y precio tachado.
   - **Ticket** (`features/sales/ticket.css`): etiquetas, encabezado de la tabla, "Forma de pago", pie y nota del correo.
   - **Ingreso** (`login.css`): nota al pie.
   - **Caja y turnos y todas las tablas de los módulos** (`modules.css`): encabezados de tabla, textos chicos en celdas y etiquetas del resumen de caja.
   - **Personas** (`people.css`): pie de la tabla.
   - **Componentes** (`ui/components.css`): encabezado y estado vacío de `RecordTable` (Productos, Personas y demás tablas), etiqueta de los selectores, y títulos, ayudas y usuario de la barra lateral en tono neutro (la app usa el tono verde, que tiene sus propios colores).
   - **Playground** (`ui/playground.css`): la página de componentes.

## Lo que se había planteado (resuelto arriba)
1. **`--color-text-3` (#8C978C) no llega a 4,5:1 sobre ningún fondo:** va de 2,43 a 3,03. DESIGN.md lo destina a etiquetas de sección y ayudas. Hoy no lo usa nada, pero bloquea los pasos 2 a 4. Para llegar a 4,5:1 habría que oscurecerlo a ~#616861, casi igual a `text-2`.
2. **Ayudas en `gray-9`/`gray-10` sobre el fondo nuevo:** por ejemplo, la nota de 11 px bajo el resumen de Ventas (`sales.css:28`). Pasa de 3,69:1, que ya no cumplía sobre blanco, a 3,25:1, y a 2,95:1 cerca del degradé. La corrección mínima es pasarlas a `gray-11` (5,06:1), fuera del alcance de "tokens y fondo".

## Revisión y verificación
- **`revisor`:** sin errores de alcance.
  - `@theme static` está bien usado.
  - Las capturas tienen solo datos ficticios.
  - `surface-3` es igual al fondo de la app: hay que tenerlo en cuenta en el paso 2.
- **Verificación:**
  - typecheck; `npm test` (API 127 y 3 omitidos, web 76); build;
  - pasan los 5 `verify-*.mjs` y los 3 tests de MySQL;
  - el `build` emite todos los tokens con los valores de DESIGN.md.

## Segunda pasada del `revisor` y correcciones
- **Contraste después del cambio:** cumple 4,5:1 en todas las combinaciones medidas (subsección "Después de las decisiones de Agus" en "Contraste").
  - `text-3` #626962 da desde 4,52:1, y #636A63 ya no llegaría.
  - `gray-11` da desde 4,60:1.
- **El diff:** solo cambia la propiedad `color` de textos, en 30 reglas. Queda `gray-9` solo en `.ui-input-icon`.
- **Corregido:**
  - las capturas de Ingreso mostraban Inicio. Se rehicieron sin sesión: el script borra las cookies del navegador sin ventana;
  - el correo ficticio de la base de prueba pasó de `@gmail.com` a `@example.com`, y Personas se rehízo antes y después.
- **`DESIGN.md`:** la nota decía que ningún texto quedaba por debajo de 4,5:1, y no es cierto todavía. Quedó como objetivo, y se listan tres casos anteriores a UI-T como pendientes:
  - `.ui-empty`, 2,10:1;
  - `.products-missing`, 4,19:1;
  - el placeholder de los campos, 2,10:1.
- **Nota:** para rehacer las capturas se vació `LoginThrottle` en `indecia_flow_ui_dev`, la base desechable. Las corridas repetidas habían llegado al límite de intentos de ingreso.
- **Verificación final:**
  - typecheck; `npm test` (API 127 y 3 omitidos, web 76); build, con `--color-text-3` en `#626962`;
  - pasan los 5 `verify-*.mjs` y los 3 tests de MySQL.
