# Decisiones de C1 · review

> Carril rápido · 21/11/2026 · Rama `tp2/ui-decisiones-c1` · Origen: respuestas de Agus a `../c1/review.md` §2

## Plan acordado
Las respuestas 3 a 9 y 13 de Agus, en un solo PR:
- tablas sin sombra, foco verde y comparar contra el prototipo, en DESIGN.md;
- etiquetas a 4,5:1 y borde de los campos a 3:1, con el token nuevo `--color-border-input` solo para los campos;
- en Vender, la fecha arriba del total y el turno en el encabezado, con corte a las 14:00;
- la barra lateral se desplaza sola hasta el ítem activo.

## Qué cambió
**DESIGN.md v1.4**
- §3.4: las tablas van sin sombra, como el prototipo. La app ya las tenía así, así que no cambia código.
- §3.1 y §8: el foco es el contorno verde de 2 px que ya usa todo `ui/`, en lugar del `--ring`.
- §11, paso 6, y el encabezado: se compara contra el prototipo HTML. Las capturas de `07-interfaz/capturas/` no están en
  el repo.
- §3.1 y §5: token nuevo `--color-border-input`. `border-strong` queda para los botones secundarios y los recuadros
  punteados.

**Etiquetas** (`ui/theme.css`): verde, amarilla y naranja oscurecidas con el mismo tono. Contraste medido con la fórmula
de WCAG 2.x:

| Etiqueta | Antes | Ahora | Sobre su fondo | Sobre blanco |
|---|---|---|---|---|
| Verde | `#00824D`, 4,36:1 | `#007D4A` | **4,65:1** | 5,21:1 |
| Amarilla | `#A06E00`, 4,15:1 | `#966700` | **4,63:1** | 4,96:1 |
| Naranja | `#D14E00`, 3,87:1 | `#BC4600` | **4,63:1** | 5,23:1 |

Los mismos tokens tiñen los bordes de los avisos, los íconos de Inicio, el ícono del estado vacío y el tilde de Control
de stock. Ahí el cambio casi no se nota.

**Borde de los campos:** `--color-border-input` es `#848B81`. Lo usan:
- `.ui-input` y `.ui-checkbox`;
- los campos viejos de `modules.css`;
- los campos de la pantalla de ingreso (`login.css`).

| Fondo | Antes (`#CFD9CA`) | Ahora |
|---|---|---|
| `surface-2` (fondo del campo) | 1,38:1 | **3,33:1** |
| Blanco (tarjeta) | 1,46:1 | **3,51:1** |

Medido también en la pantalla: el borde calculado de los campos es `rgb(132, 139, 129)` en Vender, Clientes y Recibir.

**Vender** (`Commerce.tsx`, `sale-editor.css`, `salesPresentation.ts`)
- **La tarjeta "Fecha del comprobante"** pasa arriba de "Total".
  - En la tableta (de 651 a 1100 px), el panel va en dos columnas: Cliente y Fecha arriba, Total abajo a todo el ancho.
- **Encabezado:** "Caja menor · turno tarde". En el celular (767 px o menos), solo "Turno tarde".
  - Con la caja en cierre se suma "· en cierre, solo sin efectivo", también en el celular.
- **El turno no está en los datos.** Sale de la hora de apertura (`openedAt`, que ya llegaba de `/cash/shifts/current`)
  en la zona del local:
  - antes de las 14:00 es "mañana";
  - desde las 14:00, "tarde".
  - Función pura `shiftPeriod`, con su test, incluido el cruce de medianoche UTC.
  - Si `openedAt` no llegara, dice "turno abierto", como antes.

**Barra lateral** (`ui/Sidebar.tsx`, `ui/sidebarScroll.ts`)
- **Al cambiar de sección o abrir el panel del celular,** la barra se desplaza lo justo para que el ítem activo quede
  entero, con 8 px de margen.
  - Solo mueve la barra, no la página, y sin animación.
  - Si el ítem ya se ve, no se mueve.
- **El cálculo es una función pura** (`revealScrollTop`), con tres tests.

**Sin cambios**
- **8:** la vendedora ya ve el antetítulo de Inicio.
- **10, 11 y 12:** van en sus PR propios.

## Comandos (Node 24)
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 152 de 152, con 4 tests nuevos.

## Capturas (`capturas/`)
Escritorio (1280 × 860) y celular (390 × 844), con datos ficticios. El turno de la base de prueba abrió a la tarde.

| Qué | Archivo | Medido |
|---|---|---|
| Vender: turno y fecha arriba del total | `*-1-nueva-venta`, `escritorio-1b-nueva-venta-panel` | "Caja menor · turno tarde" / "Turno tarde", sin desborde |
| Vender, vendedora | `*-7-vendedora-nueva-venta` | El mismo texto |
| Campos | `*-2-clientes-campo-y-etiqueta`, `*-4-recibir-campos` | Borde `#848B81` |
| Etiquetas | `*-3-descuentos-etiquetas` | Verde `rgb(0, 125, 74)` |
| Barra, escritorio | `escritorio-5-mermas-barra`, `escritorio-6-vuelta-a-inicio` | Pérdida por mermas: la barra baja 31 px y el ítem se ve entero. Al volver a Inicio, sube a 0 |
| Barra, celular | `celular-6-mermas-panel-abierto` | Al abrir el panel, baja 194 px y el ítem se ve entero |

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que no cambian la lógica de negocio, la API ni los permisos. `openedAt` ya venía para los dos roles (RN-COM-04);
- el cálculo del turno y sus bordes;
- que el token nuevo no se escapa a los botones;
- los contrastes, recalculados. Además, el borde sobre `surface-3` da 3,09:1;
- que el efecto de la barra no mueve la página ni hace bucles;
- que el encabezado no se lee dos veces.

**Corregido**
- **Panel de cobro de Vender:** sus campos no tomaban el borde nuevo. El panel se monta fuera de `.ui-main`, así que
  usaba el borde global de `styles.css` (~1,4:1).
  - Se sumó una regla, solo para el borde, a los campos de los paneles laterales (`modules.css`). El error sigue en rojo.
  - Medido en el navegador: los 4 campos del cobro con `rgb(132, 139, 129)`.
- **DESIGN.md:**
  - el estado pasa a v1.4;
  - los colores nuevos de las etiquetas figuran en §3.1 y en §5 (Etiqueta).

**Anotado**
- **`--ring` todavía se usa** en `stock.css`, `tasks.css` y `receiving.css`. El estándar ahora es el contorno verde.
  Se migra con la limpieza de CSS (pendientes técnicos, paso 4 del orden).
- **Con la caja en cierre,** el encabezado dice "Caja menor · turno tarde · en cierre, solo sin efectivo" (unos 55
  caracteres, unos 330 px). Entra en la tableta. En el celular dice "Turno tarde · en cierre, solo sin efectivo".
  - Antes decía "Caja en cierre · solo sin efectivo · Caja menor": el sentido es el mismo.
  - No se capturó, para no cerrar el turno de la base de prueba.
- **La barra se recoloca cuando cambia la sección, se colapsa o se abre el panel.** No lo hace si cambia el menú sin
  cambiar la sección, algo que hoy no pasa.
