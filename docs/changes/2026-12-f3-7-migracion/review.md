# F3.7 · PR A: apertura de la convivencia (stock y saldos de clientes) · review

> Carril normal · 01/12/2026 · Rama `tp2/f3-7-apertura` · Plan: `plan.md`, aprobado por Agus el 01/12 con seis ajustes
> (D-144) · Contrato: `06` §4.2 (v1.10) · Lo hicieron:
> - `datos-migraciones`: importador, CLI, muestras y tests;
> - la sesión principal: plan, `06`, D-144, ajustes de las revisiones, verificación y docs.

## Qué cambió
**Sin migración de base:** usa `StockOpening`, `CustomerOpening` y `Collectible`, que ya existían.

**Código**
- `apps/api/src/imports/opening.ts`: parseo de los CSV, plan de la apertura, acta, aplicación y plantilla del conteo.
- `apps/api/src/imports/opening-command.ts`: la lógica del CLI, separada para poder probarla.
- `apps/api/src/imports/opening-cli.ts`: solo la terminal (frase y contraseña sin eco).
- `package.json`: `opening:template`, `opening:preview` y `opening:apply`.

**Cómo funciona**
- **Plantilla:** todos los productos activos que llevan stock, con la cantidad vacía para la dueña. No pisa un archivo.
- **Vista previa:** no escribe en la base. Escribe el acta (no pisa una que exista) y muestra su SHA-256 y un resumen
  sin nombres.
- **Aplicación:**
  - una sola transacción `ReadCommitted`, con un solo corte para todo (D-107);
  - recalcula el acta y aplica solo si el SHA coincide con el firmado, y si el archivo del acta es el mismo;
  - con cualquier rechazo no escribe nada;
  - crea `openStock` por producto contado y `CustomerOpening` + `Collectible` por saldo positivo: deuda real, no ventas;
  - concilia por producto y por cliente dentro de la transacción; si no cierra, deshace todo;
  - audita `migration.opening.applied` (una vez, con el SHA), `stock.opening` y `customer.opening`, sin nombres;
  - repetirla responde "ya aplicada"; dos a la vez se serializan.
- **`--real`:**
  - base `indecia` en la misma PC (127.0.0.1 o localhost);
  - la frase `APLICAR APERTURA EN indecia <sha8>`;
  - la contraseña del Superadmin que la corre, sin eco y sin guardarla;
  - corre con el usuario de la app (D-144).
- **Sin `--real`:** solo una base local `*_dev` (en minúsculas), nunca `indecia_dev`.

**Rechazos que frenan la apertura** (todos aparecen en el acta)
- **Conteo:**
  - código inexistente o repetido;
  - cantidad inválida;
  - unidad sin separador (`UNIT_QUANTITY_FORMAT`);
  - granel ambiguo, como `1.500` (`BULK_QUANTITY_AMBIGUOUS`);
  - unidad `PENDING`;
  - producto que no lleva stock.
- **Saldos:**
  - ID inexistente o repetido, aunque venga en 0;
  - persona que no es cliente;
  - cliente anonimizado;
  - persona inactiva o borrada (`CUSTOMER_INACTIVE`);
  - "Consumidor final" (`GENERIC_CUSTOMER`);
  - importe inválido;
  - **saldo negativo** (decisión 4).
- **Base:**
  - ya hay una apertura;
  - hay cualquier movimiento de stock o cobrable (D-108);
  - el actor no es un Superadmin activo;
  - el corte es futuro.

**Acta** (fuera del repo, determinista)
- La base, el corte, el actor y el SHA de cada archivo fuente.
- **Stock:**
  - el conteo con el id interno del SKU;
  - los no contados con stock en Loguisoft (D-103) y los inactivos, aparte;
  - las diferencias contra Loguisoft, sin redondear;
  - las filas sin cantidad.
- **Saldos:** cada saldo con el ID de Loguisoft, el id interno y el nombre, más los avisos (sin cuenta corriente).
- **Rechazos,** con los negativos aparte.
- **Firmas:** la de la dueña, la de Superadmin y un renglón para el SHA escrito a mano.

**Muestras ficticias:** `muestras/` (conteo, saldos y README con el procedimiento).

**CI:** un job nuevo, `migration-integration`, con su propia base limpia, porque la apertura exige que no haya movimientos
ni cobrables.

**Docs**
- `06` v1.10 (§4.2): CLI con acta en lugar de `POST /migraciones/*`.
- D-144.
- `PLAN_IMPLEMENTACION.md`.

## Verificación (Node 24)
- `npm run typecheck`: pasa.
- `npm test`: en la API, 245 tests, de los que pasan 233 y 12 se omiten (son los de MySQL); en la web, 205 de 205.
- `npm run build`: pasa.
- **MySQL de prueba**, cada script con su base reseteada:
  - los cinco `verify-*`: pasan. `verify-auth` falló una vez en un control de carrera que espera ver los dos órdenes (en 12 intentos salió siempre el mismo); volvió a pasar dos veces seguidas. No toca nada de este PR;
  - `opening-db.test.ts`: pasa.
    - Cubre CA-MIG-01 a 06: apertura completa y conciliación, rechazos sin cambios, falla a mitad de camino sin
      cambios, SHA que no coincide, repetición y dos a la vez, movimientos previos, saldo negativo.
    - También la contraseña del actor.
  - CA-MIG-07 (los guards) está en los unitarios.
- **Navegador:** no hace falta, porque no cambia ninguna pantalla.

## Revisión
- **`seguridad`:** sin bloqueantes. Corregido:
  - **M1:** el actor era solo un login escrito; ahora `--real` pide su contraseña;
  - **M2:** el acta suma los ids internos, para que un cambio de correspondencia no cargue un saldo a otro cliente con
    el mismo SHA;
  - **B1:** el guard en minúsculas (MySQL de Windows no distingue `Indecia_dev` de `indecia_dev`);
  - **B2:** el acta no pisa archivos ni sigue enlaces;
  - **B3:** renglón para el SHA en las firmas;
  - **B4:** la frase incluye el SHA.
- **`0.250` a granel** (desvío de la sesión principal sobre el ajuste Q2): vale, porque nadie escribe miles con un 0
  adelante.
- **`revisor`:** sin bloqueantes en el código. Corregido:
  - los repetidos y desconocidos se controlan también con saldo 0;
  - el acta no puede ser un archivo fuente;
  - el mismo filtro en la plantilla y en los no contados;
  - las filas sin cantidad se cuentan;
  - tests de falla a mitad de camino y del CLI;
  - comentarios y redondeos;
  - rutas absolutas en el README.
- **Segunda pasada:** `seguridad` y `revisor` confirmaron todo cerrado, sin bloqueantes. Sus detalles nuevos están aplicados: una sola verificación argon2 exista o no el usuario, Ctrl+C en la frase termina con `CANCELLED`, la contraseña temporal no sirve para aplicar, el mismo ID repetido se rechaza aunque no sea cliente, y el comentario del orden de bloqueos.

## Riesgo residual aceptado
- **B5:** el borrado del acta y de los CSV a los 90 días depende de una persona: queda en la lista de salida.
- **B6:** la aplicación no bloquea la app. Si entra una venta, la conciliación falla y se deshace todo. El procedimiento
  dice correrla con la app detenida.
- **Quien tenga el `.env` del servidor** puede escribir en la base sin el CLI. La contraseña del actor protege la autoría
  de la corrida, no la base.

## Preguntas para Agus
1. **Saldos que se rechazan:** se eligió lo más conservador, y cada uno se corrige en el archivo o en Loguisoft antes de
   aplicar.
   - Se rechazan el saldo de una persona inactiva o borrada y el del "Consumidor final".
   - Un cliente sin cuenta corriente habilitada no se rechaza: se carga igual y el acta lo avisa.
   - ¿Está bien?
2. **Granel:** `1.500` se rechaza por ambiguo, y hay que escribir `1,5` o `1500`. `0.250` sí vale. ¿Está bien?
3. **Producto inactivo contado:** hoy se acepta, aunque no esté en la plantilla. ¿Se rechaza?
4. **Datos de Loguisoft** para las plantillas (están en `plan.md`, "Qué necesito saber de Loguisoft"):
   - el listado de saldos con `PersonaID`;
   - qué signo tiene la deuda;
   - si hay otras monedas o cuotas;
   - si el código del conteo es el `Codigo` de productos.

## Lista de salida (antes del `--apply` real)
- [ ] Respaldo cifrado con restauración de prueba (D-144, ajuste 2): va inmediatamente después de este PR.
- [ ] Los 27 saldos negativos resueltos en Loguisoft.
- [ ] Respuestas a las preguntas 1 a 4.
- [ ] Ensayo completo con una copia y datos ficticios en la PC servidor.
- [ ] Borrar el acta y los CSV a los 90 días de conciliar (CA-SEG-08).

## Anotado
- **CA-MIG-01 a 07:** pendientes de llevar a `03`, para Mati.
- **`06` §4.2:** ya dice CLI. `05` F-3 sigue hablando de "aprobación" sin decir cómo: para Mati.
