# Demo pública de la Entrega 2 · review

> 09/12/2026 · Plan: `plan.md` de esta carpeta y `docs/entrega-2/plan.md` (paso 2) · D-152 y D-153.

## Qué quedó
- **Bloqueo de cuentas en `DEMO_MODE`** (`apps/api/src/auth/routes.ts`, `demoLocked`): 403 `DEMO_USERS_LOCKED` a
  crear, editar, reiniciar la contraseña y cerrar sesiones de usuarios, y a cambiar la propia contraseña; además,
  cualquier escritura bajo `/admin/users`. Va al final del hook, así los 401 y 403 anteriores no cambian, y queda
  auditado. Un valor de `DEMO_MODE` que no sea vacío, `true` o `false` no deja arrancar el servidor.
- **`TRUST_PROXY_HOPS`** (`app.ts`, `server.ts`): de 1 a 3, excluyente con `TRUST_PROXY_LOOPBACK`. **Desvío:** se
  implementó con una función `(dirección, salto) => salto < saltos`, porque Fastify 5.12.7 con un número no confía en
  nada (lo comprobó un test).
- **`demo:reset`** (`apps/api/src/demo/`): frenos (`DEMO_MODE`, nombre de base, proyecto de Railway, host en la red
  privada `*.railway.internal` y no local ni de Tailscale, base que no empieza con `indecia`), borrado de las tablas,
  `prisma migrate deploy` con un entorno mínimo, y semilla ficticia por la API en proceso: 5 cuentas, 3 proveedores,
  16 productos (6 a granel), 4 recepciones con 17 lotes (1 vence hoy y 6 en 2 a 7 días), 4 clientes con correos
  `@example.com` y teléfonos `0000 000-01xx`, un turno cerrado con 3 ventas (efectivo, débito y cuenta corriente) y la
  revisión diaria con su tarea. No imprime la URL, el host, los usuarios ni las contraseñas.
- **Conexión en la red privada de Railway** (`database.ts`, `allowsPublicKeyRetrieval`): pedir la clave pública RSA
  solo con `DEMO_MODE=true` y host `*.railway.internal`; el local sigue igual.
- **Aviso en la portada** con `VITE_DEMO_MODE=true` y el mensaje del bloqueo en Usuarios y en Cambiar contraseña.
- **Railway:** `railway.json` (`app`: compila, migra antes de desplegar, `/health`) y `railway.reinicio.json`
  (cron `0 6 * * *`, sin reinicios automáticos).
- **CI:** job `demo-reset-integration` con su MySQL.

## Desvíos y decisiones de la sesión principal
- Lote vencido: la recepción no acepta un vencimiento pasado y corregirlo en la base sería una excepción a "nada
  confirmado se borra" que Agus no decidió. La semilla deja un lote que **vence hoy** en lugar de uno vencido.
- `NPM_CONFIG_INCLUDE=dev` en Railway, para instalar `prisma`, `tsx`, TypeScript y Vite con `NODE_ENV=production`.

## Revisiones
- `revisor`, primera pasada: dos bloqueantes, los dos corregidos.
  - Un test vendía con la fecha de hoy. Ahora `demo-sales.test.ts` recorre los 7 días con las reglas de la migración.
  - Un cálculo de dinero usaba `number`. Ahora usa `Prisma.Decimal`.
  - También se aplicaron las mejoras: lista blanca del host, sin `now` falso, teléfonos que no se pueden marcar y
    variables por servicio.
- `revisor`, segunda pasada: ver la descripción del PR.
- `seguridad`: aprobado sin bloqueantes. Se aplicaron sus mejoras:
  - la verificación del `X-Forwarded-For` falso;
  - la alerta de falla del `reinicio`;
  - las contraseñas solo en `reinicio`;
  - los teléfonos.

  Queda para que decida Agus su M-1, el tope de intentos por usuario (en "Riesgos aceptados de la demo" del plan).

## Comandos
- `npm run typecheck`: 0.
- `npm test`:
  - API: 285, 271 pasan y 14 saltados (los de base);
  - web: 214 de 214;
  - ops: 58 de 58.
- `npm run build`: 0.
- `verify-shared-shift`, `verify-cash-commerce`, `verify-abm`, `verify-procurement` y `verify-auth` contra
  `indecia-test-db`: los cinco pasan.
- `demo-reset-db.test.ts` contra `indecia-test-db` (base `indecia_demo_test_dev`, dos reinicios seguidos): pasa.
- Navegador, con la semilla cargada en `indecia_flow_ui_dev` y la API con `DEMO_MODE=true`:
  - la portada muestra el aviso;
  - el Superadmin de prueba entra y ve la lista de usuarios;
  - "Cerrar sesiones" de la vendedora muestra "En la demo no se pueden modificar usuarios.".

## Queda
- Lo que se verifica en el primer despliegue (ver el plan).
- Visto en el navegador: el Inicio del Superadmin muestra el aviso de que no hay respaldos (D-146), que en la demo no
  aplica. Se deja así salvo que Agus prefiera ocultarlo en `DEMO_MODE`.
- Sumar `indecia_demo_test_dev` a la lista de bases del MySQL de prueba del `CLAUDE.md` (lo decide Agus).

## Despliegue (22/12)
Desplegada en la prueba gratuita de Railway. `reinicio` quedó configurado a mano en *Settings* porque Railway ya no
deja activar *Config as Code* en servicios nuevos; `railway.json` deja de funcionar el 01/01/2027. Detalle y
verificación en `docs/entrega-2/plan.md`, "Despliegue real (22/12)".
