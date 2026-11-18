# P1 · Inicio · review

> Carril rápido · 18/11/2026 · Rama `tp2/ui-p1-inicio` · Plan general: `../plan.md` (fila P1)

## Plan acordado
- **Encabezado** con antetítulo y fecha.
- **`HomeTasks`** toma la forma de "Qué pide atención" (`AttentionList`), con el mismo contenido y la misma carga.
- **La bienvenida** pasa a `Card` y conserva "Administrar usuarios".
- **Dueña y vendedora.**

## Qué cambió
**Encabezado (`main.tsx`, `ModuleHeader`)**
- Antetítulo "Lo que pasa hoy en el local", título "Inicio" (antes "Tu espacio de trabajo") y la descripción "Ingresaste
  como…".
- **Fecha del local a la derecha:** "Miércoles 18 de noviembre", en `America/Argentina/Cordoba` (CLAUDE.md, regla 8).
  - La calcula `homeDateText`, en `features/home/home.ts`.

**"Qué pide atención" (`features/tasks/HomeTasks.tsx`)**
- **Solo cambió el render.** Los hooks, la carga, el reintento de la revisión diaria y los permisos quedan iguales.
- **El contador de tareas es un renglón del bloque:** "2 tareas pendientes", con su detalle. El renglón lleva a Tareas.
- **La píldora cuenta tareas:** "2 pendientes", "todo al día" o "consultando…", con `homePendingLabel`.
- **El pie "Ver tareas"** lleva a Tareas aunque no haya pendientes, como el botón de antes.
- **Sin pendientes,** el bloque dice "No hay tareas pendientes. Cuando haya algo para hacer, va a aparecer acá."
- **Los avisos de la revisión diaria** (solo administración y superadmin) siguen arriba, sin bloquear.
- **El error al contar** pasa a ser un `Alert` con "Reintentar". Antes era una línea roja con el botón al lado.

**Bienvenida:** pasa a `Card`, con el mismo texto (se corrigió una coma: "abrir tu turno, registrar…") y el botón
"Administrar usuarios" para quien tiene `users.manage`.

**`ui/AttentionList.tsx`:** prop nueva `countLabel`, para que la píldora no cuente renglones cuando un renglón resume
varias tareas.

**CSS**
- Se borraron las reglas de la tarjeta vieja (`.home-tasks-card` y relacionadas) y del panel de bienvenida
  (`.welcome-panel`).
- Se sumó `.home-welcome p`.

**Tests:** `test/home.test.ts`, con 2 tests nuevos.
- La fecha es la del local: a las 22:30 del miércoles en el local ya es jueves en UTC.
- El texto de la píldora.

## No entra en este PR (DESIGN.md §6 y plan §5)
| Del prototipo | Por qué no entra |
|---|---|
| Números del local (dueña) | Prioridad 2, sin datos |
| Calendario de vencimientos y próximos 7 días | Necesita una consulta de lotes por fecha, que es API |
| Pendientes de a uno (lotes por vencer, freezar, pedido, precios, etiquetas) | Hoy la API de Inicio solo da la cantidad de tareas. Mostrarlos de a uno necesita leer la lista: es lógica |
| "Turno mañana" junto a la fecha | Hay que leer el turno abierto: es lógica |
| Botón "Nueva venta" en el encabezado | Hay que abrir la venta nueva desde Inicio: es lógica de navegación |

## Desvíos menores (los decidí yo)
- **El antetítulo del bloque dice "Hoy · revisión de las 06:00"** para los tres roles, como el prototipo. La revisión es
  la misma para todos.
- **Se mantiene la descripción "Ingresaste como…",** que el prototipo no tiene: es información que hoy existe.

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 148 de 148.

## Capturas (`capturas/`)
Prototipo y app lado a lado, en escritorio (1280 × 860) y celular (390 × 844):

| Qué | Prototipo | App |
|---|---|---|
| Inicio, dueña | `*-1-prototipo-inicio-duena` y `*-2-prototipo-atencion-duena` | `*-1-app-inicio-duena` |
| Inicio, vendedora | `*-3-prototipo-inicio-vendedora` | `*-3-app-inicio-vendedora` |

**Medido en las cuatro:**
- título "Inicio" y la fecha del local;
- píldora "2 pendientes" y un renglón "2 tareas pendientes";
- bienvenida como tarjeta;
- sin desborde.

**Sin captura:**
- **"Administrar usuarios":** la base de prueba no tiene superadmin. La condición del botón (`users.manage`) no
  cambió.
- **Aviso de la revisión diaria:** la revisión de la base de prueba terminó bien, así que el aviso no aparece. Su render
  no cambió.

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que `HomeTasks` solo cambió el render;
- que no se pierde ninguna función;
- que la vendedora no recibe nada nuevo;
- la fecha del local y su test.

**Corregido**
- **El "06:00" del antetítulo** sale de `REVIEW_HOUR` (`tasks.ts`), para que no se desincronice de la revisión.

**Aclaraciones**
- **Del panel de bienvenida se borraron solo las reglas de `modules.css`.** Las de `styles.css` (`.welcome-panel`,
  `.welcome-art`, `.leaf-*`, `.stem`, `.section-tag`, `.panel-action`) quedan en la capa `legacy`, sin uso. Se limpian
  junto con el resto de `styles.css` en el cierre (C1), para no mezclar aquí una limpieza ajena a la pantalla.

**Anotado**
- **La carga se muestra como texto ("Consultando tareas…") y no como esqueleto (DESIGN.md §7).** Era así antes; queda
  para cuando Inicio muestre los pendientes de a uno.
- **La región `aria-live` cubre todo el bloque.** Acotarla a la píldora o al renglón toca `AttentionList`; queda para
  después.
- **Píldora "2 pendientes" y renglón "2 tareas pendientes":** el número se repite. Se mantiene, porque el renglón es el
  mismo texto de antes.
- **Sin captura de "0 pendientes" ni de "error al contar":** habría que cambiar datos de la base o simular errores de la
  API. Los textos están en el código y en este review.

**Pregunta para Agus**
- **¿La vendedora ve el antetítulo "Hoy · revisión de las 06:00"?** Hoy lo ve, como en el prototipo, aunque no ve los
  avisos de esa revisión.
