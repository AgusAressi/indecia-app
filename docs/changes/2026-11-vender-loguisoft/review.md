# Vender con la disposición de Loguisoft · review

> Carril rápido · 21/11/2026 · Rama `tp2/ui-vender-loguisoft` · Pedido de Agus, con una captura de Loguisoft como
> referencia

## Plan acordado
- **Izquierda, arriba:** una sola tarjeta "Datos generales", compacta, con cliente, condición de venta y fecha del
  comprobante.
- **Izquierda, abajo:** "Carga de productos".
- **Derecha:** el detalle de la venta, con el total abajo.
- **En escritorio todo entra en la pantalla,** sin scroll de la página; el detalle tiene scroll propio.
- **Tableta y celular:** una columna, en el mismo orden, con la barra fija de total y cobro.
- Deja sin efecto el orden de P2 (cliente después de los productos).

## Qué cambió
**`Commerce.tsx`:** solo el render de Nueva venta. No cambian el estado, los handlers, la API ni los permisos.
- **"Datos generales"** junta lo que antes eran dos tarjetas, Cliente y Fecha del comprobante:
  - el buscador de cliente, a todo el ancho;
  - debajo, en dos columnas, la condición de venta y la fecha. "Condición disponible" pasa a llamarse "Condición de
    venta", como en Loguisoft;
  - el motivo de una fecha anterior sigue apareciendo debajo de la fecha.
  - La fecha ahora muestra su etiqueta, porque la tarjeta ya no se llama así.
- **"Carga de productos":** el buscador, sus ayudas y las coincidencias. La ayuda del FEFO y de los descuentos pasó acá
  desde el detalle, para dejarle más lugar a los renglones.
- **"Detalle de la venta":**
  - una tarjeta a la derecha con la tabla;
  - abajo, separado por una línea, lo que antes era la tarjeta Total: avisos, subtotal, redondeo, total, regla de
    descuento y "Cobrar".

**`sale-editor.css`**
- **Proporción:** 40 % y 60 %.
- **Escritorio (más de 1100 px):** el editor ocupa el alto de la pantalla.
  - `.ui-main` toma `100dvh`, solo cuando muestra Nueva venta (`:has`).
  - La tabla del detalle crece y tiene scroll propio.
  - El total y "Cobrar" quedan siempre abajo.
  - La columna izquierda tiene scroll propio si no entra.
  - Alto mínimo de 560 px: en una ventana más baja, la página sí se desplaza.
  - La tabla mide como mínimo 460 px, antes 590, para que no se desplace a lo ancho a 1280 px.
- **Pantallas bajas (820 px de alto o menos):**
  - se oculta la descripción del encabezado ("Cargá los productos…"), que es solo instrucción;
  - "Volver a ventas" queda más pegado al título.
  - Así el buscador de productos queda a la vista en una notebook (unos 650 px útiles).
- **Entre 1101 y 1279 px de ancho:** la izquierda pasa al 35 %, para que la tabla entre sin scroll horizontal.
- **Tableta y celular:** sin cambios de comportamiento, en el orden nuevo. El marco del detalle solo aparece desde
  768 px, para que en el celular no queden tarjetas dentro de una tarjeta.

## Desvíos menores (los decidí yo)
- **La descripción del encabezado, oculta** en pantallas bajas (arriba). En una de 1080 px se ve.
- **"Condición de venta"** en lugar de "Condición disponible".
- **La ayuda del FEFO** pasa de debajo de la tabla a la carga de productos.

## Comandos (Node 24)
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 152 de 152.

## Capturas (`capturas/`) y medidas
Con la dueña, datos ficticios y 4 renglones (todos los productos de prueba, uno a granel):

| Medida | Scroll de la página | Buscador visible | "Cobrar" visible | Alto del detalle | Scroll del detalle | Scroll de la izquierda |
|---|---|---|---|---|---|---|
| 1920 × 1080 | No | Sí | Sí | 592 px | No hace falta | No |
| 1366 × 768 | No | Sí | Sí | 325 px | Sí | No |
| 1366 × 650 (notebook con el navegador) | No | Sí | Sí | 207 px | Sí | 70 px |
| 1280 × 720 | No | Sí | Sí | 277 px | Sí | 37 px |
| 1152 × 768 | No | Sí | Sí | 325 px | Sí | 83 px |
| 1101 × 768 | No | Sí | Sí | 310 px | Sí, y unos px a lo ancho | 102 px |
| Celular 390 × 844 | Sí (como antes) | Sí | Sí, en la barra fija | — | — | — |

- **Sin desborde a lo ancho** en ninguna medida.
- **Sin scroll horizontal en el detalle,** salvo a 1101 px justo, por unos pocos píxeles.
- **La columna izquierda** se desplaza en las pantallas bajas, pero el buscador de productos queda siempre a la vista
  (está medido). Lo que queda abajo es la ayuda del FEFO.

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que solo cambia el render: el mismo estado, los mismos handlers, `disabled`, avisos y API;
- RN-COM-04;
- que el alto fijo (`:has`) solo alcanza a Nueva venta, no al listado, al ticket ni al panel de cobro;
- que las reglas del celular (P4) siguen andando;
- el orden de los títulos, de lectura y de foco.

**Corregido**
- **La descripción del buscador de cliente ya no se oculta:** es la única que dice "consumidor final".
- **El total recupera su título** para lectores de pantalla: un h3 "Total" oculto, dentro de "Detalle de la venta".
- **El h3 "Cliente" del buscador** pasa de `display:none` a solo para lectores de pantalla, para que el cliente
  elegido tenga rótulo. Se actualizó su comentario.
- **Anchos de 1101 a 1279 px:** la izquierda se angosta y la tabla entra; queda medido.
- **Se quitó una regla del celular** que ya no hacía falta (`.sale-editor-side { display:flex }` a 650 px).
