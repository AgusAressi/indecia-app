# F2.6 · Ajustes D-126, D-127, D-129 y D-130b · Review

> Rama `tp2/f2-6-ajustes`, después del PR #35. Decisiones de Agus del 17/11/2026 en `changes/2026-11-tp2-fase-0/dudas.md`
> (D-124 a D-130). Carril normal: D-126 y D-127 tocan costos y stock.

## Qué se hizo
- **D-126:**
  - **Costo de la baja de un lote de conteo:** el último costo de recepción del SKU, si no hay el `sourceCost`, y si no hay ninguno queda pendiente (`lastReceiptCost`).
  - **Completar a mano:** A y S completan el costo de una baja pendiente con motivo y auditoría (`stock.write_off.cost.set`). Lo hacen desde "Cargar costo" en Pérdida por mermas, con `POST /stock/write-offs/{id}/cost` y permiso `stock.adjust`.
  - **Una sola vez:** si la baja ya tiene costo, da 409 `WRITE_OFF_COST_SET`; corregirlo no entra.
- **D-127:** anular una recepción con bajas vigentes en sus lotes da 409 `RECEIPT_HAS_WRITE_OFFS`. Primero se anulan las bajas. El control se hace con los SKU ya bloqueados.
- **D-129:** la lista de lotes y las tareas muestran "No aplica" para un producto "no vence" (`lotDateStatus`), aunque el lote tenga fecha o se haya avisado antes.
- **D-130b:** desde la tarea, un lote vencido abre "Dar de baja" con todo el saldo y el motivo "Vencido"; los demás abren vacíos.
- **Además:**
  - **La web** muestra el origen `COUNT` como "Conteo".
  - **Los textos del costo pendiente** mencionan "Cargar costo".
  - **Un costo total que no entra en la columna** da 400, en lugar de un 500.

## Desvíos y por qué
- **El último costo es por SKU (presentación), no por producto:** el de 500 g no es el de 1 kg. Toma la recepción vigente más reciente que tenga costo. Queda para confirmar en D-133.
- **"Cargar costo" se puede usar en cualquier baja pendiente,** también en la de un lote de recepción con el renglón sin costo. El diálogo avisa que ese costo queda aunque después se cargue el de la factura. Queda para decidir en D-132.

## Verificación (Node 24, `indecia-test-db`, datos ficticios)
- **typecheck y build:** pasan.
- **`npm test`:** la API, 171 pasan y 8 omitidos (los de MySQL); la web, 142 de 142.
- **Los 5 `verify-*.mjs`:** pasan. `verify-procurement` suma la ruta nueva por HTTP: la vendedora recibe 403; un campo de más o un costo que no es texto dan 400; una baja que ya tiene costo da 409.
- **`verify-cash-commerce` dio un 503 una vez:** dos corridas usaron la misma base a la vez. Corrido solo, pasa.
- **Tests de MySQL (de a uno), 24 de 24:**
  - D-127: la anulación de la recepción da 409 y, anulada la baja, se anula;
  - D-126: la baja del lote de conteo queda pendiente; la vendedora recibe 403; A la completa con auditoría; una segunda vez da 409; con el costo de la recepción cargado, la siguiente baja lo toma.
- **Tests unitarios:**
  - el costo del lote de conteo;
  - el costo que se completa, con hasta 6 decimales y nunca negativo;
  - `lotDateStatus`;
  - en el test de recepciones, el 409 de D-127.
- **Navegador:**
  - las almendras ("no vence") muestran "No aplica";
  - una baja de leche sin costo quedó pendiente con el texto nuevo;
  - "Cargar costo" con $ 450,50 la pasó a sumar al total.
- **Sin capturas:** el panel del navegador no dibuja mientras está oculto. Lo verifiqué leyendo los textos de la página.

## Revisión
- **`seguridad`: sin bloqueantes.** Se corrigieron:
  - el test HTTP de la ruta nueva;
  - el tope del costo total;
  - el texto del diálogo;
  - el formato de `CountLine`.

  La fila de `08` §4.2 quedó en "Pendiente de llevar al diseño".
- **`revisor`:**
  - **B-1, corregido:** la transacción falsa de `procurement-receipts.test.ts` no tenía `stockWriteOff`, y ahora prueba el 409.
  - **Menores, corregidos:** los textos del costo pendiente y el origen `COUNT` en la web.
  - **Preguntas para Agus:** D-132 y D-133.
