# F3.7 PR B · apertura del corte (proveedores, cuentas y Payway) · plan

> Carril normal, con `seguridad` (dinero) · 03/12/2026, actualizado el 09/12 · **Con las decisiones de Agus del 03/12
> (D-148) y sus respuestas del 04/12 (D-151) de `changes/2026-11-tp2-fase-0/dudas.md`.** Las cuatro preguntas que quedaban
> las respondió Agus el 09/12 (D-152, ver "Preguntas para Agus"). No se implementa nada hasta el ok del plan.

## Qué pide el diseño
- **plan.md de F3.7, decisión 5:** "Proveedores: tabla nueva `SupplierOpening`, en el PR B". En el corte se abren
  proveedores, cuentas y Payway (PAY-05). D-144 lo confirma ("PR B = proveedores, cuentas y Payway (corte)").
- **`05` F-3:** los saldos entran como aperturas, nunca como ventas ficticias. La dueña los aprueba antes de operar
  (RF-MIG-01). Una ejecución repetida no duplica.
- **Modelo v1:**
  - las aperturas de proveedor producen obligaciones pagables;
  - los pendientes de Payway se cargan como pendientes de apertura identificados, sin volver a cobrar al cliente y sin
    componentes de cobro ficticios;
  - la vendedora no ve nada de esto.
- **`06` §4.2:** la migración es el CLI `opening:*`, con el SHA del acta. El corte se suma ahí, con planillas nuevas
  (D-151). **`08` 4.2:** aprueban A y S; ejecuta solo S.

## Lo que ya hay (PR A) y se reutiliza
El CLI `opening:preview` y `opening:apply` ya trae:
- el guard de base;
- `--real`, con la frase de confirmación y la contraseña del actor verificada;
- el acta determinista con su SHA;
- la transacción `ReadCommitted` con bloqueos en orden y conciliación adentro;
- la auditoría sin nombres;
- la detección de "ya aplicado".

El PR B usa la misma estructura, con planillas, validaciones y acta propias.

## Decisiones de Agus (03/12/2026, D-148)
1. **Cuentas: opción (b), cuentas nuevas desde el corte.**
   - El CLI crea y abre en lote las cuentas del corte, cada una con su apertura.
   - Las cuentas de la convivencia quedan archivadas como de prueba. No se borran (RNF-05).
   - **Payway igual:** una cuenta nueva que abre con la suma de los pendientes del reporte del corte. Así no se cuenta
     dos veces lo que importó la convivencia.
2. **Payway:** una fila por operación. Cada pendiente es un `ProcessorOpening` identificado por su `TID` (ver
   "Respuestas de Agus").
3. ~~**Proveedores:** factura por factura, con vencimiento, si Loguisoft lo exporta.~~ **Cambia con D-151:** un saldo
   por proveedor, con la fecha del corte, sin vencimiento e identificado por `PersonaID`.
4. **Saldos a favor nuestros:** se resuelven en Loguisoft antes del corte. El signo y las cuentas mezcladas: ver
   "Respuestas de Agus".
5. **Proveedor inexistente o inactivo:** se rechaza y se frena todo. **Gastos sin proveedor** (servicios, alquiler):
   no se abren; se cargan como gastos normales después del corte.
6. **Deuda o pagos de proveedores ya cargados en Indecia: se rechaza la apertura.** Regla de la convivencia: en Indecia
   no se cargan documentos de compra, gastos ni pagos; solo recepciones y bajas. Va en MIG-11 y en el manual (QA-04).
7. **Moneda:** todo en pesos (D-151).
8. **Corte y acta:** un solo corte, una sola acta y un solo `--apply`, al cierre del último día con Loguisoft, con la
   app detenida. Las cajas las cuentan la dueña y Agus.
9. **Requisitos previos, exigidos por el CLI:** la apertura del PR A aplicada y el respaldo (D-146) en verde, con la
   restauración de prueba hecha.
10. **Firmas:** las mismas que en el PR A.

## Respuestas de Agus (04/12/2026, D-151)
- **Payway, dos reportes** (muestras ficticias y detalle de columnas en `muestra-ficticia/LEEME.md`):
  - **movimientos:** una fila por operación, separado por `;`. Trae `TID` (texto: mezcla números y letras),
    `Fecha Acreditado`, `Estado actual`, `Medio de pago`, `Monto bruto`, `Establecimiento`, cuotas, QR y billetera;
  - **liquidaciones:** una fila por día y marca, separado por `,`, con `TOTAL_BRUTO`, `COSTO_DE_SERVICIO`, `IMPUESTOS`
    (en negativo) y `TOTAL_NETO`. La primera línea es un título y el encabezado está en la segunda;
  - **cruce:** `Fecha Acreditado` + `Establecimiento` del movimiento = `FECHA` + `ESTABLECIMIENTO` de la liquidación,
    y la suma de los brutos coincide;
  - **pendientes del corte:** las operaciones sin `Fecha Acreditado` o que se acreditan después del corte. Cada una es
    un `ProcessorOpening` con `sourceKey` derivado del `TID`;
  - **estados:** solo se conoce `ACREDITADO`. ~~Un estado desconocido se rechaza y se informa en el acta.~~
    **Cambia con D-152:** un estado desconocido **frena el corte** (ver la pregunta 2).
- **Proveedores:** Loguisoft no exporta las facturas con vencimiento (el detalle de cuenta corriente trae la fecha
  vacía, `01/01/0001`, y no vincula los recibos con las facturas). Se usa el **listado de saldos de proveedores** (`PersonaID`,
  `NombreCompleto`, `SaldoProveedor`; muestra en `muestras/saldos-proveedores-ejemplo.csv`):
  - un saldo por proveedor, con la fecha del corte, sin vencimiento, identificado por `PersonaID`;
  - proveedor inexistente o inactivo en Indecia: se rechaza y se frena (decisión 5);
  - saldos menores a $10: se abren igual y van en una sección aparte del acta.
- **Signo:** en el listado, positivo = le debemos, y un proveedor sin deuda no aparece. En el detalle de cuenta
  corriente es al revés. El importador lee el listado.
- **Cuentas mezcladas:** no hay. Loguisoft lleva por separado el saldo de cliente y el de proveedor.
- **Moneda:** todo en pesos; no hace falta campo de moneda.
- **Cuentas de la convivencia:** alcanza con `Account.active = false`, sin una marca de "de prueba".
- **CLI:** el corte se suma a `opening:*`, con planillas nuevas dentro del contrato de `06` §4.2. No va un `cutover:*`.

## Preguntas para Agus (respondidas el 09/12, D-152)
1. **Vencimiento de la deuda de apertura:** `Payable.dueOn` = **la fecha del corte** (opción a). No cambia el esquema;
   toda la deuda abierta figura con esa fecha.
2. **Estado desconocido en un pendiente de Payway: frena el corte** (opción a). Se ve en el `opening:preview`, Agus
   lo revisa en Payway y recién después se aplica. Reemplaza lo de "se rechaza la fila" de D-151.
3. **Saldo negativo de proveedor:** ya estaba decidido en D-148 (punto 4): los saldos a favor nuestro se resuelven en
   Loguisoft antes del corte, así que **un negativo frena el corte**.
4. **`TID`:** Agus no lo puede confirmar. **El importador valida que sea único en el reporte; si hay un duplicado,
   frena el corte.**

## Choques con el código actual
1. **Proveedores (sigue abierto):** Compras solo reconoce deudas que vienen de una factura o de un gasto. Una deuda de
   apertura no se vería en los listados, no entraría en la cuenta corriente del proveedor y no se podría pagar.
   - El CHECK `payable_origin_exactly_one` lo impide en la base.
   - El código lo supone en `payments.ts:112` y en `documents.ts` (`onlyLive`, `payableDto`, `supplierLedger`).
   - Hay que sumar un tercer origen, y eso es contrato nuevo en `06` §4.
2. **Cuentas (resuelto con la decisión 1):** `writeOpening` rechaza abrir una cuenta que ya tiene apertura o
   movimientos (`ACCOUNT_ALREADY_STARTED`). Con cuentas nuevas desde el corte, eso no choca: cada cuenta del corte nace
   con su apertura.
3. **Payway (resuelto con las decisiones 1 y 2):** la apertura de la cuenta Payway nueva es igual a la suma de los
   pendientes, y se concilia adentro de la transacción. Ya no hace falta un origen nuevo en el movimiento de cuenta.

## Alcance
- **Migración aditiva:**
  - la tabla `SupplierOpening`;
  - en la deuda, el origen "apertura de proveedor", reemplazando el CHECK de origen único por uno de tres orígenes;
  - en `ProcessorOpening`, la referencia de la operación: `sourceKey` (texto, único) ya alcanza para el `TID`;
  - ~~`Payable.dueOn` opcional, solo si Agus elige la opción (b) de la pregunta 1;~~ no hace falta: `dueOn` = fecha del corte (D-152);
  - para archivar las cuentas de la convivencia, `Account.active = false`, que ya existe (D-151).
- **Lógica y CLI** del corte, sobre la base del PR A, **dentro de `opening:*`** con planillas nuevas (D-151). Primero
  el contrato de esas planillas en `06` §4.2:
  - crea y abre en lote las cuentas del corte y archiva las de la convivencia;
  - abre la cuenta Payway nueva con la suma de los pendientes y un `ProcessorOpening` por pendiente;
  - abre la deuda de proveedores con un saldo por proveedor (`PersonaID`), desde el listado de saldos;
  - lee los dos reportes de Payway, los cruza por fecha acreditada y establecimiento, y toma como pendientes las
    operaciones sin fecha acreditada o acreditadas después del corte;
  - rechaza si hay deuda o pagos de proveedores en Indecia (decisión 6), si el proveedor no existe o está inactivo
    (decisión 5), si faltan los requisitos previos (decisión 9), si un saldo de proveedor es negativo, si un
    pendiente de Payway tiene un estado desconocido o si un `TID` se repite (D-152). La deuda abierta lleva
    `dueOn` = fecha del corte.
- **Compras:** la deuda de apertura se ve, entra en la cuenta corriente y se paga. Va primero el contrato en `06` §4.
- **Acta** con proveedores (con la sección aparte de los saldos menores a $10), cuentas y Payway, la conciliación y
  las firmas. Planillas ficticias de muestra (las de `muestra-ficticia/` y `muestras/`).
- **Tests desde los criterios** (CA-MIG nuevos, a llevar a `03` para Mati):
  - apertura completa y conciliada;
  - un rechazo no cambia nada;
  - SHA distinto;
  - repetir no duplica;
  - deuda o pagos de proveedores previos en Indecia: se rechaza;
  - proveedor inexistente o inactivo: se rechaza;
  - sin la apertura del PR A o sin el respaldo en verde: se rechaza;
  - saldo de proveedor negativo: frena;
  - estado de Payway desconocido: frena, y el `opening:preview` lo muestra;
  - `TID` repetido: frena;
  - la deuda abierta tiene `dueOn` = fecha del corte;
  - el guard de base;
  - la deuda de apertura se paga parcialmente y aparece en la cuenta corriente;
  - la cuenta Payway nueva abre con la suma exacta de sus pendientes;
  - un pendiente de Payway no se puede liquidar dos veces;
  - las cuentas de la convivencia quedan archivadas, no borradas.
- **Revisión:** `revisor` y `seguridad`. La vía nueva de deuda pagable solo la crea el CLI y la vendedora no la ve.

## Riesgos (dinero)
- **El corte frena casi seguro la primera vez por un estado desconocido de Payway:** los pendientes justamente no
  están acreditados y hoy solo se conoce `ACREDITADO`. Conviene ver los estados con un reporte real antes del día del
  corte. **Pregunta abierta para el plan:** cómo se destraba (sumar el estado a la lista conocida por PR, un mapeo en
  la planilla o una opción del CLI).
- **Deuda de proveedor contada dos veces** (apertura más factura cargada en la convivencia): lo evita la regla de la
  decisión 6, y el CLI rechaza si encuentra deuda o pagos.
- **Pendiente de Payway contado dos veces** (apertura más ventas importadas): lo evita la cuenta Payway nueva, que
  abre solo con los pendientes del reporte.
- Saldo de la cuenta Payway que no cierra con la suma de sus pendientes: se concilia adentro de la transacción.
- **Signo invertido en proveedores:** el importador lee solo el listado de saldos (positivo = le debemos). Un saldo
  negativo frena el corte (D-152).
- **Leer el reporte equivocado de Payway** (el título de la liquidación tomado como encabezado, o los separadores
  cambiados): el importador valida el encabezado esperado de cada reporte y frena si no coincide.
- **`TID` leído como número** (pierde ceros o letras): se lee siempre como texto.
- **`TID` que no es único:** no está confirmado; el importador valida que no se repita y, si se repite, frena (D-152).
- Usar por error una cuenta archivada de la convivencia después del corte.
- Abrir con la app andando: el CLI no la frena, solo falla la conciliación. El procedimiento pide la app detenida
  (decisión 8).

## Despliegue (tentativo)
1. Control previo: `migrate status`, apertura del PR A aplicada y respaldo en verde con la restauración de prueba hecha.
2. Respaldo con la app detenida.
3. La migración aditiva antes que el código.
4. El código, después `opening:preview` con las planillas del corte y los datos reales, la firma y
   `opening:apply --real`, al cierre del último día con Loguisoft.
5. Reversión: antes de operar, restaurar el respaldo. Ya operando, correcciones compensatorias. La migración se puede
   volver atrás mientras ninguna fila use los orígenes nuevos.
