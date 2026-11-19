# P4 · Vender, celular · review

> Carril rápido · 19/11/2026 · Rama `tp2/ui-p4-vender-celular` · Plan general: `../plan.md` (fila P4)

## Plan acordado
- **Una columna.**
- **Carrito y total fijos abajo.**
- **Botones de 44 a 48 px.**
- **La grilla de medios de pago 2 × 3** va aparte (decisión 4).

## Qué cambió (debajo de 768 px; el escritorio no cambia)
**Renglones como tarjetas** (`sale-editor.css`)
- Cada producto del detalle pasa a una tarjeta:
  - el nombre arriba, con el código y los avisos de stock y de lote;
  - debajo, en dos columnas, la cantidad, el precio unitario, el descuento y el importe, cada uno con su etiqueta;
  - el botón de quitar arriba a la derecha.
- Las etiquetas salen de `data-label` en cada celda. En escritorio las da el encabezado de la tabla, como siempre.
- Los campos de cantidad y descuento ocupan el ancho de su columna y miden 44 px.

**Total y "Cobrar" fijos abajo**
- Una barra pegada al borde inferior con "Total" y "Cobrar $ …", de 48 px. Abre el mismo panel de cobro.
- **La barra es una región,** "Total y cobro".
- **En el celular hay un solo "Cobrar":** el de la tarjeta Total se oculta. La tarjeta sigue mostrando el subtotal, los
  avisos y la regla de pago.
- **En `Commerce.tsx`:** el `onClick` del primario pasó, con el mismo cuerpo, a `openPayment()`; la condición de
  `disabled` y el texto pasaron a constantes. Así lo usan los dos botones.

## No entra en este PR
| Del prototipo | Por qué no entra |
|---|---|
| Escanear con la cámara | Función nueva: hoy se escanea con el lector USB o se escribe el código |
| Pestaña "Consultar precio" | Pantalla nueva |
| Botones − y + para la cantidad | Cambia la forma de cargar la cantidad: es lógica |
| Grilla de medios de pago 2 × 3 y "3 toques" | Decisión 4: PR aparte, por el carril normal |
| Renglón con precio "c/u" y total a la derecha | Se mantiene el descuento por renglón, que el prototipo no tiene |

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 148 de 148.

## Capturas (`capturas/`)
La vendedora, con un carrito de 4 renglones (uno a granel y dos con aviso), en iPhone 15 (390 × 844), iPhone SE
(375 × 667) y escritorio (1280 × 860):

| Qué | Prototipo | App |
|---|---|---|
| Vender en el celular | `celular-0-prototipo-vacio` y `celular-1-prototipo-carrito` | `celular*-1-app-arriba`, `celular*-2-app-renglones` y `celular*-3-app-total` |
| Panel de cobro desde la barra | | `celular*-4-app-cobro` |
| Escritorio, sin cambios | | `escritorio-*` |

**Medido**
- **En los dos celulares:**
  - un solo "Cobrar" visible, de 48 px;
  - ningún botón de la pantalla debajo de 44 px;
  - la barra pegada al borde inferior;
  - sin desborde.
- **En escritorio:** la barra no se ve y la tarjeta conserva su "Cobrar".

Con el turno de prueba abierto en P3, el encabezado ahora muestra "Turno abierto · Caja menor". Era la captura que
faltaba en P2.

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que `openPayment`, la condición de `disabled` y el texto del botón son idénticos a lo que había en `main`;
- que el total de la barra usa la misma expresión que "Total de la venta";
- que el CSS nuevo no llega a otras pantallas;
- los contrastes: etiquetas a 6:1.

**Corregido**
- **Foco:** los controles tienen `scroll-margin-bottom`, para que la barra no tape el campo con foco al tabular (WCAG
  2.4.11).
- **Semántica de tabla:** la tabla del carrito declara sus roles (`table`, `rowgroup`, `row`, `columnheader`, `cell`),
  porque con `display:block` VoiceOver puede dejar de anunciarla como tabla.
- **Etiquetas repetidas:** en las celdas con campo, la etiqueta visible no se lee dos veces. El precio y el importe sí la
  conservan.
- **La barra** es una región, "Total y cobro".
- **Las tarjetas** ya no quedan grises al tocarlas.

**Anotado**
- **"Desc. %"** no coincide con el nombre del campo ("Porcentaje de descuento de …"), así que no se puede usar con
  control por voz (WCAG 2.5.3). Ya pasaba en escritorio; queda para C1.
- **Falta probarlo con VoiceOver en un iPhone real.**

**Pregunta para Agus:** el plan dice "carrito y total fijos abajo". Quedaron fijos el total y "Cobrar"; el carrito se
desplaza con la página, como en el prototipo. ¿Era eso lo que querías?
