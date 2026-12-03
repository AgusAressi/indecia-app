# F3.7 PR B · apertura del corte (proveedores, cuentas y Payway) · plan

> Carril normal, con `seguridad` (dinero) · 03/12/2026 · **Con las decisiones de Agus del 03/12 (D-148 de
> `changes/2026-11-tp2-fase-0/dudas.md`).** Faltan cinco datos de Agus para cerrarlo (ver "Pendiente de Agus"). No se
> implementa nada hasta su ok.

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
- **`06` §4.2:** la migración es el CLI `opening:*`, con el SHA del acta. **`08` 4.2:** aprueban A y S; ejecuta solo S.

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
2. **Payway:** una fila por operación o por lote. Cada pendiente es un `ProcessorOpening` identificado. Las columnas
   del reporte las pasa Agus.
3. **Proveedores:** factura por factura, con vencimiento, si Loguisoft lo exporta (lo averigua Agus).
4. **Saldos a favor nuestros:** se resuelven en Loguisoft antes del corte. El signo y las
   cuentas mezcladas los confirma Agus.
5. **Proveedor inexistente o inactivo:** se rechaza y se frena todo. **Gastos sin proveedor** (servicios, alquiler):
   no se abren; se cargan como gastos normales después del corte.
6. **Deuda o pagos de proveedores ya cargados en Indecia: se rechaza la apertura.** Regla de la convivencia: en Indecia
   no se cargan documentos de compra, gastos ni pagos; solo recepciones y bajas. Va en MIG-11 y en el manual (QA-04).
7. **Moneda:** la confirma Agus.
8. **Corte y acta:** un solo corte, una sola acta y un solo `--apply`, al cierre del último día con Loguisoft, con la
   app detenida. Las cajas las cuentan la dueña y Agus.
9. **Requisitos previos, exigidos por el CLI:** la apertura del PR A aplicada y el respaldo (D-146) en verde, con la
   restauración de prueba hecha.
10. **Firmas:** las mismas que en el PR A.

## Pendiente de Agus (para cerrar el plan)
- Las **columnas del reporte de Payway** (decisión 2).
- Si **Loguisoft exporta las facturas de proveedores** con vencimiento y con el `PersonaID` (decisión 3).
- El **signo** en proveedores: ¿positivo quiere decir "le debemos"? (decisión 4).
- Las **personas que son cliente y proveedor**: ¿tienen las dos cuentas mezcladas en un solo saldo? (decisión 4).
- La **moneda**: ¿hay algo en dólares? Hoy todo es en pesos y la deuda no tiene moneda (decisión 7).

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

## Alcance (se cierra con lo pendiente)
- **Migración aditiva:**
  - la tabla `SupplierOpening`;
  - en la deuda, el origen "apertura de proveedor", reemplazando el CHECK de origen único por uno de tres orígenes;
  - en `ProcessorOpening`, la referencia de la operación o del lote, si hoy no alcanza (según las columnas de Payway);
  - para archivar las cuentas de la convivencia, `Account.active` ya existe (`schema.prisma`). **Pregunta para Agus:**
    ¿alcanza con `active = false`, o hace falta una marca de "de prueba" que las distinga de una cuenta dada de baja?
- **Lógica y CLI** del corte, sobre la base del PR A. El contrato de `06` §4.2 hoy es `opening:*`. **Pregunta para
  Agus:** ¿se suman planillas nuevas a `opening:*` o va un CLI aparte (`cutover:*`)? Si es aparte, primero el contrato
  en `06` §4:
  - crea y abre en lote las cuentas del corte y archiva las de la convivencia;
  - abre la cuenta Payway nueva con la suma de los pendientes y un `ProcessorOpening` por pendiente;
  - abre la deuda de proveedores factura por factura;
  - rechaza si hay deuda o pagos de proveedores en Indecia (decisión 6), si el proveedor no existe o está inactivo
    (decisión 5) o si faltan los requisitos previos (decisión 9).
- **Compras:** la deuda de apertura se ve, entra en la cuenta corriente y se paga. Va primero el contrato en `06` §4.
- **Acta** con proveedores, cuentas y Payway, la conciliación y las firmas. Planillas ficticias de muestra.
- **Tests desde los criterios** (CA-MIG nuevos, a llevar a `03` para Mati):
  - apertura completa y conciliada;
  - un rechazo no cambia nada;
  - SHA distinto;
  - repetir no duplica;
  - deuda o pagos de proveedores previos en Indecia: se rechaza;
  - proveedor inexistente o inactivo: se rechaza;
  - sin la apertura del PR A o sin el respaldo en verde: se rechaza;
  - negativos;
  - el guard de base;
  - la deuda de apertura se paga parcialmente y aparece en la cuenta corriente;
  - la cuenta Payway nueva abre con la suma exacta de sus pendientes;
  - un pendiente de Payway no se puede liquidar dos veces;
  - las cuentas de la convivencia quedan archivadas, no borradas.
- **Revisión:** `revisor` y `seguridad`. La vía nueva de deuda pagable solo la crea el CLI y la vendedora no la ve.

## Riesgos (dinero)
- **Deuda de proveedor contada dos veces** (apertura más factura cargada en la convivencia): lo evita la regla de la
  decisión 6, y el CLI rechaza si encuentra deuda o pagos.
- **Pendiente de Payway contado dos veces** (apertura más ventas importadas): lo evita la cuenta Payway nueva, que
  abre solo con los pendientes del reporte.
- Saldo de la cuenta Payway que no cierra con la suma de sus pendientes: se concilia adentro de la transacción.
- Signo invertido en proveedores (pendiente de Agus).
- Persona que es cliente y proveedor, con el saldo mezclado (pendiente de Agus).
- Usar por error una cuenta archivada de la convivencia después del corte.
- Abrir con la app andando: el CLI no la frena, solo falla la conciliación. El procedimiento pide la app detenida
  (decisión 8).

## Despliegue (tentativo)
1. Control previo: `migrate status`, apertura del PR A aplicada y respaldo en verde con la restauración de prueba hecha.
2. Respaldo con la app detenida.
3. La migración aditiva antes que el código.
4. El código, después `cutover:preview` con los datos reales, la firma y `cutover:apply --real`, al cierre del último
   día con Loguisoft.
5. Reversión: antes de operar, restaurar el respaldo. Ya operando, correcciones compensatorias. La migración se puede
   volver atrás mientras ninguna fila use los orígenes nuevos.
