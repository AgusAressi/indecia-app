# Cambio chico · Tope de consultas de ventas (D-36) y punto de venta 0002 (D-34)

> 08/11/2026 · Rama `tp2/consultas-ventas`. Agus lo aprobó como cambio chico después de F1.3. Hallazgos de la revisión del PR #3.

## D-36 · Consultas acotadas
- **Contrato:** `GET /sales` para administración (ADMIN o SUPERADMIN), tanto del sistema como del histórico:
  - exige `from` y `to`; si falta alguno, responde 400 `SALES_PERIOD_REQUIRED`;
  - el período puede ser de hasta un año (366 días); si es más largo, responde 400 `SALES_PERIOD_TOO_LONG`.
- **Vendedora:** sigue igual, limitada a lo que registró hoy.
- **Pantalla:** ya manda el período, con el mes actual por defecto. Se suman los mensajes de los dos errores nuevos.
- **Datos:** índice aditivo `Sale(businessDate, id)` (`202611080003_sale_business_date_index`). `HistoricalSale` ya lo tenía.

## D-34 · Punto de venta 0002
- Los tickets nuevos usan el número `0002-NNNNNNNN`; la secuencia sigue igual.
- El histórico de Loguisoft usa `0001`, así que no se repiten números. Las ventas que ya existen conservan su número.

## Tests
- `sales-query.test.ts`:
  - administración sin período, o con solo una fecha → 400;
  - un año exacto → OK;
  - un año más un día → 400, también en el histórico;
  - la vendedora sigue limitada a su día.
- `ticket.test.ts`, `sale-registration.test.ts` y `ticket-db.test.ts`: prefijo `0002`.
