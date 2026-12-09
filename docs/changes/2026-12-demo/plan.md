# Demo pública de la Entrega 2 · plan

> Carril normal, con `seguridad` (permisos y cuentas de usuario) · 09/12/2026 · Plan aprobado por Agus en
> `docs/entrega-2/plan.md` (paso 2), con las decisiones D-152 y D-153 de `changes/2026-11-tp2-fase-0/dudas.md`.

## Qué entra en este PR
1. **Bloqueo de cuentas en `DEMO_MODE` (D-153).** Con `DEMO_MODE=true`, la API responde 403 `DEMO_USERS_LOCKED`
   ("En la demo no se pueden modificar usuarios.") a toda escritura sobre cuentas de usuario: crear, editar
   (activo, rol, usuario), reiniciar la contraseña, cerrar sesiones y cambiar la propia contraseña. Además, cualquier
   escritura bajo `/admin/users` queda bloqueada, así una ruta nueva no se escapa. Los GET siguen andando. La
   pantalla muestra el mensaje.
2. **`TRUST_PROXY_HOPS`.** Cantidad de proxies en los que confía Fastify, para que el límite de intentos de ingreso
   cuente por la IP real detrás del proxy de Railway. Entero de 1 a 3; no se combina con `TRUST_PROXY_LOOPBACK`.
3. **`demo:reset`.** Borra las tablas de la base de la demo, corre `prisma migrate deploy` y carga una semilla
   ficticia por la lógica de dominio (cuentas, proveedores, productos, lotes que vencen pronto, clientes con correos
   `@example.com`, un turno cerrado con ventas). Crea los tres usuarios de prueba desde variables de Railway, sin
   cambio obligatorio de contraseña. Frena antes de borrar si falta cualquiera de sus controles (ver el plan).
4. **Aviso en la portada** con `VITE_DEMO_MODE=true`: es una demo con datos ficticios que se reinicia todas las
   noches a las 3 (hora de Argentina).
5. **Configuración de Railway en el repo** (`railway.json` para `app` y otro archivo para `reinicio`, con el cron
   `0 6 * * *`).

## Qué no entra
- La función con IA (paso 3) y `ANTHROPIC_API_KEY`.
- Crear cuentas o pagar: lo hace Agus con la lista del plan.

## Pruebas
- API: las cinco rutas dan 403 `DEMO_USERS_LOCKED` con `demo` y siguen igual sin `demo`; los GET, el ingreso y la
  salida andan; sin sesión sigue el 401; `request.ip` con `TRUST_PROXY_HOPS=1`.
- Reinicio: frenos uno por uno; dos reinicios seguidos contra `indecia-test-db` dan los mismos conteos; los tres
  usuarios entran; hay lotes que vencen en 7 días o menos; una contraseña cambiada en la base vuelve a la de la
  variable.
- Web: el aviso aparece solo con `VITE_DEMO_MODE=true`; el mensaje `DEMO_USERS_LOCKED` se muestra.
- Verificación completa antes del commit y navegador con la demo armada contra el MySQL de prueba.
