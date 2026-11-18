# G7 · Componentes nuevos, parte 2 · review

> Carril rápido · 18/11/2026 · Rama `tp2/ui-g7-listas` · Plan general: `../plan.md` (fila G7)

## Plan acordado
- **`AttentionList`, `CheckList` y `SegmentedControl`**, controlados por el padre y sin estado propio.
- **Con su entrada en el Playground y tests de teclado.**

## Qué cambió
**`ui/AttentionList.tsx`: "Qué pide atención" (DESIGN.md §5)**
- **Bloque:** degradé `ink` → `ink-2`, radio `2xl`.
- **Encabezado:**
  - antetítulo, por ejemplo "Hoy · revisión de las 06:00", en mayúsculas al 80 % de blanco;
  - título 22/700;
  - píldora blanca con la cantidad: "4 pendientes", "1 pendiente" o "todo al día".
- **Lista blanca de 20 px:** cada pendiente lleva un ícono en un círculo del color del estado (`tag-*`), título, detalle y
  chevron.
  - Todo el renglón es un botón que lleva a su pantalla.
  - Sin `onOpen`, el renglón no es un botón.
- **Pie opcional** "Ver todas las tareas".
- **Lista vacía:** muestra su texto.
- **No arma los pendientes ni decide quién ve cuáles:** la pantalla pasa los que ese rol puede ver (la vendedora no ve
  precios a confirmar).

**`ui/CheckList.tsx`: lista para tildar**
- Casilla de 20 px, título, detalle y cantidad a la derecha, y tachado al tildar.
- Controlada: `checked` viene del padre y `onToggle` solo avisa.

**`ui/SegmentedControl.tsx` y `ui/segmented.ts`: selector segmentado**
- Píldora `surface-3` con las opciones en píldora, y la elegida en `ink`.
- Semántica de grupo de radios (`radiogroup`, `radio` y `aria-checked`) con foco itinerante: Tab entra a la opción
  elegida.
- Teclado: flechas, Inicio y Fin, salteando las deshabilitadas. La lógica está en `segmentKeyTarget`, una función pura.

**`ui/index.ts`:** exporta los tres y el tipo `SegmentOption`.

**`ui/Playground.tsx`:** una sección "Listas y selector", con datos ficticios:
- el bloque de atención con 4 pendientes (uno sin pantalla), y otro vacío;
- un pedido para tildar;
- el selector Apertura, Cierre y Traslado (deshabilitado).

**Ninguna pantalla los usa todavía.** Inicio (P1) usa `AttentionList`, Tareas (P9) `CheckList` y Caja (P8)
`SegmentedControl`, si no cambia el flujo.

## Desvíos menores (los decidí yo)
- **El selector es un grupo de radios y no botones con `aria-pressed`, como en el prototipo:** es el patrón accesible
  para elegir una entre varias opciones, y se maneja con las flechas.
- **El antetítulo del bloque va en mayúsculas,** como en el prototipo. DESIGN.md §3.2 permite mayúsculas en las
  etiquetas "de la barra y del panel".
- **La sombra del bloque se escribió a mano** (0,18), con la variante de §3.4 para el bloque de atención: el token
  `--shadow-raised` vale 0,20.

## Medido
| Qué | Resultado |
|---|---|
| Teclado en el navegador | Con el foco en "Cierre", ← elige "Apertura" y mueve el foco; → vuelve a "Cierre" |
| Casilla | Un clic destilda el renglón y le saca el tachado |
| Alto de las opciones del selector | 32 px en escritorio y 44 px en el celular |
| Alto de los pendientes | 61 px o más |
| Antetítulo blanco al 80 % sobre `ink-2` | 4,66:1 en la peor zona |
| Desborde a lo ancho | Ninguna página se desborda |

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 146 de 146, con 4 tests nuevos de teclado en `test/ui-segmented.test.ts`.

## Capturas (`capturas/`)
- **Prototipo:**
  - `*-00-prototipo-atencion`: Inicio;
  - `*-00-prototipo-tareas`: lista para tildar;
  - `*-00-prototipo-caja`: selector Apertura y Cierre.
- **App:**
  - `*-01-playground-listas`;
  - `celular-02`: el resto de la sección.

## Revisión
**`revisor`: sin bloqueantes.**

**Corregido**
- **README de `ui/`:** una sección G7 con las props, que la pantalla filtra los pendientes por rol y que
  `segmentKeyTarget` es una función pura.
- **Selector dentro de una tarjeta:** ahora se ajusta a su contenido (`align-self:flex-start`); antes se estiraba a
  todo el ancho.
- **`role="list"` en las dos listas,** para que VoiceOver las anuncie como listas.
- **`detail` y `trailing` de `CheckList` pasan a ser texto:** van dentro de la etiqueta de la casilla y no pueden llevar
  botones ni enlaces.
- **`CheckList` deshabilitado:** sin cursor de mano.
- **`onChange` del selector:** documentado que se espera que acepte el cambio, porque el foco ya pasa con el teclado.
- **Captura con un renglón tildado y tachado:** `*-01`. La medida confirma que el tachado se va al destildar y vuelve al
  tildar.

**Desvíos anotados**
- **Foco:** contorno verde de 2 px, como el resto de `ui/`, y no el `--ring` de DESIGN.md §8. Se ve bien sobre todos
  los fondos.
  - Queda como deuda de todo `ui/`, para que Agus decida si se acepta como equivalente.
- **Lista blanca del bloque de atención con radio de 20 px,** como en el prototipo. DESIGN.md §5 pide `--radius-xl`
  (24 px) para el bloque y no fija el de la lista interna.
- **Tono `neutral` en `surface-3` y `text-2`,** como el `.dotic.gray` del prototipo, y no en `tag-gray`.

Comandos corridos de nuevo con Node 24: typecheck, build y 146 de 146.
