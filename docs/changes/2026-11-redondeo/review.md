# F1.1 · Redondeo del total hacia abajo · Revisión de cierre

> 07/11/2026 · Rama `tp2/f1-1-redondeo` · RF-VEN-04, RN-VEN-01, CA-VEN-04. Plan en `plan.md`.

## Qué cambió y por qué
- **`apps/api/src/commerce/calculation.ts`.** El total pasa a `ROUND_DOWN`, que es lo que pide RN-VEN-01. El `candidateTotal` también pasa a `ROUND_DOWN`: con ese valor se decide si el pago califica para el descuento por efectivo o transferencia, y tiene que usar el mismo criterio que el total. Si no, un pago exacto podía perder el descuento.
  - El `ROUND_HALF_UP` del `Decimal.clone` de la línea 5 no se tocó, porque solo afecta los cálculos intermedios y no el total.
- **`apps/web/src/features/sales/newSale.ts`.** El "total sin descuentos" tachado se trunca, igual que el total. Lo decidió Agus.
- **Total $0.** Si el subtotal no llega a $1, el total queda en $0. Agus aceptó este caso límite. Cualquier pago en ese caso es sobrepago y se rechaza.
- **Datos.** No hay migración. Las ventas confirmadas conservan su total: la venta, el cobrable y el ticket guardan los valores cotizados, y los reintentos devuelven el resultado guardado.
- **`scripts/verify-cash-commerce.mjs`.** Recalculé los importes sintéticos: 3.266 → 3.265, 11.728 → 11.727, 10.728 → 10.727 y Payway 2.266 → 2.265. También agregué el borde del descuento por efectivo: el pago exacto confirma y un peso de más da 400 `OVERPAYMENT`.

## Tests y verificación
| Comando | Resultado |
|---|---|
| `npm test` (Node 24.22.1) | API: 96 ok, 0 fallas, 2 omitidos (MySQL). Web: 25 ok |
| Tests MySQL (`TICKET_DB_TEST=1`, `SALES_HISTORY_DB_TEST=1`) | 2 ok |
| `npm run typecheck` / `npm run build` | ok |
| `scripts/verify-cash-commerce.mjs` contra un MySQL desechable (contenedor temporal en el puerto 3317, credenciales de prueba, borrado al final) | PASS, con el script corregido; incluye el descuento por renglón del detalle |

Tests nuevos:
- CA-VEN-04: 12.345,80 y 12.345,50 dan 12.345.
- Bordes: total exacto, ,999 y total $0. Con total $0, un pago queda como sobrepago.
- Descuento por medio: con el pago igual al total truncado califica; con un centavo menos, no.
- El tachado de la web se trunca.

## Revisiones
- **revisor:** aprobó con observaciones de severidad baja.
  - Mostrar el ajuste con muchos decimales → queda en el "Pendiente 1".
  - Faltaban tests de elegibilidad negativa → agregados.
  - Actualizar el estado del plan → hecho.
  - `engines` contra `--test-isolation` → resuelto en un commit aparte (`chore`).
- **seguridad:** aprobó sin hallazgos críticos ni altos.
  - Recomendó los tests de total $0 con pago y del borde con `OVERPAYMENT` en la confirmación real → agregados.
  - Informativo: una cotización abierta durante el despliegue da 409 `QUOTE_CHANGED`, que es una falla segura.
  - Informativo: al precargar en el mostrador el total sin descuento puede saltar un `OVERPAYMENT`. Es de antes de este cambio y se lo paso a qa-ux.

## Pendientes
1. ~~Cómo mostrar los importes con decimales~~ → **resuelto**, ver "Presentación con 2 decimales".
2. **Corregido** (commit aparte de test): la aserción de la línea 72 del script de verificación estaba desactualizada desde `7fd89fa` (03/11), sin relación con F1.1. En la línea 72 espera 404 cuando la vendedora consulta una venta propia de hoy con fecha de comprobante anterior. Desde ese commit la vendedora ve "lo registrado hoy" (`commerce/store.ts:100`, `sales-query.ts:28`), así que la respuesta es 200. Por eso CI va a fallar en ese paso. La corrección es de una línea, en un commit aparte de test, y la dejo para que la apruebe Agus.
3. Nota de `05:316`: el diccionario dice "subtotal − descuentos + ajuste = total", pero en el código el `subtotal` ya tiene los descuentos restados. Es anterior a este cambio.

## Presentación con 2 decimales (decidido por Agus)
**Problema.** Truncar solo el subtotal y el ajuste no cerraba, porque los renglones seguían mostrando $ 1.311,65625. La regla elegida es que todo se muestre con 2 decimales y que las cifras de cierre se deriven de lo que se muestra:

- **Renglones:** se truncan a centavos, hacia cero.
- **Subtotal:** es la suma de los renglones mostrados.
- **Total sin descuentos:** es la suma de los brutos de cada renglón, truncados.
- **Descuentos:** total sin descuentos − subtotal.
- **Redondeo:** total − subtotal.

Lo guardado no cambia (venta, ticket y cotización). Cada cifra que se muestra difiere de la guardada en menos de un centavo por renglón.

**Dónde se aplica:**
- **Pantalla de venta:** carrito, totales en vivo y tachado.
  - En el tachado, el "descuento" incluye el redondeo, así que tachado − descuento = total.
  - Cuando hubo redondeo, la etiqueta dice "… y redondeo".
- **Revisión antes de confirmar:** suma las filas "Total sin descuentos" y "Descuentos" cuando hubo descuento.
- **Ticket web y correo:** texto y HTML.
- **Implementación:**
  - En la web, `displayTotals` / `displayCents` en `salesPresentation.ts`, con BigInt.
  - En el correo, `ticketDisplayTotals` en `ticket.ts`, con Decimal.
  - Los dos dan los mismos números.

**Caso verificado.** Datos ficticios: budín de $4.200 con 15 %, granola de 0,125 kg a $12.345 con 15 % y almendras de 0,333 kg a $9.870 con 15 %.

| | Importe |
|---|---|
| Renglones | $ 3.570,00 · $ 1.311,65 · $ 2.793,70 |
| Total sin descuentos | $ 9.029,83 |
| Descuentos | $ 1.354,48 |
| Subtotal | $ 7.675,35 |
| Redondeo | $ −0,35 |
| Total | $ 7.675,00 |

Las cuentas cierran: 9.029,83 − 1.354,48 = 7.675,35 y 7.675,35 − 0,35 = 7.675,00. En la pantalla de venta el tachado es $ 9.029,83 y "Descuento aplicado: 15 % y redondeo" es $ 1.354,83.

Cómo se verificó:
- Tests en `apps/web/test/sale-cart.test.ts` y `apps/api/test/ticket.test.ts`. El correo no muestra ningún importe con más de 2 decimales.
- El ticket web se miró en el navegador con la vista `?ticket-preview` del servidor de desarrollo. Cargué el caso de forma temporal y después restauré la vista.
- La pantalla de revisión necesita iniciar sesión, así que no se miró en el navegador. La cubren los tests de `displayTotals`, que es la función que usa.

**Caso límite:** con varios renglones de granel, la suma de los truncados puede quedar por debajo del total entero, y entonces el redondeo mostrado sale positivo. Por ejemplo, tres renglones de $0,335 dan un total de $1, y los renglones mostrados suman $0,99, así que el redondeo se ve como +$0,01. Es solo presentación y la diferencia es de menos de un centavo por renglón.

**Fuera de alcance:** el detalle de la venta en `Sales.tsx` sigue mostrando los importes guardados por renglón y el total, sin subtotal ni redondeo.

### Revisión de la presentación (revisor)
**Veredicto:** se puede mergear. Cierran el carrito, los totales en vivo, la revisión, el ticket web y el correo, y la web y el correo dan los mismos números.

**Aplicado:**
- El resumen tachado se oculta si el descuento mostrado no es positivo.
- Tests nuevos del caso límite (redondeo mostrado de +0,01) en la web y en el correo.

**Decidido por Agus:**
1. **Redondeo mostrado positivo: no se muestra.** El redondeo se ve solo cuando es negativo, en la pantalla de venta, la revisión, el ticket web, el correo y el detalle. Cuando sale positivo (+0,01 por truncar renglones chicos), la fila se oculta. En ese caso límite los renglones mostrados quedan por debajo del total por menos de un centavo cada uno. Con redondeo $ 0,00 la fila tampoco se muestra; antes la pantalla de venta y la revisión mostraban "$ 0,00".
2. **Detalle de venta (`Sales.tsx`): corregido.**
   - La consulta de ventas (`GET /sales` y `GET /sales/:id`) devuelve en cada renglón `discountAmount` = cantidad × precio − neto (exacto) y los importes con `toFixed()`, sin notación científica.
   - El detalle muestra los renglones con 2 decimales y las filas "Total sin descuentos", "Descuentos", "Subtotal" y "Redondeo" antes del total.
   - Es un campo nuevo en el contrato: queda anotado para `06` §4 en `../2026-11-tp2-fase-0/dudas.md`.

**Anotado, viene de antes de este cambio:**
- Los renglones de la cotización usan `Decimal.toString()`. Con importes menores a 1e-7 sale notación científica, y entonces la web vuelve a mostrar los importes crudos. Es muy improbable.
- El correo muestra "Descuentos" y "Redondeo" aunque valgan $ 0,00. El ticket web los oculta.

## Commits (sin push)
- `fix(ventas): redondea el total hacia abajo a favor del cliente (RN-VEN-01)`
- `chore: exige Node 24 como .nvmrc`
- `test(ventas): actualiza la aserción de ventas de la vendedora con fecha anterior`
- `feat(ventas): muestra importes a 2 decimales que suman el total`
