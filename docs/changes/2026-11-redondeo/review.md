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
| `scripts/verify-cash-commerce.mjs` contra un MySQL desechable (contenedor temporal en el puerto 3317, credenciales de prueba, borrado al final) | PASS, con una aserción vieja ajustada solo en una copia temporal (ver "Pendiente 2") |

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
1. **Cómo mostrar los importes con decimales.** Agus pidió mostrar el ajuste con 2 decimales. Lo verifiqué con un caso con descuento: budín de $4.200 con 15 %, granola de 0,125 kg a $12.345 y almendras de 0,333 kg a $9.870, todo con 15 %. Datos ficticios.
   - **Hoy, con precisión completa,** la revisión, el ticket y el correo **cierran exacto**: renglones + ajuste = total. El problema es que se ven hasta 5 decimales: $ 1.311,65625, $ -0,35975.
   - **Si solo se pasan subtotal y ajuste a 2 decimales, no cierra:** los renglones siguen mostrando $ 1.311,65625 y el subtotal $ 7.675,35. Por eso no lo cambié.
   - **En la pantalla de venta, el tachado y el descuento no cierran con el total cuando hay granel con descuento.** Por ejemplo, $ 5.743 − $ 861,46875 ≠ $ 4.881. Esto ya pasaba antes.
   - Propuesta para que decida Agus: armar la presentación a 2 decimales y **derivar** las filas de cierre.
     - Los renglones se muestran truncados a 2 decimales.
     - El subtotal es la suma de los renglones que se muestran.
     - Descuentos = total sin descuentos mostrado − subtotal mostrado.
     - Redondeo = total − subtotal mostrado.
     - En la base no cambia nada. Cada valor que se muestra difiere del guardado en menos de 1 centavo por renglón.
     - Ejemplo: sin descuentos $ 9.029,83 − descuentos $ 1.354,48 = subtotal $ 7.675,35; redondeo $ −0,35; total $ 7.675,00.
2. **El script de verificación estaba desactualizado desde `7fd89fa` (03/11), sin relación con F1.1.** En la línea 72 espera 404 cuando la vendedora consulta una venta propia de hoy con fecha de comprobante anterior. Desde ese commit la vendedora ve "lo registrado hoy" (`commerce/store.ts:100`, `sales-query.ts:28`), así que la respuesta es 200. Por eso CI va a fallar en ese paso. La corrección es de una línea, en un commit aparte de test, y la dejo para que la apruebe Agus.
3. Nota de `05:316`: el diccionario dice "subtotal − descuentos + ajuste = total", pero en el código el `subtotal` ya tiene los descuentos restados. Es anterior a este cambio.

## Commits (sin push)
- `fix(ventas): redondea el total hacia abajo a favor del cliente (RN-VEN-01)`
- `chore: exige Node 24 como .nvmrc`
