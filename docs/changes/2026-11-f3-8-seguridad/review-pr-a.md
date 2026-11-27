# F3.8 · PR A: sesión, bloqueo, auditoría de accesos y cierre con la caja · review

> Carril normal · 26/11/2026 · Rama `tp2/f3-8-seguridad` · Plan: `plan.md` (aprobado por Agus el 26/11) · Lo
> hicieron `datos-migraciones` (migración), `backend` (API, tests y `verify`) y la sesión principal (web y paso del
> navegador)

## Qué cambió
**Datos** (migración aditiva `202611260001_f3_8_access_events`)
- `Session.lastSeenAt`: obligatorio, con la fecha actual por defecto.
- **Tabla `AccessEvent`** (auditoría de accesos, 1 año):
  - columnas: tipo (con CHECK), `userId` opcional, IP en claro, método, plantilla de la ruta, status, `code` y `detail`;
  - **sin FK a `User`**: la FK hacía que el cierre de caja bloqueara la fila de cada vendedora y armaba un deadlock
    con una venta (S-2);
  - **sin columnas** para el login escrito, la contraseña, el cuerpo, la query, la cookie, el CSRF ni el navegador.

**API**
- **Sesión** (D-24, CP-SEG-05):
  - Vence a los **30 min sin uso** o a las **12 h** del ingreso, lo que pase primero. Siempre se recalcula en el
    servidor.
  - El 401 lleva `SESSION_IDLE`, `SESSION_EXPIRED` o `SESSION_REVOKED`.
  - `lastSeenAt` se escribe como máximo una vez por minuto y nunca pisa una revocación. Puede vencer hasta 1 min antes
    de los 30 (aceptable).
  - El reloj es inyectable solo en los tests.
- **Bloqueo del login** (decisión 6, CP-SEG-06):
  - el intento se reserva **antes** de verificar y se descuenta si la contraseña es correcta. El contador se lee con
    `FOR UPDATE` (S-1);
  - 5 fallidos por usuario + equipo, 20 por usuario y 30 por IP, en 15 min;
  - con la cuenta bloqueada, hasta la contraseña correcta da 429;
  - un usuario que existe y uno que no responden igual: código, cuerpo, `Retry-After` y tiempo;
  - `LOGIN_LOCKED` se registra una vez por ventana;
  - el cambio de contraseña no cambia.
- **`AccessEvent`:**
  - los ingresos correctos y fallidos, el bloqueo, la sesión vencida y la revocada (por salir, por reemplazo, por cierre
    de caja, por desactivación o por cambio de contraseña);
  - `auth.login` deja de ir a `AuditEvent`.
- **403 auditados** (CP-SEG-02):
  - todos, también los del dominio (`DomainError` dentro de `runOperation`);
  - con la plantilla de la ruta, fuera de toda transacción y sin cambiar la respuesta;
  - con un tope de 30 por minuto por usuario o IP.
- **Cierre de caja** (decisión 1, D-26):
  - al confirmar, se revocan todas las sesiones de Vendedor y las de quien abrió, empezó y confirma;
  - va dentro de la operación idempotente. Se revoca al principio del `work()`, con el mismo orden de bloqueos que una
    venta, y se repasa al final;
  - un cierre que falla no revoca, y un reintento con la misma clave no vuelve a revocar;
  - si se revoca la sesión de quien confirma, la respuesta borra la cookie y trae `sessionClosed: true`.
- **Tarea diaria nueva `RETENTION_PURGE`,** aparte de la revisión de vencimientos:
  - borra en tandas los `AccessEvent` y las `Session` vencidas de más de 1 año;
  - deja las cantidades en `ScheduledRun.detail`.
- **El log de Fastify** registra solo el método y la plantilla de la ruta, sin la URL real ni la query (M-5 de
  `seguridad`).

**Web**
- **El ingreso dice por qué se cerró la sesión:**
  - "Tu sesión se cerró por inactividad (30 minutos sin uso)";
  - "Tu sesión venció: dura hasta 12 horas";
  - "Cerraste la caja: tu sesión se cerró";
  - "Tu sesión se cerró (por ejemplo, porque se cerró la caja)".

  También al recargar la página y al recuperar un cierre de caja pendiente.

**Scripts**
- `verify-auth` y `verify-shared-shift` suman los casos de CP-SEG-02, 05 y 06, con las dos carreras: 20 intentos en
  paralelo desde una IP y 10 desde 10 IPs. También el cierre con ventas en paralelo.
- `verify-cash-commerce`, `verify-abm` y `verify-procurement` vuelven a ingresar después de cerrar la caja, porque el
  cierre ahora revoca la sesión. Antes comprueban el 401.
- El paso del navegador de `verify-cash-commerce` termina en el ingreso con "Cerraste la caja".

## Verificación (Node 24)
- `npm run typecheck`: pasa.
- `npm test`: API 197 pasan y 8 omitidos; web 170 de 170.
- `npm run build`: pasa.
- **Contra el MySQL de prueba,** cada base reseteada: `verify-auth`, `verify-cash-commerce`, `verify-shared-shift`,
  `verify-abm` y `verify-procurement`. Pasan.
- **Navegador:** `verify-cash-commerce` con el paso del navegador y `verify-abm-browser` pasan.
  - Se usó `playwright-core` **1.65.1** (versión exacta, en una carpeta temporal fuera del repo, que se borró).
  - El Chrome instalado, con perfil temporal, solo contra `127.0.0.1`.

## Revisión
- **`revisor`: sin bloqueantes.**
  - Sus mejoras aplicadas: el cierre pendiente mira `sessionClosed`; `verify-auth` solo toca sus filas y acepta una
    lista cerrada de bases; el motivo aparece al recargar.
- **`seguridad`:** revisó primero el plan (5 bloqueantes, corregidos antes del ok de Agus) y después el código, con 2
  bloqueantes de concurrencia, corregidos:
  - **S-1:** el tope de 20 por usuario se podía pasar con intentos desde varias IP. Se arregló leyendo el contador con
    `FOR UPDATE`.
  - **S-2:** había un deadlock entre el cierre de caja y una venta. Se sacó la FK de `AccessEvent` y se revoca al
    principio del cierre.
  - Mejoras aplicadas: la limpieza de `LoginThrottle` dentro del bucle de reintentos, `SESSION_REVOKED` y el log sin la
    query.
  - **Confirmación final: sin bloqueantes.** S-1 y S-2 quedan resueltos.
    - Un cierre que falla no revoca, porque la revocación va dentro de la transacción y se revierte.
    - No hay deadlocks nuevos con ventas, cobros, transferencias, ajustes ni apertura: todos bloquean primero su `User` y
      después la cuenta, igual que el cierre.

## Decisiones de Agus al mergear (27/11/2026)
- **Se mergea sin la prueba de Serve,** con `TRUST_PROXY_LOOPBACK` y `SEND_HSTS` apagados. Son variables del `.env` de la
  instalación y se deciden antes de instalar.
- **Limitación mientras `TRUST_PROXY_LOOPBACK` esté apagado (sin la IP real):**
  - todas las conexiones llegan como `127.0.0.1`;
  - el bloqueo "por equipo" no distingue equipos;
  - el límite por IP es para todos juntos: 30 ingresos fallidos de cualquiera bloquean los ingresos de todos por 15 min.
- **Decisión 1, "por persona": de acuerdo.** Cuando alguien confirma el cierre, también se cierran sus sesiones en otros
  equipos.
- **A los 30 min sin uso, la web vuelve sola al login y deja de mostrar los datos.** Usa un temporizador local que no
  llama al servidor y conserva los reintentos pendientes. Va en el PR B (carril normal), con su test.

## Lista de salida (antes de instalar o del primer dato real)
- [ ] **Prueba de Serve 10.1 antes de instalar.** Con el resultado se deciden `TRUST_PROXY_LOOPBACK` y `SEND_HSTS` en el
  `.env`.
- [ ] Control mensual del certificado de Serve (S-ARQ-02).
- [ ] Access controls de Tailscale solo al 443 (`08` §8). Además, acota el bloqueo a propósito de una cuenta: con 20
  fallidos por usuario desde cualquier equipo, alguien de la red de Tailscale puede bloquear 15 min a la dueña o a Agus.
- [ ] Cuenta propia del servicio (guía 9.5), disco cifrado y la lista de `08` §8 firmada (CA-SEG-04).
- [ ] El PR B mergeado antes de la primera importación real (D-80).

## Anotado
- **Para el PR B** (`seguridad`; son raros y terminan en un error 1213 sin datos a medias):
  - **Ventana en la segunda revocación del cierre:** una vendedora sin sesión que ingresa y vende justo durante el
    cierre. Arreglo: no revocar al final las sesiones creadas después de la primera pasada, o reintentar el cierre ante
    1213.
  - **Ciclo con `updateUser` y `changePassword`:** ya existía. Arreglo: en `revokeSessionsOnCashClose`, bloquear
    primero los `User` afectados (`FOR SHARE`, ordenados por id).
- **La migración pone `lastSeenAt` con la hora de la sesión de MySQL.** Si el MySQL del local no está en UTC, las
  sesiones abiertas al migrar vencerían enseguida: solo hay que volver a ingresar.
- **Los stubs de `AuthStore`** en `commerce.test.ts` y `procurement-routes.test.ts` no cumplen la interfaz completa. El
  typecheck no incluye los tests, y ya pasaba antes.
- **D-26** sigue "Pendiente" en `dudas.md`: se actualiza en el PR B.
