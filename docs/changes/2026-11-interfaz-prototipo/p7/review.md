# P7 · Compras · review

> Carril rápido · 20/11/2026 · Rama `tp2/ui-p7-compras` · Plan general: `../plan.md` (fila P7)

## Plan acordado
- **`Procurement` (compras):** tarjetas por proveedor y pedido con el estilo nuevo, **con lo que existe hoy**.

## Qué hay hoy y qué muestra el prototipo
- **El prototipo** muestra la sugerencia de compra por proveedor y el armado de pedidos. Eso es de la tanda 2 (D-11; decía "F3.8" por error, corregido el 27/11), que está en pausa,
  así que todavía no existe en la app.
- **La app** tiene documentos, recepciones, cuenta corriente y pagos. El mismo componente arma también "Gastos y pagos".
- **P7 le da el estilo nuevo a lo que existe.** Los cambios valen para las dos pantallas.

## Qué cambió
**Encabezado** (`Procurement.tsx`)
- Pasa a `ModuleHeader`, con los mismos textos: antetítulo, título y descripción.

**Pestañas** (`procurement.css`)
- Documentos, Recepciones, Cuenta corriente y Pagos pasan a un selector en píldora, como el "Rol" del prototipo.
- La pestaña elegida va en `ink`, con texto blanco.
- En el celular quedan en dos columnas, de 44 px.
- Siguen siendo los mismos botones, con `aria-pressed`.

**Superficies**
- **"Pagar obligaciones":** cada medio de pago va en una tarjeta con radio xl.
- **Notas y totales:** con tokens. Las notas mantienen el tamaño de las de los demás módulos (12 px).

**CSS**
- Las reglas de `procurement.css` estaban en la capa `legacy`, con colores fijos. Pasan a `components`, con tokens.
- **Se borraron reglas sin uso:**
  - `.sidebar nav`, porque G1 reemplazó la barra;
  - `.procurement-summary`, `-panel-heading`, `-controls` y `-state`, que no usa ningún componente.
- **`modules.css`:** se borraron las dos reglas viejas de `.procurement-tabs`, que pisaban la píldora nueva.

## No entra en este PR
| Del prototipo | Por qué no entra |
|---|---|
| Sugerencia de compra por proveedor, con llega o no llega al mínimo, urgentes y pedido programado | Tanda 2 (D-11), en pausa |
| "Armar pedido", pedido por web o por WhatsApp, y "Marcar como enviado" | Tanda 2 (D-11), en pausa |
| Botón "Recibir mercadería" en el encabezado | Ya está en la pestaña Recepciones. Ponerlo arriba es otra navegación |

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 148 de 148.

## Capturas (`capturas/`)
Prototipo y app, con la dueña, en escritorio (1280 × 860) y celular (390 × 844):

| Qué | Prototipo | App |
|---|---|---|
| Compras | `*-0-prototipo-compras` (sugerencia de compra, tanda 2) | `*-1-app-compras` y `*-1b-app-compras-pestanas` |
| Pestañas | | `*-2-app-recepciones`, `*-3-app-cuenta-corriente` y `*-4-app-pagos` |
| Medio de pago agregado | | `*-4b-app-pagos-medio` |
| Gastos y pagos (mismo componente) | | `*-5-app-gastos` |

**Medido:** sin desborde en ninguna. La vendedora no tiene Compras ni Gastos y pagos.

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que en `Procurement.tsx` solo cambia el encabezado, con la misma jerarquía de títulos;
- los contrastes de las pestañas: 5,3:1 y 13,6:1;
- que el `.sidebar nav` borrado no se usaba.

**Corregido**
- **La píldora de pestañas** tenía más relleno abajo y un borde gris, por dos reglas viejas de `modules.css`. Se borraron.
- **La pestaña elegida** ya no pierde su color al pasar el mouse.
- **En una pantalla táctil más ancha que un celular,** las pestañas también miden 44 px.
- **Las notas** vuelven a 12 px, como en los demás módulos. Solo cambia el color, a `text-2`.
- **El resumen de cuenta corriente** no se usa en ninguna pantalla: se borró su CSS, que no tenía uso, y se corrigió esta
  descripción.
- **Se sumó la captura** de un medio de pago agregado.
