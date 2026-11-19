# P3 · Cobrar · review

> Carril rápido · 19/11/2026 · Rama `tp2/ui-p3-cobrar` · Plan general: `../plan.md` (fila P3)

## Plan acordado
- **Medios de pago,** con el efectivo, "Entregó" y el vuelto.
- **Resumen con "Confirmar venta".**
- **Modal de cambio de precio.**
- **Comprobante.**

## Qué cambió
En la app, Cobrar es el panel lateral de la venta nueva: "Cobro de la venta" y después "Revisar y confirmar venta".
Le sigue la pantalla del ticket.

**Solo cambian el CSS y una etiqueta.** El estado, los handlers, los textos de los avisos, la API y los permisos quedan
iguales.

**Panel "Cobro de la venta"** (`sale-editor.css`; las reglas aplican solo dentro del panel de la venta, así que Cobros no cambia)
- **El total** va arriba, en una superficie gris, con el importe grande en color de texto.
- **Cada medio de pago** va en una tarjeta blanca con sombra suave. El borde, el radio y el relleno los fija `commerce.css`
  con `!important`, y ese archivo también lo usa Cobros. Se cambian cuando se migre Cobros.
- **"Vuelto: $ …"** pasa a una píldora azul.
- **"Lo entregado no alcanza…"** pasa a un aviso rojo, que sigue diciendo el estado con texto. Antes se veía roto: un bloque
  de error metido en un texto chico.
- **El descuento de la venta** usa una superficie gris con radio lg.

**Revisión, "Revisar y confirmar venta"**
- **Los medios de pago revisados** van en una tarjeta. "Vuelto a entregar" se ve como aviso azul.
- **Tabla de productos:** los importes ya no se cortan en dos renglones y van alineados a la derecha.
- **Resumen:** sin rayas entre renglones y con el total en 24/700, como el "Resumen" del prototipo. Mantiene todos los
  renglones de hoy: sin descuentos, descuentos, subtotal, redondeo, total, cobro y saldo pendiente.

**Ticket** (`ticket.css` y `SaleTicket.tsx`)
- **El papel conserva su forma y su radio,** porque es lo que recibe el cliente. Toma los tokens nuevos de sombra, bordes y
  texto secundario.
- **"Forma de pago"** pasa a oración, sin mayúsculas (como en G2).
- **"Compra registrada" o "Comprobante anulado"** pasa a una etiqueta con fondo verde o rojo. El texto va en color de
  texto y el color queda en el ícono: el verde de las etiquetas da 4,36:1.
- **"Tu resumen por correo"** va en una tarjeta.

## No entra en este PR
| Del prototipo | Por qué no entra |
|---|---|
| Modal "Cambió un precio mientras armabas la venta" | Hoy, si cambió un precio, el servidor rechaza la confirmación: se ve el error y la revisión se descarta. Un modal con el total nuevo y "Confirmar con el total nuevo" es lógica nueva: carril normal |
| Cobrar como pantalla propia, con la ruta "Nueva venta › Cobrar" | En la app es un panel lateral sobre la venta. Pasarlo a pantalla cambia la navegación |
| Tabla de medios ("Medio · Aplica a la venta · Detalle") | Cada medio tiene hoy más campos (cuenta destino, referencia, cuotas) que no entran en una tabla. Va como tarjetas |
| Casilla "Dejar una parte en cuenta corriente" | Hoy existe como "Dejar a cuenta corriente" dentro del medio, con la misma regla |
| Aviso de límite de cuenta corriente | No hay límite en el modelo de hoy |
| "Compartir comprobante" | No existe; el resumen por correo cumple ese papel (F1.6) |

## Comandos
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 148 de 148.

## Capturas (`capturas/`)
Prototipo y app lado a lado, en escritorio (1280 × 860) y celular (390 × 844), con la dueña y un turno de prueba abierto.
Las ventas confirmadas son ficticias, en la base de prueba del navegador.

| Qué | Prototipo | App |
|---|---|---|
| Medios de pago | `*-1-prototipo-cobrar` | `*-1-app-cobro`, `*-2-app-cobro-efectivo` (vuelto) y `*-2b-app-cobro-no-alcanza` |
| Resumen y "Confirmar venta" | `*-1-prototipo-cobrar` | `*-3-app-revision` y `*-3b-app-revision-total` |
| Comprobante | | `*-4-app-ticket` y `*-4b-app-ticket-pago` |
| Cambio de precio | `*-5-prototipo-cambio-precio` | No entra (ver arriba) |

**Medido:** sin desborde horizontal en ninguna. Con "Entregó" en $ 5.000 se ve "Lo entregado no alcanza: faltan
$ 1.500,00."; con $ 10.000, el vuelto. La venta se confirma y abre el ticket.

**Sin captura:** la vendedora. El panel es el mismo para los dos roles.

## Revisión
**`revisor`.** Confirmó:
- que no cambia la lógica ni se pierde ninguna función;
- que los selectores nuevos no llegan a Cobros;
- que el aviso rojo se distingue sin color, porque el texto dice el estado;
- que el cambio de `SaleTicket.tsx` no cambia el nombre accesible.

**Bloqueante, corregido:** "Compra registrada" en verde sobre verde daba 4,36:1, debajo de 4,5:1 (DESIGN.md §1). Ahora el
texto va en color de texto, con 13,9:1, y el verde queda en el ícono.

**Corregido**
- **Tarjeta del medio de pago:** el `!important` de `commerce.css` (capa legacy) les ganaba a las reglas de borde, radio y
  relleno. Se sacaron de P3 esas reglas, que no tenían efecto, y queda anotado para Cobros.
- **El papel del ticket conserva su radio.** Con radio xl, la franja verde de arriba se curvaba.
- **"No alcanza"** usa radio lg, para que no quede como un óvalo si ocupa dos renglones.
- **El comentario de `ticket.css`** ahora dice lo que cambia.

**Contrastes medidos:** azul 5,35:1; rojo 4,54:1; texto secundario 5,72:1.

**Para Agus**
1. **El modal "Cambió un precio" está en la fila P3 del plan, pero no entra:** es lógica nueva y no va por el carril
   rápido. Hoy, si cambió un precio, el servidor rechaza la confirmación, se ve el error y la revisión se descarta.
   ¿Lo hacemos en un PR aparte, por el carril normal, como la grilla de medios de pago?
2. **El verde de las etiquetas da 4,36:1 en toda la app** (`.ui-tag-green`, pregunta abierta desde G4). Corregir el token
   cambia otras pantallas.
