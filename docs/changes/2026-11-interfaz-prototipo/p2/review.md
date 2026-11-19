# P2 · Vender, escritorio · review

> Carril rápido · 18/11/2026 · Rama `tp2/ui-p2-vender` · Plan general: `../plan.md` (fila P2)

## Plan acordado
- **Buscador en píldora arriba.**
- **Tabla de renglones** con los avisos de cada renglón.
- **Panel derecho** con el cliente y el total.
- **El primario "Cobrar $…".**

## Qué cambió (`Commerce.tsx`, solo el render de la venta nueva, y `sale-editor.css`)
**Disposición:** dos columnas, de 1,6 a 1, como el prototipo. Debajo de 1100 px queda una sola columna; entre 650 y
1100 px, las tarjetas de la derecha van de a dos.

**Izquierda**
- **Buscador "Producto" en píldora**, con el texto del prototipo: "Escaneá con el lector o escribí el nombre o el
  código". El botón "Agregar" (código exacto con Enter) y la ayuda siguen.
- **Resultados de la búsqueda** en una tarjeta.
- **"Detalle de la venta":** la misma tabla, con cantidad, descuento por renglón y quitar. Los avisos de stock y de lote
  siguen en cada renglón.
  - Debajo va una sola ayuda: FEFO, descuentos y cantidades.
  - El motivo del descuento sigue dentro del mismo formulario que la tabla, como antes.

**Derecha**
- **Tarjeta "Cliente":** el mismo buscador de clientes y la condición disponible.
- **Tarjeta "Total":**
  - los avisos que faltan;
  - el subtotal, el redondeo y el total;
  - la regla del descuento por medio de pago;
  - el primario.

  **El primario dice "Cobrar $ 6.500,00"** cuando ya hay importes calculados, y "Cobrar y revisar" mientras no. Abre el
  mismo panel de cobro que antes.
- **Tarjeta "Fecha del comprobante":** el mismo campo, con el motivo si la fecha es anterior.

**Encabezado**
- Con turno abierto, a la derecha va "Turno abierto · cuenta", como el prototipo, o "Caja en cierre · solo sin efectivo · cuenta". Usa el
  turno que la pantalla ya cargaba.
- Sin turno, sin cuentas o con error, el aviso de siempre va arriba, a todo el ancho.

**Se quitaron** los números de paso (1, 2, 3) y los títulos "Datos generales" y "Carga de productos". El prototipo no los
tiene.

## Desvíos menores (los decidí yo)
- **La fecha del comprobante va en una tarjeta propia, abajo a la derecha.** El prototipo no tiene fecha. No se quita:
  hoy existe y la vendedora puede cargar ventas de ayer con motivo. Va última porque casi siempre queda en hoy, y así
  "Cobrar" se ve sin desplazar la pantalla.
  - El aviso que pide el motivo ahora dice "(en Fecha del comprobante)", en lugar de "(en Datos generales)".
- **Se mantienen las columnas "Desc. %" y quitar,** que el prototipo no tiene: son funciones de hoy.
- **El total va en `text` y no en verde,** como el prototipo.
- **Los avisos de los renglones conservan su color ámbar oscuro.** El naranja de las etiquetas da 3,87:1, debajo de
  4,5:1 (pregunta abierta de G4).

## No entra en este PR (plan §5)
| Del prototipo | Por qué no entra |
|---|---|
| Promoción por vencimiento en el renglón | Promociones sugeridas: Fase 2, sin datos todavía |
| "Preferencias del cliente" con el punto rojo | Etiquetas y consentimientos: F3.1 |
| DNI del cliente en la tarjeta | La API de la venta no lo manda. Es API |
| "Cambiar a consumidor final" como botón | Hoy es "Cambiar cliente" del buscador, que vuelve a consumidor final |
| Descuentos y redondeo como renglones separados del total | Están en la revisión antes de confirmar (P3) |

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 148 de 148.

## Capturas (`capturas/`)
Prototipo y app lado a lado, en escritorio (1280 × 860) y celular (390 × 844), con un carrito de 4 renglones (uno a
granel y dos con aviso):

| Qué | Prototipo | App |
|---|---|---|
| Vender, dueña | `*-1-prototipo-vender-duena` | `*-1-app-vender-duena` y `*-1b-app-vender-duena-total` |
| Vender, vendedora | `*-2-prototipo-vender-vendedora` | `*-2-app-vender-vendedora` |
| Panel de cobro (sin cambios, es P3) | | `*-1c-app-vender-duena-cobro` |

**Medido:** sin desborde horizontal en las ocho capturas de la app. El primario dice "Cobrar $ 6.500,00" y abre el panel
de cobro.

**Sin captura:** el turno abierto en el encabezado. La base de prueba no tiene un turno abierto, así que se ve el aviso
de siempre.

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que los handlers y las condiciones de `disabled` son idénticos a `main`;
- que no se perdió ningún texto de ayuda ni aviso;
- el orden de los títulos (h1, después h2 en las tarjetas);
- que el CSS borrado no lo usa otra pantalla;
- que el turno del encabezado muestra solo el nombre de la cuenta, como ya hacía el aviso (RN-COM-04).

**Corregido**
- **Desborde en el celular:** los textos ocultos de la tabla ensanchaban la página. El contenedor de la tabla pasa a
  `position:relative`.
- **"Caja en cierre · solo sin efectivo"** en el encabezado, con el mismo sentido que el aviso de antes.
- **"Buscando clientes…"** recupera su separación.

**Anotado**
- **La fecha va después del primario,** también al tabular y en el celular. Si falta el motivo, el aviso está arriba del
  botón y el campo, debajo. Se eligió así para que "Cobrar" se vea sin desplazar; ver la pregunta.
- **La etiqueta de la fecha es solo para lectores de pantalla.** Lo visible es el título de la tarjeta, con el mismo
  texto.
- **`scripts/verify-cash-commerce.mjs` (renglón 313)** busca textos del buscador que ya no existían en `main`. Estaba
  roto desde antes de este PR; queda para C1.

**Preguntas para Agus**
1. **Ahora el cliente va después de los productos,** como en el prototipo. Antes la pantalla empezaba por el cliente.
   ¿Te sirve ese recorrido para el mostrador?
2. **¿La fecha del comprobante va arriba del total?** Así queda antes de "Cobrar", pero en una pantalla de 860 px el
   botón queda debajo del borde.
3. **El encabezado muestra la cuenta del turno** ("Turno abierto · Caja"). El prototipo muestra el turno ("mañana",
   "tarde"). ¿Así está bien?
