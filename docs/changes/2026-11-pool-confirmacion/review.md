# Pool de conexiones y confirmación de ventas · Revisión al cerrar

> 09/11/2026. Rama `tp2/pool-confirmacion`. Plan: [`plan.md`](plan.md) (v4, aprobado por Agus).

## Qué quedó hecho
### 1. Un 503 por pool timeout no deja nada registrado (`verify-shared-shift`)
- **Cómo se prueba:**
  - se ocupan las 5 conexiones del pool con 5 transacciones `SELECT SLEEP(12)`;
  - cada transacción avisa cuando ya tiene su conexión, sin esperas fijas;
  - después se manda una venta por HTTP y otra llamando directo a `confirm`.
- **Resultado:** las dos fallan. La de HTTP responde 503. El test registra dónde cortó cada una:
  - `auth`: el `findSession` del hook;
  - `operation`: al iniciar la transacción de `runOperation`.
  
  Salieron las dos.
- **Qué no cambia:** `Sale`, `SaleLine`, `StockMovement`, `PaymentReceipt`, `AccountMovement`, `AuditEvent`, `OperationRequest` y el esperado del turno.

### 2. Reintentar con la misma clave no duplica
- **Después del 503**, con las conexiones liberadas:
  - el reintento confirma una sola vez;
  - otro reintento devuelve la respuesta guardada;
  - queda una operación por clave, y en total dos ventas y dos cobros.
- **La clave está atada al usuario:** si otro usuario usa la misma clave, no recibe la respuesta guardada. Se registra otra operación, con su propia venta.
- **La clave está atada al contenido:** la misma clave con otro cuerpo da 409 `IDEMPOTENCY_CONFLICT`, sin registrar nada.
- **Reintento tardío** (`verify-cash-commerce`): devuelve la venta original aunque desde entonces se haya apagado la regla del 5 % o el usuario ya no pueda cargar esa fecha. Con una clave nueva, en cambio, da `QUOTE_CHANGED` o `SALE_DATE_NOT_ALLOWED`. Ya era así: la respuesta guardada sale antes que el trabajo de la operación.

### 3. Pantalla (`apps/web`)
- **`pendingOperation.ts`:**
  - **cuándo se guarda:** ante 0, 5xx o 401, el reintento queda en `sessionStorage` (`indecia.pending.<sale|payment|cancel|cash>`) con el usuario que lo generó;
  - **cuándo se borra:** con una respuesta definitiva o con un logout explícito. Con un 401 no se borra.
- **Restricciones (`seguridad` S-01 y S-02):**
  - solo `POST`, con una lista de rutas permitidas por tipo;
  - el cuerpo se guarda solo con claves permitidas por tipo y valores con formato (ids numéricos, decimales, fecha, medio de una lista cerrada, clave y `quoteHash`);
  - si trae motivos, `reference` o cualquier otra clave, se guarda sin cuerpo y queda solo el aviso;
  - la anulación y la transferencia nunca se reenvían.
- **Al volver a la pantalla:**
  - **mismo usuario:** "Reintentar la misma confirmación" o "Descartar". El reintento usa la sesión y el CSRF actuales, y aborta si el usuario no coincide (S-04).
  - **otro usuario:** se borra y se avisa "Quedó una confirmación de otro usuario sin respuesta. Revisá en Ventas si se registró antes de cargarla de nuevo."
- **Dónde aplica:** venta, cobro, anulación y caja (conteo, apertura, cierre, cancelar el cierre, confirmar y transferencia).
- **Tests:** `apps/web/test/pending-operation.test.ts`. La web tiene 67 tests.

### 4. 20 ventas concurrentes con reintento
`verify-shared-shift`, ante un 503, reintenta con la misma clave hasta 3 veces. Exige:
- 20 ventas confirmadas;
- 20 ventas nuevas;
- una operación por clave;
- 20 ventas distintas;
- el esperado exacto del turno.

Además registra cuántos reintentos hubo.

## Paso 5 · Medición (antes de tocar `database.ts`)
- **Método:**
  - instrumentación temporal de `runOperation`, `lockAccounts` y `lockShift`, que se revirtió y no se commitea;
  - 5 rondas de 20 ventas concurrentes (dueña y vendedora, misma caja), con `indecia-test-db` en Docker local;
  - `SHOW GLOBAL STATUS LIKE 'Innodb_row_lock%'`, solo lectura.
- **Resultado:** se midieron 98 ventas. Hubo 2 de 100 con 503 por pool timeout, que no se midieron.

| Por venta (ms) | Promedio | p50 | p95 | Máximo | % del total |
|---|---:|---:|---:|---:|---:|
| Espera de conexión (pool) | 3.578 | 3.466 | 8.594 | 9.733 | 57 % |
| Espera del bloqueo de `User` | 1.521 | 1.353 | 2.788 | 3.459 | 24 % |
| Espera del bloqueo de cuentas | 491 | 487 | 698 | 962 | 8 % |
| Espera del bloqueo del turno | 21 | 19 | 35 | 48 | 0,3 % |
| Trabajo propio en la transacción | 624 | 594 | 857 | 1.108 | — |
| Transacción (desde la conexión hasta el commit) | 2.657 | 2.681 | 4.291 | 4.680 | — |
| **Total por venta** | **6.235** | **6.267** | **11.756** | **12.775** | 100 % |

- **Tiempos por ronda:**
  - cada ronda de 20 ventas tardó en promedio 11,9 s (máximo 12,9 s);
  - InnoDB registró unas 36 esperas de bloqueo por ronda, con unos 39 s de bloqueo acumulado entre todas las transacciones.
- **Lectura:**
  - Las 20 ventas se serializan sobre la fila de la caja (cuentas). Cada una hace unos 0,6 s de trabajo propio, así que la ronda dura unos 12 s, se haga lo que se haga con el pool.
  - Mientras tanto, 5 transacciones retienen su conexión esperando bloqueos (`User` y cuentas) y el resto espera conexión. Con 10 s de espera máxima, las últimas se caen.
  - Se confirma la hipótesis de Agus.
  - El bloqueo de `User` pesa (24 %): cada persona serializa sus propias ventas detrás de la caja.
- **Decisión de Agus (10/11/2026), D-53:** no se cambia `database.ts`. Subir el pool no acelera, porque la caja serializa. Subir la espera cambia un 503 que se puede reintentar por una pantalla trabada. Con 2 personas, la espera es de alrededor de 1 s. El bloqueo de `User` queda como opción futura.
- **Opciones que se evaluaron:**
  - **(a) Subir `connectionLimit` (por ejemplo a 10):** pasa la espera del pool a espera de bloqueo en MySQL (`innodb_lock_wait_timeout`, 50 s por defecto). No acelera la ronda, que sigue serializada por la caja.
  - **(b) Subir el tiempo de espera de conexión del adapter (`acquireTimeout`) a 15 o 20 s:** se alinea con el `maxWait: 15000` de la transacción, y con esta carga ya no hay 503. Alguien igual podría esperar 12 s.
  - **(c) No cambiar nada:** en el local hay 2 personas, así que como mucho 2 o 3 confirmaciones simultáneas, con unos 1,2 s de espera. El caso raro ya lo cubre el reintento con la misma clave (pasos 2 a 4).
  - **Para evaluar, sin cambiar (toca permisos):** que el bloqueo de `User` en `runOperation` sea compartido (`FOR SHARE`). Hoy se toma exclusivo, aunque solo se lee para validar el rol y el permiso.
  - **Para investigar aparte:** los 0,6 s de trabajo propio por venta en local, que se mide en Docker sobre Windows. Es cuántas consultas hace la confirmación.

## Revisiones
- **`revisor`:** aprobado, sin bloqueantes.
  - **Aplicadas:**
    - obs. 3: con un pendiente de otro usuario, Ventas se queda en el listado;
    - obs. 4: el script espera a que el pool esté ocupado, en lugar de 500 ms fijos;
    - obs. 5: comentario sobre un solo lugar guardado por tipo.
  - **Preguntas para Agus:**
    - obs. 1: el texto de caja dice "Revisá en Caja y turnos" en lugar de "en Ventas", y el del cobro manda a "Ventas";
    - obs. 6: el aviso es local (`PendingRecoveryNotice`), no el `ui/Alert` de DESIGN.md.
- **`seguridad`:** S-01, bloqueante, ya cerrado.
  - **Aplicadas:** S-01 a S-04 (rutas y claves permitidas, borrado en el logout, el reintento comparado con el usuario actual).
  - **S-05 (informativa):** la respuesta guardada se devuelve tal cual. Hoy no expone nada indebido.
  - **S-06, baja, pregunta para Agus:** todavía se puede plantar a mano en `sessionStorage` un pendiente dentro de la lista permitida, con el `userId` de otra persona (por ejemplo, un cierre con retiro a caja mayor). Si esa persona toca "Reintentar", la operación queda a su nombre. La corrección propuesta es que el aviso muestre qué se va a reintentar (tipo, importe, renglones, retiro, hora) antes del botón. ¿Se hace, o queda como riesgo aceptado?
  - **S-07 (informativa):** un test que fije que la pantalla queda trabada mientras hay un pendiente.

## Verificación
- **Local:** `npm run typecheck`; `npm test` (API 124 y 3 omitidos, web 67); `npm run build`.
- **`indecia-test-db`:** pasan los 5 `verify-*.mjs` y los 3 tests de MySQL.
- **`verify-shared-shift` 20 veces seguidas:**
  - las corridas 1 a 16 pasaron, con 0 reintentos por 503;
  - el único error 503 registrado en cada una es el del pool ocupado a propósito;
  - las corridas 17 a 20 fallaron porque se cayó Docker Desktop ("Docker Desktop is unable to start"; el socket a `127.0.0.1:3317` no abría), no por el código;
  - **repetidas el 10/11, con Docker reiniciado:** 20 de 20 pasaron, con 0 reintentos. El único 503 de cada corrida es el del pool ocupado a propósito.
- **Navegador** (datos ficticios, `indecia_flow_ui_dev`): venta sin respuesta con la API detenida → 401 (sesión revocada) → login.
  - **Mismo usuario:** el reintento sigue ahí, también después de recargar. Se registró una sola vez (una venta y una operación para esa clave).
  - **Otro usuario:** se queda en el listado con el aviso, sin reintento, y el registro se borra.
  - **En `sessionStorage`:** solo ids, importes, la clave y `quoteHash`.

## Decisiones de Agus sobre el PR (10/11/2026) y su revisión
- **Pool (D-53):** no se cambia `database.ts`.
- **S-06:** antes de "Reintentar", el aviso muestra qué se reintenta, tomado del mismo cuerpo que se reenvía (`pendingSummary`): operación, total o importe, productos o comprobantes, y la hora. Por ejemplo: "Cobro · importe $ 1.500,00 · 2 comprobantes · 10/11 11:07".
  - **`seguridad`:** aprobado; S-06 queda razonablemente mitigado.
  - **Informativo:** la hora sale de `at`, que se puede escribir aparte, así que no es una garantía.
  - **Informativo:** una venta con efectivo sin importe muestra "total a calcular por el sistema". Si hiciera falta identificarla mejor, se podrían agregar los medios de pago.
- **Aviso del cobro:** un cobro registrado se ve en Cobros ("Correcciones auditadas de cobros", que lista `GET /payments`), así que el aviso manda a Cobros. El de caja sigue mandando a "Caja y turnos".
- **`ui/Alert`:** componente nuevo según DESIGN.md (fila "Aviso"), en el Playground y en `ui/README.md`. Los avisos de pendiente lo usan.
  - **`revisor`:** aprobado. Se aplicó la obs. 5 (el resumen muestra 2 decimales).
  - **Pendientes, sin cambios en este PR:**
    - DESIGN.md marca `--radius-lg` como token nuevo de 14 px, y hoy el que existe vale 0,5 rem (7,5 px en pantalla). Conviene agregar los tokens nuevos juntos en un cambio propio.
    - El aviso pasa a celular desde 640 px, y el resto de la biblioteca desde 767 px.
    - Hay cuatro funciones `money` locales en la web.
  - **Preguntas para Agus:**
    - el resumen de una venta dice "total", pero es la suma de los pagos cargados, no el total del servidor: ¿se cambia a "pagos cargados"?
    - el aviso de revisar sin cuerpo no muestra el resumen: ¿alcanza con mostrar la operación y la hora?
- **Navegador:** con un cobro pendiente ficticio en `sessionStorage`, Cobros muestra el `Alert` con el resumen antes del botón, y al descartar avisa "Revisá en Cobros…".

## Ajustes posteriores (PR chico, 10/11/2026, decisiones de Agus)
- **Resumen del reintento:** dice "pagos cargados" en lugar de "total", porque es la suma de los pagos cargados y no el total que calcula el servidor. Si algún pago no tiene importe, dice "pagos cargados: los completa el sistema".
- **Pendiente que no se puede reintentar:**
  - **qué se guarda:** solo el importe cargado (`amount`, un decimal de 2 posiciones; nunca texto), y únicamente si se puede leer. Es la suma de pagos de la venta, de aplicaciones del cobro, lo contado o lo transferido;
  - **qué muestra el aviso:** operación, importe y hora (por ejemplo "Cobro · importe $ 300,00 · 09/11 10:05"); si no hay importe, solo operación y hora (por ejemplo, la anulación);
  - **qué se ignora:** el resumen solo usa el cuerpo si pasa la lista de permitidos. Un importe que no es decimal no se muestra, y al leer se descarta el registro.
- **Tokens de DESIGN.md:** PR aparte, después, anotado en `PLAN_IMPLEMENTACION.md` (UI-T).
- **Sin pagos** (venta entera a cuenta corriente): dice "sin pagos cargados" (obs. 2 del `revisor`).
- **Revisiones:**
  - **`revisor`:** aprobado. Se aplicaron las obs. 1 (JSDoc) y 2.
  - **`seguridad`:** aprobado.
    - **Pregunta para Agus:** el importe de una transferencia (solo administración) ahora queda en `sessionStorage` después de un 401, hasta que alguien abre Caja. Es un solo número, sin motivo ni identidad. ¿Se deja o no se guarda para `/cash/transfers`?
- **Verificación:**
  - **Local:** typecheck; `npm test` (API 124 y 3 omitidos, web 70); build.
  - **`indecia-test-db`:** los 5 `verify-*.mjs` y los 3 tests de MySQL.
  - **Navegador:** un cobro pendiente sin cuerpo muestra "Cobro · importe $ 300,00 · hora" sin botón de reintento, y "Entendido" lo borra.
