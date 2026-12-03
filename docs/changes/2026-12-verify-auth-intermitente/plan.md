# verify-auth intermitente · plan

> Cambio chico · 02/12/2026 · Rama `tp2/verify-auth-intermitente` · Plan aprobado por Agus, tal cual, el 02/12/2026
> ("rondas con orden forzado y 15 s de espera en todas las transacciones de auth, con revisor y seguridad").

## Qué pasaba
`scripts/verify-auth.mjs` falló de forma intermitente tres veces seguidas. Corrido 20 veces con la máquina cargada, falló
en 9:

| Control | Fallas | Causa | ¿Test o carrera real? |
|---|---|---|---|
| Reinicio (Administración) y ascenso (Superadmin) en paralelo: "se vieron los dos órdenes" | 5 | En 12 rondas, el orden depende de cuánto tarda argon2 en cada pedido; con la máquina cargada a veces sale siempre el mismo orden | **Del test.** Las aserciones de seguridad de cada ronda nunca fallaron |
| 20 logins en paralelo: exactamente 5×401 y 15×429 | 4 | Algunos 503 (P2028): Prisma espera 2 s por defecto para conseguir conexión; con el pool de 5 y las reservas haciendo `FOR UPDATE` sobre las mismas filas de `LoginThrottle`, la cola pasaba de 2 s | **Carrera real**, de disponibilidad, no de seguridad: el login falla cerrado (nunca deja pasar un intento de más) |

Reproducción aislada de la carrera de logins: 112 errores P2028 en 120 rondas con el default; 0 en 60 rondas con 15 s.
Con 3, 6 o 10 intentos a la vez (lo realista en el local), 0 errores también con el default.

**argon2 ya corre fuera de la transacción** (`apps/api/src/auth/routes.ts`): la reserva es una transacción corta y la
devolución del intento es un `UPDATE` suelto. Lo que ocupa las conexiones es la espera de los `FOR UPDATE`.

## Cambio
1. **`AUTH_TX_OPTIONS = { maxWait: 15000, timeout: 15000 }`** en las 8 transacciones de `prismaAuthStore`
   (`createSession` conserva `Serializable`). El resto de la app ya usa `maxWait` de 15 s.
2. **Test unitario:** cada método abre una sola transacción, con `maxWait` y `timeout` entre 15 y 30 s, y el nivel de
   aislamiento no cambia.
3. **`verify-auth.mjs`:** las 12 rondas libres conservan sus aserciones de seguridad; la exigencia de ver los dos
   órdenes pasa a **dos rondas con orden forzado** (una con el reinicio primero y otra con el ascenso primero). El orden se
   fuerza con un envoltorio de `db.$transaction` y `AsyncLocalStorage` que vive solo en el script: el primero se frena
   dentro de su transacción con el destino ya bloqueado, sale el segundo y, cuando llega al bloqueo del destino, se
   suelta al primero. Si una señal no llega en 10 s, la ronda falla: nunca da un falso OK.
4. Revisión de `revisor` y `seguridad` (toca auth).
