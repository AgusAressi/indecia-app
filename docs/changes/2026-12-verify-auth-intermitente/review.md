# verify-auth intermitente · review

> Cambio chico · 03/12/2026 · Rama `tp2/verify-auth-intermitente`. El diagnóstico y el plan están en `plan.md`.

## Qué cambió
- **`apps/api/src/auth/store.ts`:** `AUTH_TX_OPTIONS = { maxWait: 15000, timeout: 15000 }` en las 8 transacciones de
  `prismaAuthStore`. `createSession` conserva `Serializable`; el resto, el aislamiento por defecto, como antes.
- **`apps/api/test/user-store.test.ts`:** una transacción por método, `maxWait` y `timeout` entre 15 y 30 s, y el
  aislamiento sin cambios.
- **`scripts/verify-auth.mjs`:** 12 rondas libres con sus 4 aserciones de seguridad, más 2 rondas con orden forzado
  (reinicio primero: `200/409`; ascenso primero: `403/200`) que exigen los dos órdenes. El control de 20 logins
  (exactamente 5×401 y 15×429, sin 5xx) no cambió.

## Verificación (Node 24)
- `npm run typecheck`, `npm test` (247 pasan y 12 se omiten + 212 + 58) y `npm run build`: pasan.
- **`verify-auth`, 20 corridas** contra `indecia_auth_test_dev`, reseteada antes de cada una y con 4 hilos de CPU
  ocupados durante la verificación: **20 de 20 OK**. Rondas forzadas: `200/409 403/200` en las 20. En dos corridas las
  rondas libres dieron 12×`403/200`: con el control viejo esas dos habrían fallado. Ningún 503.
- **Los cinco `verify-*`** contra el MySQL de prueba: pasan.

## Revisión
- **`seguridad`:** sin bloqueantes. La atomicidad de la reserva y el aislamiento no cambian; el login sigue fallando
  cerrado. Aplicados sus menores: el comentario sobre qué usa el resto de la app, la cota superior de 30 s en el test y
  el temporizador de las esperas del script, que ahora se limpia.
- **`revisor`:** sin bloqueantes. No se aflojó ninguna aserción de seguridad, el envoltorio vive solo en el script y, si
  cambia la implementación, la ronda forzada falla por tiempo en vez de pasar. Aplicados: el comentario preciso de qué
  módulos usan 15 s y un aviso junto a la lista del test para sumar cada transacción nueva.

## Riesgos y lo que queda
- **Más latencia en una ráfaga en vez de 503:** con 15 s, una tormenta de logins espera en la cola. Las reservas duran
  milisegundos (argon2 va fuera), así que la cola se vacía rápido, pero mientras tanto el login puede ocupar las 5
  conexiones y ventas y caja esperan detrás. Bajo riesgo: la API solo se alcanza por la red local o Tailscale (D-019).
- **Próximo PR propuesto (con `seguridad`):** un semáforo en el proceso que limite las reservas de login simultáneas
  (por ejemplo, 2 de las 5 conexiones), así el login sin autenticar nunca ocupa todo el pool. `seguridad` lo prefiere a
  hacer la reserva con sentencias sueltas, que perdería el todo o nada entre las tres claves.
- **Opcional, no hecho:** confirmar en la ronda forzada que el `FOR UPDATE` del segundo ya está esperando en MySQL
  (sondeo de `data_lock_waits`). Sin eso, la ronda puede quedar secuencial en alguna corrida; el resultado sigue siendo
  correcto.
- **Pregunta del `revisor`, fuera de este PR:** ventas, compras y tareas usan el `maxWait` por defecto de Prisma (2 s).
  Con muchos pedidos a la vez podrían dar P2028; `verify-shared-shift` y `verify-cash-commerce` (20 cobros en paralelo)
  hoy pasan.
