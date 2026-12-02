# F3.7 · Migración para la salida al local · plan

> Carril normal · 01/12/2026 · Aprobado por Agus el 01/12 con las recomendaciones 1, 2, 5, 6, 7 y 8 y seis ajustes
> (D-144). Requisitos: RF-MIG-01; `05` F-3; `08` 4.2 y CA-SEG-08. Decisiones: D-23, D-65, D-80, D-102, D-103, D-107,
> D-108, D-134.

## Decisiones (Agus, 01/12)
1. **CLI con acta firmada, no HTTP.** Reemplaza a `POST /migraciones/*` de `06` §4.2: se anota en `06`.
2. **Corrida real con `--real`:**
   - exige que la base se llame exactamente `indecia`, el SHA-256 del acta firmada y escribir una frase de confirmación;
   - corre con el usuario de la app, no con `indecia_migrate` (ajuste 3);
   - nunca la corre un agente.
3. **Firma el acta la dueña** (ajuste 6). La carga la hace Superadmin.
4. **Saldos negativos de clientes:** los 27 se resuelven en Loguisoft **antes** de la apertura de clientes. El acta los
   lista y, mientras haya alguno, la apertura no se aplica (ajuste 4).
5. **Proveedores:** tabla nueva `SupplierOpening`, en el PR B.
6. **D-108:** el CLI rechaza la apertura si hay movimientos de stock. Ver "Desvío" abajo.
7. **Reversión:**
   - antes de operar, se restaura el respaldo tomado justo antes de cada `--apply`;
   - ya operando, con las correcciones compensatorias que existen;
   - no hay "migración inversa" en el código.
8. **Plantillas CSV propias,** con su muestra ficticia, armadas por la IA (ajuste 5).

**Cuándo se abre cada cosa** (ajuste 1):
- **Inicio de la convivencia:** stock y saldos de clientes, juntos y con el mismo corte. El script diario importa ventas y
  cobros a cuenta, y sin la apertura los saldos no cierran.
- **Corte:** proveedores, cuentas y Payway (PAY-05).

## División en PRs
- **PR A · Apertura de la convivencia:** stock y saldos de clientes, en una sola transacción y con un solo corte
  (D-107), con el acta y `--real`.
- **Respaldo cifrado** (ajuste 2, paso 4 del orden): tarea de Windows, Drive y restauración de prueba. Va **inmediatamente
  después del PR A** y antes de cualquier `--apply` real. Es condición de D-80 y de la reversión (decisión 7).
- **PR B · Apertura del corte:** proveedores (`SupplierOpening`), cuentas en lote y Payway, con su acta.

## PR A en detalle
**Comandos** (`apps/api/src/imports/opening-cli.ts`):
- `npm run opening:template -- <salida.csv>`: arma la planilla del conteo con todos los productos que llevan stock
  (código, nombre, unidad y la columna de cantidad vacía) para que la dueña la complete.
- `npm run opening:preview -- --stock <conteo.csv> --customers <saldos.csv> --cutoff <AAAA-MM-DDTHH:MM> --actor <usuario>
  --acta <acta.md>`: no escribe en la base. Valida todo, escribe el acta y muestra su SHA-256.
- `npm run opening:apply -- <los mismos argumentos> --acta-sha <sha>`: vuelve a calcular el acta y aplica solo si el SHA
  coincide. Con `--real`, además exige la base `indecia` y la frase de confirmación.

**Archivos fuente:** fuera del repo, como los demás importadores.

**Corte:** hora del local (`America/Argentina/Cordoba`), guardado en UTC; no puede ser futuro.

**Validaciones** (cualquier rechazo frena toda la apertura):
- **Conteo:**
  - código que no existe o repetido;
  - cantidad inválida (entera para unidades, hasta 3 decimales para granel, nunca negativa);
  - producto con unidad `PENDING` (hay que clasificarlo antes);
  - producto que no lleva stock.
- **Saldos:**
  - ID de Loguisoft que no existe o que no es cliente;
  - dos filas que llegan al mismo cliente (por los alias);
  - cliente anonimizado;
  - importe inválido (más de 2 decimales);
  - **saldo negativo** (decisión 4).
- **Base:**
  - ya hay una apertura de stock o de clientes (D-107: se carga una sola vez, completa);
  - hay movimientos de stock o cobrables de clientes ya cargados;
  - el actor no es un Superadmin activo.

**Qué hace `--apply`:**
- en una transacción `ReadCommitted`, `openStock` por cada producto contado (lote de apertura sin fecha);
- `CustomerOpening` y su `Collectible` por cada saldo positivo; el saldo 0 no se carga;
- auditoría:
  - `migration.opening.applied`, una sola, con cantidades, totales, el corte y el SHA del acta;
  - `stock.opening` por producto y `customer.opening` por cliente, con el importe y sin nombres.
- **Repetirlo con la misma acta** no duplica nada: responde "ya aplicada".

**Acta** (`acta.md`, fuera del repo; tiene nombres y saldos, se trata como una exportación de Loguisoft, CA-SEG-08):
- base, corte y SHA-256 de cada archivo fuente;
- **stock:** productos contados y total por unidad; productos con `sourceStock` que no se contaron (D-103), para que
  La dueña los cuente o confirme 0; diferencias contra el stock de Loguisoft;
- **clientes:** cantidad y total; la lista de cada saldo (ID de Loguisoft, nombre e importe) para que la dueña la apruebe
  (RF-MIG-01);
- **rechazos,** con los saldos negativos aparte;
- **conciliación:** total contado = total de los movimientos de apertura = stock nuevo; total de saldos = deuda de los
  clientes después de aplicar;
- espacio para la firma de la dueña y la de Superadmin.

El acta no lleva la hora en que se generó: así el mismo archivo da siempre el mismo SHA.

**Plantillas y muestra ficticia:**
- conteo: `codigo;cantidad` (y las columnas de la planilla, que se ignoran);
- saldos: `loguisoft_id;saldo`, con el saldo positivo = el cliente debe;
- se guardan en `docs/changes/2026-12-f3-7-migracion/muestras/`.

**Purga de crudos:** no se guardan filas crudas en la base, así que no hace falta extender F3.8. Los CSV y el acta quedan
fuera del sistema, con la regla de los 90 días (CA-SEG-08).

## Criterios de aceptación (CA-MIG, a llevar a `03`)
- **CA-MIG-01:** con un conteo y saldos válidos, el stock de cada producto contado es lo contado, el de cada producto no
  contado es 0, y la deuda de cada cliente es su saldo.
- **CA-MIG-02:** cualquier rechazo deja la base sin cambios.
- **CA-MIG-03:** sin el SHA del acta, o con uno que no coincide (porque cambió un archivo o la base), no se aplica.
- **CA-MIG-04:** repetir el `--apply` no duplica nada.
- **CA-MIG-05:** con movimientos de stock ya cargados, no se aplica (D-108).
- **CA-MIG-06:** un saldo negativo frena la apertura y aparece en el acta.
- **CA-MIG-07:** `--real` se niega con una base que no se llama `indecia`, y sin `--real` se niega con una que no termina
  en `_dev`.

## Desvío
**D-108, más estricto que la decisión 6:** el CLI rechaza cualquier movimiento de stock, no solo los posteriores al
corte. Hoy el stock suma **todos** los movimientos desde la apertura, también los anteriores al corte, así que dejarlos
contaría dos veces (INV-02). En la convivencia no debería haber ninguno antes de la apertura.

## Flujo
1. `datos-migraciones`: importador, CLI, muestras y tests.
2. Tests contra MySQL en CI, en un job propio, `migration-integration`, con su base limpia: la apertura exige que no haya
   movimientos ni cobrables, y los tests de clientes dejan datos confirmados.
3. `revisor` y `seguridad` (dinero y datos personales).
4. Verificación completa. El navegador no hace falta, porque no cambia ninguna pantalla.
5. Docs: `review.md`, `06` (CLI en lugar de `/migraciones/*`), D-144 y `PLAN_IMPLEMENTACION.md`.

## Qué necesito saber de Loguisoft (para Agus)
1. **Saldos de clientes:** ¿hay un listado con el ID de cliente (`PersonaID`) y el saldo a una fecha? La exportación de
   Personas ya trae `SaldoActual`. Si se puede sacar de nuevo el día del corte, alcanza.
2. **El signo:** ¿un `SaldoActual` positivo es que el cliente debe? Se confirma con un cliente que sepas que debe.
3. **¿Hay saldos en otra moneda,** o con cuotas que se deban separar?
4. **Stock:** ¿el código que la dueña ve en Loguisoft es el mismo `Codigo` de la exportación de productos? Es el que usa la
   planilla.
