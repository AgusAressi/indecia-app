# P9 · Tareas · review

> Carril rápido · 20/11/2026 · Rama `tp2/ui-p9-tareas` · Plan general: `../plan.md` (fila P9)

## Plan acordado
- **Formulario para agregar,** en `Card`.
- **Lista con `CheckList`,** con sus etiquetas: automática y asignada.

## Desvío (lo decidí yo): sin `CheckList`
- **`CheckList` tilda directo con una casilla.** En la app, cada tarea tiene "Marcar como hecha" con un paso de
  confirmación ("Queda registrado que la hiciste vos y no se puede volver atrás"). Las automáticas tienen además el
  detalle de lotes y "Dar de baja".
- **Pasarlas a `CheckList` cambiaría el flujo y perdería funciones.** Eso no va por el carril rápido.
- **Se mantiene la estructura de hoy**, con el estilo del prototipo: tarjeta del formulario arriba, tarjetas de tareas con
  sus etiquetas y, en Hechas, el título tachado como un renglón tildado.

## Qué cambió
**Filtro Pendientes / Hechas** (`tasks.css`)
- Pasa a un selector en píldora, como las pestañas de Compras (P7).
- La opción elegida va en `ink`. Mide 44 px en el celular y en pantallas táctiles.
- Siguen siendo los mismos botones, con `aria-pressed`.

**Tarjetas** (formulario, tareas, lotes y confirmación)
- Radio xl o lg, con tokens.

**Tareas hechas**
- El título va tachado, en `text-2`. Abajo sigue "Hecha por … el …".

**"Dar de baja"** en los lotes de una tarea (`Tasks.tsx`)
- Pasa al botón de peligro, como en los lotes de un producto (P6).

**Estado vacío**
- Como `EmptyState`: superficie gris, borde punteado y radio xl.

**Inicio** (`HomeTasks`) usa el mismo archivo, pero no las clases que cambiaron.

## No entra en este PR
| Del prototipo | Por qué no entra |
|---|---|
| Casilla para tildar la tarea (`CheckList`) | Ver el desvío: la app confirma antes de marcarla y muestra lotes |
| Botón "Abrir" en cada tarea (lleva a la pantalla de la tarea) | Navegación nueva |
| Etiqueta "prioridad 2" | No existe en el modelo |
| Botón "Ver estado vacío" | Es del prototipo, para mostrar el diseño |

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 148 de 148.

## Capturas (`capturas/`)
Prototipo y app, en escritorio (1280 × 860) y celular (390 × 844), con datos ficticios. Para mostrar "Hechas", la
tarea "Revisar heladera" se marcó como hecha en la base de prueba. El script abre la confirmación, pero no la confirma.

| Qué | Prototipo | App |
|---|---|---|
| Pendientes | `*-0-prototipo-tareas` | `*-duena-1-app-pendientes` y `*-vendedora-1-app-pendientes` |
| Lista de tareas | | `*-duena-2-app-lista` |
| Lotes de la tarea automática | | `*-duena-3-app-lotes` |
| Confirmación de "Marcar como hecha" | | `*-duena-4-app-confirmar` |
| Hechas (título tachado) | | `*-duena-5-app-hechas` |

**Medido:** sin desborde en ninguna de las dos medidas.

**Agus vio la pantalla en el navegador** el 20/11 y dio el ok para el merge.

## Revisión
**`revisor`: sin bloqueantes.** Estuvo de acuerdo con el desvío (sin `CheckList`) y confirmó que la vendedora no recibe
nada nuevo (RN-COM-04).

**Corregido**
- **El filtro se ve deshabilitado mientras se guarda algo:** la opción no elegida pasa a gris
  (`.tasks-filter .ui-button:disabled:not([aria-pressed="true"])`). Antes se veía igual que habilitada.

**Preguntas para Agus**
- ¿El botón "Abrir" de cada tarea (pantalla propia de la tarea) va en un PR del carril normal?
- ¿Hace falta la prioridad de las tareas ("prioridad 2" del prototipo)? Sería un cambio de modelo.
- El prototipo muestra el formulario y la lista en tarjetas separadas; acá también. Se deja así.

**Anotado:** las pestañas de Compras (P7) tienen el mismo detalle del estado deshabilitado; se corrige en C1.
