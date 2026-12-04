# Muestras de la apertura (F3.7, PR A)

Datos **ficticios**: los códigos (`9000xx`) y los IDs de Loguisoft (`9900xx`) son inventados. Son los mismos que usa
`apps/api/test/opening-db.test.ts`.

## Dónde van los archivos reales
- El conteo, los saldos y el acta tienen nombres y saldos de clientes: se tratan como una exportación de Loguisoft
  (CA-SEG-08).
- Van en una carpeta solo de Agus, **fuera del repositorio y fuera de OneDrive o Drive**, por ejemplo `C:\apertura\`.
  El CLI rechaza archivos dentro del repositorio.
- Se borran a los 90 días de conciliar la apertura.

## Conteo (`conteo-ejemplo.csv`)
- Separador `;`, con encabezado. La planilla de `opening:template` trae arriba el aviso "# Usá coma para los decimales: 1,5";
  las líneas que empiezan con `#` antes del encabezado se ignoran (D-145). Vale igual para `saldos.csv`.
- Se aceptan UTF-8 (con o sin BOM) y el CSV de Excel en Windows.
- Columnas que se usan: `codigo` y `cantidad`. Las demás (`nombre`, `unidad`) son de la planilla y se ignoran.
- `cantidad`, nunca negativa:
  - por unidad: un entero escrito sin coma ni punto. `1.000`, `1,0` y similares se rechazan con `UNIT_QUANTITY_FORMAT`;
  - granel (kg): hasta 3 decimales, con coma o punto. Un punto seguido de exactamente 3 dígitos (`1.500`) es ambiguo y
    se rechaza con `BULK_QUANTITY_AMBIGUOUS`: hay que escribir `1,5` o `1500`.
- Un producto **inactivo** no está en la planilla. Si se cuenta igual, se rechaza (`STOCK_PRODUCT_INACTIVE`) y aparece en
  los rechazos del acta: se saca del conteo o se reactiva antes (D-145).
- Cantidad **vacía** = no se contó: el producto arranca en 0 y, si tenía stock en Loguisoft, aparece en el acta para que
  La dueña lo cuente o confirme 0 (D-103). Un `0` escrito sí es una apertura en 0. El acta dice cuántas filas vinieron
  sin cantidad.

## Saldos de proveedores (`saldos-proveedores-ejemplo.csv`, PR B, D-151)
- Sale del listado de saldos de proveedores de Loguisoft: `PersonaID`, `NombreCompleto` y `SaldoProveedor`. Los
  nombres son inventados (no hay nombres de personas). El separador y el formato del archivo real se confirman con un
  archivo real al implementar; la muestra usa `;` y coma decimal, como `saldos-ejemplo.csv`.
- `SaldoProveedor` positivo = le debemos. Un proveedor sin deuda **no aparece** en el listado. (En el detalle de
  cuenta corriente de Loguisoft el signo es al revés; el importador lee el listado.)
- Un saldo menor a $10 (la fila `990103`) se abre igual y va en una sección aparte del acta.

## Saldos de clientes (`saldos-ejemplo.csv`)
- Columnas: `loguisoft_id` (el `PersonaID`) y `saldo`.
- `saldo` positivo = el cliente debe. Coma o punto decimal, sin separador de miles, hasta 2 decimales.
- `0` no se carga, pero su ID tiene que existir y no repetirse.
- Un saldo **negativo** frena la apertura: se resuelve en Loguisoft antes (decisión 4).
- También frenan: un cliente inactivo o borrado y el "Consumidor final" genérico.
- Un cliente sin cuenta corriente habilitada no frena: el saldo se carga y aparece en una sección aparte del acta, con
  una columna para que la dueña marque si se le habilita la cuenta corriente (D-145).

## Flujo
1. Plantilla del conteo, que la dueña completa en la columna `cantidad`:
   `npm run opening:template -- C:\apertura\conteo.csv`
2. Vista previa. No escribe en la base. Valida todo, escribe el acta (no pisa una que ya exista) y muestra su SHA-256
   y un resumen sin nombres. Si hay rechazos, se corrige y se repite con otro nombre de acta:
   `npm run opening:preview -- --stock C:\apertura\conteo.csv --customers C:\apertura\saldos.csv --cutoff 2027-01-03T21:00 --actor <usuario> --acta C:\apertura\acta.md`
3. La dueña revisa el acta (conteo, no contados, diferencias y cada saldo). Se anota a mano el SHA-256 en el renglón de
   las firmas y firman la dueña y Superadmin.
4. **Con la app detenida, se toma el respaldo de la base** (decisión 7). Sin respaldo no se aplica.
5. Aplicación, con los mismos argumentos más el SHA:
   `npm run opening:apply -- <los mismos argumentos> --acta-sha <sha>`
   - Vuelve a calcular el acta y aplica solo si el SHA coincide.
   - En la base real se agrega `--real`. Ahí exige la base `indecia` en la misma PC y pide por la terminal:
     - la frase `APLICAR APERTURA EN indecia <primeros 8 caracteres del SHA>`;
     - la contraseña del `--actor`, sin eco. Se verifica igual que en el ingreso y no se guarda.
   - Repetirlo responde "ya aplicada".
6. La app se vuelve a levantar después de ver la conciliación en verde.
7. **Antes de la primera corrida del script diario:** Agus carga en la ficha de cada cliente la marca "¿Habilitar?" que
   hizo la dueña en el acta (sección de clientes con saldo y sin cuenta corriente). Si no, el script rechaza sus ventas a
   cuenta (D-146).
