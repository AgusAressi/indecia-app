# P5 · Recibir · review

> Carril rápido · 19/11/2026 · Rama `tp2/ui-p5-recibir` · Plan general: `../plan.md` (fila P5)

## Plan acordado
- **Celular primero:** tarjeta por producto, con lote y fecha.
- **Error si falta la fecha.**
- **"Costo pendiente" para la vendedora.**
- **También el escritorio.**

## Qué cambió
**Recibir ya estaba armada por tarjetas desde F2.2.** En P5 toma el estilo nuevo:
- **Secciones** ("De quién y cuándo", "Productos que llegaron", "Lo que registraste hoy"): radio xl, sombra suave y
  bordes con tokens.
- **Cada producto** es una tarjeta blanca, con radio xl y sombra, como las del prototipo. Antes era gris.
- **En el celular,** el nombre y "Quitar" van en la primera línea, y el código y la unidad, debajo. Antes "Quitar" quedaba
  solo en una línea.
- **Resultados de la búsqueda, estado vacío y "Lo que registraste hoy":** radio xl o lg y textos con tokens.
- **"Confirmar recepción"** pasa a tamaño grande.

**Error si falta la fecha:** ya existía (campo rojo y "Falta la fecha de vencimiento. Este renglón no se puede
confirmar."). No cambió.

**"Costo pendiente" para la vendedora: no entra, queda para que lo decidas.**
- La fila P5 del plan lo pide, como el prototipo: una etiqueta "Costo pendiente para la administración" en cada producto.
- **En F2.2 se sacó a propósito.** `docs/changes/2026-11-recepcion-vencimientos/review.md` dice que se quitó el "costo
  pendiente" que el prototipo le mostraba a la vendedora (RN-COM-04: ningún texto de costo).
- La etiqueta se armó y la revisó el `revisor`: sería un texto fijo, sin ningún dato de costo. Pero ponerla revierte una
  decisión sobre lo que ve la vendedora, y eso no lo decido yo. **Quedó afuera** y la pantalla sigue como en F2.2.
- La dueña y el superadmin siguen viendo el campo "Costo por unidad".

## No entra en este PR
| Del prototipo | Por qué no entra |
|---|---|
| "Hay un pedido enviado a este proveedor. ¿Corresponde?" con "Sí, vincular" | Vincular la recepción con un pedido es lógica (Compras) |
| Resumen posterior con "Precio sugerido recalculado" y "Pedido actualizado" | Precios sugeridos: Fase 3. Hoy la confirmación muestra su propio resumen |
| Lote y vencimiento lado a lado en el celular | Cada campo tiene su ayuda o su error; en 390 px no entran dos por fila sin cortarse |

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 148 de 148.

## Capturas (`capturas/`)
Prototipo y app lado a lado, con la dueña y la vendedora, en celular (390 × 844) y escritorio (1280 × 860). La app tiene
2 productos, uno sin cantidad y los dos sin fecha, para mostrar los errores:

| Qué | Prototipo | App |
|---|---|---|
| Arriba: proveedor, remito y fecha | `*-0-prototipo` | `*-1-app-arriba` |
| Tarjeta por producto con error si falta la fecha | `*-0b-prototipo-renglones` | `*-2-app-renglones` |
| Confirmar y lo registrado hoy | | `*-3-app-confirmar` |

**Medido:** sin desborde. Se ven los errores "Falta la fecha de vencimiento…" y "Ingresá la cantidad que llegó.", y el
aviso "Para confirmar, revisá: …".

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que el CSS solo alcanza a `.receiving…`;
- que en el celular el orden de lectura y de foco del encabezado del renglón no cambia, y que "Quitar" mide 44 px;
- que los grises nuevos pasan 4,5:1.

**Corregido:** el `revisor` marcó que la etiqueta "Costo pendiente" revertía el desvío de F2.2. Además dejaba la pantalla
inconsistente, porque la confirmación de la vendedora sigue sin nombrar el costo, y un test lo exige. Se sacó del PR.

**Pregunta para Agus**
1. **¿La vendedora ve "Costo pendiente para la administración" en cada producto que recibe?**
   - Si es que sí, entra en un PR corto.
   - En ese caso, ¿la confirmación también le dice "N productos con costo pendiente", como el prototipo? Eso cambia un
     texto armado por la lógica y su test, así que va por el carril normal.

**Decidido (Agus, 19/11/2026, en el chat al cerrar P5):** no. La vendedora sigue sin ver "Costo pendiente", como lo dejó F2.2.
