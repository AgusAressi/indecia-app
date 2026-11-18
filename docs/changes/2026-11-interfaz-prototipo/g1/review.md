# G1 · Barra lateral al estilo del prototipo · review

> Carril rápido · 18/11/2026 · Rama `tp2/ui-g1-barra-lateral` · Plan general: `../plan.md` (aprobado por Agus el 18/11/2026)

## Plan acordado
- **Barra clara** (`tone="neutral"`, DESIGN.md §4): la sección activa en píldora `ink`, hover `surface-3`, títulos de
  sección en mayúsculas `text-3`, avatar `ink` y logo en verde Indecia.
- **Prop `count`** en el ítem, solo visual: la app todavía no le pasa ningún número (decisión 2 del plan).
- **Textos aprobados (§6.1 del plan):** "Personas" pasa a "Clientes y proveedores" y la sección "Administración" pasa a
  "Gestión".

## Qué cambió
- **`ui/Sidebar.tsx`:**
  - prop `count`: se muestra solo si es mayor que cero, y el lector de pantalla lo anuncia como "Tareas, 3 pendientes";
  - el nombre y la etiqueta "En preparación" van en una columna.
- **`ui/components.css`:** estilos de la barra, de la barra superior y del panel del celular con los tokens de DESIGN.md.
- **`brand.css`:** el logo va en verde sobre la barra clara y en blanco solo con `tone="accent"`, que sigue disponible en
  el componente.
- **`main.tsx`:** `tone="neutral"` y los dos textos nuevos.
- **Otros textos:**
  - `People.tsx`: el título de la pantalla pasa a "Clientes y proveedores";
  - `Procurement.tsx` y `Receiving.tsx`: los avisos que mandaban a "Personas" ahora mandan a "Clientes y proveedores";
  - `scripts/verify-abm-browser.mjs`: busca el botón por el nombre nuevo.
- **`ui/Playground.tsx`:** un ítem con contador, para ver el componente.

## Desvíos menores (los decidí yo)
- **Nombres largos en dos renglones, en vez de cortarlos.** "Compras y proveedores", "Descuentos y parámetros" y
  "Vencimientos por categoría" no entran en 220 px con la píldora. El prototipo hace lo mismo.
- **"En preparación" abajo del nombre.** Al costado cortaba "Reportes".
- **Barra de scroll fina en la barra lateral**, y oculta cuando está colapsada. Con la dueña y la administración, la
  lista es más alta que la pantalla de 800 px, y la barra gruesa le comía ancho a los nombres.
- **Barra colapsada de 48 px** (antes 40), para que entre la píldora del ítem activo.
- **Relleno del ítem de 7 × 10 px**, no de 8 × 12 px como dice DESIGN.md §4. Es para que los nombres entren en 220 px.
- **En el menú del celular**, los ítems y el usuario miden 44 px de alto (DESIGN.md §8, objetivos táctiles).
- **Sombra del ítem activo y fondo translúcido del contador sobre `ink` como valores sueltos.** DESIGN.md §3.4 describe
  esta variante liviana de `--shadow-raised` pero no le da un token. Si se repiten en G2, se crea uno.

## Diferencias con el prototipo (manda DESIGN.md; para que decidas)
1. **El prototipo enmarca la app en una tarjeta redondeada**, con un panel de notas al costado. Es el marco de
   presentación del prototipo. La app ocupa toda la pantalla, como hasta ahora. DESIGN.md §3.3 menciona `--radius-2xl`
   para el "contenedor de la app", pero §4 dibuja la barra pegada al borde. **No lo apliqué.**
2. **En el celular, el prototipo no tiene menú:** solo muestra el logo. La app mantiene el botón ☰ y el panel lateral
   (DESIGN.md §4: "comportamiento actual de `Sidebar`"), porque quitarlo dejaría sin navegación al celular.
3. **Lo que tiene el prototipo y la app no:**
   - la etiqueta "TP1" en los ítems nuevos, que es una marca del prototipo;
   - los contadores con datos (decisión 2);
   - los ítems que todavía no existen: Take away, Precios a confirmar y Migración.
4. **La sección "Gestión"** mantiene los ítems que la app ya tiene, distintos de los del prototipo: Descuentos y
   parámetros, Vencimientos por categoría, Control de stock, Pérdida por mermas y Usuarios. **No se quitó ninguno.**

## Contraste medido (en la app, escritorio y celular)
| Elemento | Contraste |
|---|---|
| Ítem activo (blanco sobre `ink`) | 13,58:1 |
| Ítem inactivo (`text-2` sobre `sidebar`) | 5,62:1 |
| Título de sección (`text-3` sobre `sidebar`) | 5,28:1 |

En la barra no quedan nombres cortados y la página no se desborda a lo ancho.

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 142 de 142.

## Capturas (`capturas/`)
Prototipo y app lado a lado, en escritorio (1280 × 860) y celular (390 × 844):

| Qué | Prototipo | App |
|---|---|---|
| Inicio, dueña | `*-1-prototipo-inicio-duena` | `*-1-app-inicio-duena` |
| Tareas activa, dueña | `*-2-prototipo-tareas-duena` | `*-2-app-tareas-duena` |
| Inicio, vendedora | `*-3-prototipo-inicio-vendedora` | `*-3-app-inicio-vendedora` |
| Barra colapsada (escritorio) | — | `escritorio-4-app-colapsada-duena` |
| Menú abierto (celular) | — | `celular-4-app-menu-abierto-duena`, `celular-5-app-menu-abierto-vendedora` |

## Revisión
**`revisor`: sin bloqueantes.**

**Corregido**
- **Ítems del menú del celular a 44 px.**
- **Contador en singular cuando vale 1:** "1 pendiente".
- **Selector del logo blanco** acotado a la barra con `tone="accent"`.
- **`caption` de la tabla de Clientes y proveedores** con el nombre nuevo.
- **Plan general:** este PR se mergea después del PR del plan (#40, ya en `main`).

**Anotado sin cambiar**
- **El tono `accent`** ya no lo usa la app y no tiene reglas propias para el contador ni la sombra. Se ajusta si alguna
  vez vuelve.
- **Con la barra colapsada, el contador** se lee en el `title` y en el nombre accesible, pero no se ve. DESIGN.md no lo
  define; queda para cuando la app le pase números (decisión 2).
