# F1.3 · Vuelto (RF-COB-03; D-7)

> Plan aprobado por Agus el 07/11/2026. Rama `tp2/f1-3-vuelto`, que sale de `main` con F1.2 ya mergeada.
> Es un cambio chico (CLAUDE.md): lo hace la sesión principal y lo revisan `revisor` y `seguridad`, porque toca dinero.

## Qué pide el diseño
- **RF-COB-03:** en un cobro en efectivo se registra lo entregado y el sistema calcula el vuelto. A la caja entra solo lo que cubre la venta.
- **D-7:** el efectivo entregado se guarda.

## Decisiones de Agus
- Lo entregado es **opcional**. Si queda vacío, el cliente pagó justo y se guarda igual al importe.
- Si se paga todo en efectivo, el importe aplicado se completa solo con lo que falta, y la vendedora carga solo "Entregó". Así no vuelve el OVERPAYMENT que quedó pendiente de F1.1.
- Tiene que haber un test de que el descuento por medio (D-5) se calcula sobre lo **aplicado**, no sobre lo entregado.

## Contrato
Se mantienen las convenciones del prototipo (D-4).

**Pedido:** cada componente de `payments` (en `POST /sales/quote` y `POST /sales`) y de `components` (en `POST /payments`) admite:
- `amount`: lo aplicado. Es opcional **solo** para **un** efectivo que trae `tendered`; en ese caso el servidor aplica lo que falta, sin superar lo entregado.
- `tendered`: lo entregado. Solo en efectivo.

**Respuestas:**
- La vista previa suma `payments[]` con `{method, amount, tendered, change}` por componente, más el `change` total.
- `POST /sales` y `POST /payments` devuelven `payment.change` y `payment.components[]` con lo entregado y el vuelto.

**Errores (400):**
| Código | Cuándo |
|---|---|
| `TENDERED_INSUFFICIENT` | Lo entregado es menor que el importe cargado |
| `TENDERED_NOT_CASH` | Se manda `tendered` en un medio que no es efectivo |
| `INVALID_AMOUNT` | Falta el importe en un medio que no es efectivo, o en un efectivo sin entregado |
| `MULTIPLE_AUTO_CASH` | Hay más de un efectivo sin importe |
| `PAYMENT_ALREADY_COVERED` | Los otros medios ya cubren el total |

**Por qué no "solo entregado" como en el ejemplo 4.4 de `06`:** el pago mixto ("$2.000 en efectivo, entrega $5.000, más débito") necesita lo aplicado y lo entregado por separado. Va como ajuste de `06` §4.4 en "Pendiente de llevar al diseño".

## Datos
- Migración aditiva `202611080001_payment_tendered`: `PaymentComponent.tenderedAmount DECIMAL(18,2) NULL`.
- CHECK `payment_component_tendered_cash`: solo en efectivo y nunca menor que lo aplicado.
- Los registros viejos quedan en NULL y se muestran sin vuelto.
- Reversión: `rollback.sql`.

## Lógica (`commerce/calculation.ts`, `commerce/store.ts`, `commerce/ticket.ts`)
- **`resolvePayments`** resuelve lo aplicado y el vuelto de cada medio, con `Decimal`.
- **Elegibilidad del descuento por medio:** se mide con lo **aplicado**.
- **Movimiento de cuenta:** sigue siendo lo aplicado, así que el esperado de la caja no cambia por el vuelto.
- **Vuelto:** se guarda `tenderedAmount`. La auditoría `payment.created` suma el vuelto.
- **Ticket y correo:** "Efectivo $X · entregó $Y · vuelto $Z".
- **Idempotencia:** el reintento devuelve el mismo vuelto (`runOperation`).
- **`quoteHash`:** incluye lo entregado.

## Pantalla (`Commerce.tsx`, `PaymentEditor`)
- En efectivo aparece el campo **"Entregó"**.
- Si el único medio es efectivo, no hay campo de importe: "Se aplica lo que falta del total". En pagos mixtos, el importe del efectivo es opcional.
- El vuelto se ve en vivo, con lo que devuelve la vista previa del servidor. En la revisión aparece "Vuelto a entregar". Al confirmar, el aviso muestra el vuelto.
- En el cobro de ventas anteriores vale lo mismo, con validación en el cliente y en el servidor.

## Tests
- **Unitarios:**
  - entrega 20.000 para 12.345: vuelto de 7.655, y se aplica 12.345;
  - entregado vacío: paga justo;
  - entregado menor: 400;
  - entregado en débito: 400;
  - mixto: efectivo 2.000 entregando 5.000, más débito. Vuelto 3.000 y la caja suma 2.000;
  - D-5 sobre lo aplicado;
  - el `quoteHash` cambia si cambia lo entregado;
  - ticket y correo;
  - la vista previa de la web.
- **Integración** (`verify-cash-commerce`, MySQL de prueba):
  - venta solo con lo entregado: vuelto, y el esperado de la caja suma lo aplicado;
  - `tenderedAmount` guardado;
  - reintento con el mismo vuelto;
  - el ticket;
  - el CHECK, por SQL directo.
