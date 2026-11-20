# P6 · Vencimientos de un producto · review

> Carril rápido · 20/11/2026 · Rama `tp2/ui-p6-lotes` · Plan general: `../plan.md` (fila P6)

## Plan acordado
- **`ProductLots`:** etiquetas del producto, tabla de lotes con su estado y sus acciones.
- **La baja,** con el estilo nuevo.

## Qué cambió
En la app, los vencimientos de un producto son el diálogo "Lotes de …" que se abre desde Productos y stock.

**Tabla de lotes** (`ProductLots.tsx` y `lots.css`)
- **En escritorio:** la tabla lleva borde y radio xl, como las del prototipo.
- **"Dar de baja"** pasa al botón de peligro (borde y texto rojos), como el `btn danger` del prototipo. Tiene el mismo
  permiso, la misma acción y el mismo nombre accesible.
- **En el celular, cada lote es una tarjeta:**
  - "Lote L-…" arriba a la izquierda y "Dar de baja" a la derecha;
  - vence, recibido, saldo, estado y estado por fecha, en dos columnas, con su etiqueta.

  Antes la tabla se desplazaba de costado y "Dar de baja" quedaba fuera de la pantalla.
- **La tabla declara sus roles** (`table`, `row`, `cell`…), porque con `display:block` VoiceOver puede dejar de
  anunciarla como tabla.
- **Estado vacío y textos de ayuda:** pasan a tokens (`text-2`, `surface-2`, borde punteado, radio xl).

**Formulario de baja** (`stock.css`, compartido con el ajuste por conteo de Control de stock)
- **El resumen** (producto, lote, vence, saldo) lleva borde y radio lg.
- **Los motivos** ("Vencido", "Roto") pasan a píldoras.
- **El resumen con borde también se ve** en el ajuste por conteo de Control de stock y en Pérdida por mermas, que usan la
  misma clase. Es solo visual; no tienen captura en este PR.

## No entra en este PR
| Del prototipo | Por qué no entra |
|---|---|
| Etiquetas del producto arriba ("vencimiento corto", categoría y umbral, sin TACC, stock total) | El diálogo hoy recibe solo el nombre y la unidad del producto. Mostrar sus etiquetas, la categoría o el total es pasarle datos nuevos: lógica |
| "Marcar freezado", "Cargar fecha" y "Corregir fecha" | Funciones nuevas (Fase 2) |
| Promoción sugerida, con aprobar y rechazar | Fase 2, sin datos |
| Pantalla propia, con la ruta "Productos y stock › producto › Vencimientos" | En la app es un diálogo sobre Productos. Pasarlo a pantalla cambia la navegación |

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 148 de 148.

## Capturas (`capturas/`)
Prototipo y app lado a lado, con la dueña y la vendedora, en escritorio (1280 × 860) y celular (390 × 844). El Budín de
prueba tiene dos lotes, cargados con una recepción ficticia en la base de prueba:

| Qué | Prototipo | App |
|---|---|---|
| Lotes de un producto | `*-0-prototipo-duena` y `*-0b-prototipo-vendedora` | `*-duena-1-app-lotes` y `*-vendedora-1-app-lotes` |
| Formulario de baja | | `*-duena-2-app-baja` |
| Confirmar la baja | | `*-duena-3-app-baja-confirmar` |

**Medido:** sin desborde. "Dar de baja" está para los dos roles (permiso `stock.writeoff`). La baja no se confirmó.

## Revisión
**`revisor`: aprobado, sin bloqueantes.** Confirmó:
- que no cambian el estado, los handlers, las props, la API ni los permisos;
- que la clase `lots-modal` llega al diálogo;
- que el rojo del botón da 5,2:1 sobre blanco;
- que `stock.css` no rompe el ajuste por conteo.

**Corregido**
- **Etiquetas en el celular:** no se leen dos veces con VoiceOver (texto alternativo vacío en `::before`).
- **"Tabla de lotes, se desplaza horizontalmente"** pasa a "Tabla de lotes", porque en el celular ya no se desplaza.
- **Un lote sin "Dar de baja"** (agotado, o sin el permiso) mantiene la forma de la tarjeta.

**Anotado**
- **El contenedor de la tabla sigue recibiendo el foco en el celular,** aunque ya no se desplaza. Sacarlo según el ancho
  es lógica.
- **En Tareas, "Dar de baja" sigue con el estilo secundario** hasta P9.
