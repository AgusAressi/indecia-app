# Domicilio del responsable en la leyenda del art. 6 · review

> Carril rápido · 01/12/2026 · Rama `tp2/leyenda-domicilio` · Pedido de Agus el 01/12 (lista de salida de F3.1).

## Plan acordado
- `CONSENT_LEGEND_ADDRESS` (`apps/web/src/features/people/customers.ts`) pasa a "Calle Ficticia 123, local 1 y 2", el domicilio
  del local que pasó Agus. La leyenda del alta queda "Indecia (Calle Ficticia 123, local 1 y 2) es responsable de estos datos…".
- En la lista de salida de F3.1 (`2026-11-f3-1-clientes/review.md`):
  - sale el ítem del domicilio (queda solo confirmar el texto en la consulta legal, CA-SEG-07);
  - entra "Confirmar en la consulta legal (D-022) si la leyenda del art. 6 necesita el texto sobre el órgano de control
    (AAIP)".

## Desvíos
- **Sin capturas.** El cambio es una sola cadena, y el test de la web comprueba el texto que se ve. Para sacar la captura
  hacía falta levantar MySQL y la API, que el carril rápido no pide.

## Verificación (Node 24)
- `npm run typecheck`: pasa.
- `npm test -w apps/web`: pasan 205 de 205. El test de la leyenda ahora comprueba que empiece con el domicilio.
- `npm run build`: pasa.
