# F1.1 · Redondeo del total hacia abajo

> TP2 · Fase 1 · Rama `tp2/f1-1-redondeo` · Requisitos: RF-VEN-04, RN-VEN-01, CA-VEN-04 (`docs/tp1/03-requisitos.md`). Cambia DEC-01 (HALF_UP) del prototipo.
> Estado: **aprobado por Agus e implementado** (07/11/2026). Cierre en `review.md`.

## Qué cambia
El total de la venta se redondea **una sola vez** a pesos enteros y **siempre hacia abajo**, a favor del cliente. Hoy se redondea al más cercano y $0,50 sube (`ROUND_HALF_UP`).

## Contrato de la API
Sin cambios de forma: `POST /sales/quote` y `POST /sales` devuelven los mismos campos. Lo que cambian son los valores:
- `total` = subtotal truncado a pesos.
- `roundingAdjustment` pasa a ser **≤ 0** (entre −0,999… y 0), igual que en `05` (`ajuste_redondeo`).

## Datos
Ninguno. `Sale.roundingAdjustment` ya es `Decimal(30,15)` con signo. **Las ventas confirmadas no se recalculan:** conservan el total con el que se cobraron (RN-PRE-02, RNF-05).

## Lógica (`apps/api/src/commerce/calculation.ts`)
1. **`:49`**: `total = subtotal.toDecimalPlaces(0, ROUND_DOWN)`. Es el cambio pedido.
2. **`:47`**: `candidateTotal` pasa a usar el mismo `ROUND_DOWN`.
   - Ese valor decide si el pago alcanza para el descuento por efectivo o transferencia (`paid >= candidateTotal`).
   - Si quedara en HALF_UP, un pago exacto de $12.345 sobre un subtotal de $12.345,60 no calificaría, aunque el total real sea $12.345.
   - Los dos redondeos tienen que ser el mismo.
3. **`:5` no se toca.** El `rounding: ROUND_HALF_UP` del `Decimal.clone` solo rige las operaciones intermedias con 50 dígitos de precisión: los % y las divisiones por 100. No redondea el total. Cambiarlo alteraría los importes de cada renglón, que no forman parte de este requisito.
4. **No se agrega ningún mínimo.** Con ROUND_DOWN, un subtotal menor a $1 (por ejemplo, unos gramos de granel) da total $0. Hoy un 100 % de descuento también da $0, y está permitido. Lo dejo así y lo anoto (ver "A confirmar").

## Pantalla (`apps/web/src/features/sales/newSale.ts:23`)
`saleDiscountSummary.originalTotal` es el "total sin descuentos" tachado que se muestra junto al total cobrado. Hoy lo redondea HALF_UP en BigInt (`(gross + scale/2n) / scale`). Propongo truncarlo (`gross / scale`) para que el tachado y el total usen el mismo criterio. Es solo visual: no se cobra.

## Tests (`node --test`)
- **CA-VEN-04**, nuevo en `apps/api/test/commerce.test.ts`:
  - subtotal 12.345,80 → total `12345.00`, ajuste `-0.8`
  - subtotal 12.345,50 → `12345.00`
- **Bordes:**
  - total exacto (12.345,00) → sin ajuste
  - 12.345,999… → `12345.00`
  - subtotal 0,75 → `0.00`
- **Descuento por medio:** un pago en efectivo igual al total truncado califica (`cashDiscountEligible = true`).
- **Ajustes de tests existentes que fijaban HALF_UP:**
  - `commerce.test.ts:78`: 5.188,8125 pasa de `5189.00` a `5188.00`, con ajuste `-0.8125`.
  - `commerce.test.ts:83`: 10,50 pasa de `11.00` a `10.00`.
- **Web**, `apps/web/test/sale-cart.test.ts:12-13`: los `originalTotal` se recalculan con truncamiento (12.883,19 sigue en `12883.00`; 0,50 pasa de `1.00` a `0.00`).
- **Integración con MySQL**, `scripts/verify-cash-commerce.mjs:51-58`. Los importes sintéticos cambian:
  - venta mixta: 3.265,97 da `3265.00` (el QR pasa de 2266 a 2265 para no generar sobrepago)
  - deuda del kg: 11.727,75 da `11727.00`
  - Ajusto los saldos que dependen de esos valores. Corre contra la base local `*_dev`.

## Verificación
`npm run typecheck`, `npm test`, `npm run build` y `scripts/verify-cash-commerce.mjs` sobre la base local. Prueba en el navegador: una venta de granel que deja centavos muestra el total truncado y un ajuste negativo.

## Revisión
`revisor` (contra RN-VEN-01 y CLAUDE.md) y `seguridad` (toca dinero). Al cerrar: `review.md`, PLAN_IMPLEMENTACION (VTA-02 Terminado, F1.1 Terminado) y la propuesta de commit:
`fix(ventas): redondea el total hacia abajo a favor del cliente (RN-VEN-01)`

## Decisiones de Agus
1. El "total sin descuentos" tachado también se trunca: **sí**.
2. Total $0 en una venta de menos de $1: **se acepta**, sin mínimo.
3. Los documentos viejos `docs/23` (DEC-01) quedan como historia y no los edito; manda `03`.
4. El ajuste se muestra con 2 decimales: **pendiente**. Con 2 decimales no cierra contra los renglones; la propuesta está en `review.md`.
