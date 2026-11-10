# Pool de conexiones y confirmación de ventas (503 por pool timeout)

> 09/11/2026. Rama `tp2/pool-confirmacion`. Plan v4 aprobado por Agus, con sus agregados.

## Por qué
`verify-shared-shift` falla a veces en local: una de 20 ventas concurrentes responde 503 por Prisma P2039 / `45028`, "pool timeout" (las 5 conexiones del pool ocupadas más de 10 s). No es un deadlock ni una espera de bloqueo. Pasa también en `main`; en el CI pasa.

**Hipótesis de Agus:** las ventas se serializan en los `FOR UPDATE` (`User` del actor, cuentas y turno) y retienen su conexión mientras esperan, así que el pool de 5 se agota.

## Pasos
1. **Un 503 por pool timeout no deja nada registrado.** Se prueba con el pool ocupado a propósito:
   - por HTTP, que puede cortar en `findSession`;
   - y llamando directo a `confirm`, que corta al iniciar la transacción de `runOperation`.
   
   El test registra dónde cortó.
2. **Reintentar con la misma `idempotencyKey` no duplica.** La clave está atada al usuario y al contenido:
   - otro usuario con la misma clave no recibe la respuesta guardada;
   - otro cuerpo con la misma clave da 409 `IDEMPOTENCY_CONFLICT`.
   
   La respuesta guardada sale antes de validar la cotización: un reintento tardío de una venta confirmada no da `QUOTE_CHANGED` ni un 400 de fecha.
3. **Pantalla.** Ante un 0 o un 5xx, el reintento pendiente:
   - queda atado al usuario que lo generó y sobrevive al login y a la recarga (`sessionStorage`, solo ids, importes y la clave; nada de nombres, DNI, correos ni motivos);
   - si vuelve el mismo usuario, se puede reintentar con la misma clave;
   - si entra otro usuario, se descarta y se avisa: "Quedó una confirmación de otro usuario sin respuesta. Revisá en Ventas si se registró antes de cargarla de nuevo."
   
   Vale para la venta, el cobro, la anulación y la caja.
4. **`verify-shared-shift`.** Ante un 503, reintenta con la misma clave. Exige las 20 ventas, ninguna duplicada y el esperado exacto del turno.
5. **Recién después, pool y tiempos con evidencia.** Se mide:
   - la espera de conexión;
   - la espera en el bloqueo de `User`;
   - la espera en el bloqueo de cuentas y turno;
   - la duración total de la transacción.
   
   Agus decide con la tabla antes de tocar `database.ts`. Si el bloqueo de `User` pesa, se anota como opción un bloqueo compartido, sin cambiarlo.
