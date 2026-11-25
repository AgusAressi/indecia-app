# `verify-cash-commerce` al flujo actual de Vender (pendientes técnicos, PR 3 de 3) · plan

> Carril normal (chico) · 25/11/2026 · Rama `tp2/verify-cash-commerce-vender` · Orden de Agus (paso 4), aprobado
> completo el 25/11 · Origen: `../2026-11-interfaz-prototipo/c1/review.md` §5

## Problema
`scripts/verify-cash-commerce.mjs` tiene un paso opcional con el navegador. Solo corre con `FINANCIAL_BROWSER_MODULE`,
y el CI no lo activa.
- **Qué hace:** abre la caja, hace una venta desde la pantalla y cierra el turno.
- **Qué falla:** usa los textos de la venta vieja ("Buscar productos", "Calcular importe sin cobro", "Revisar antes de
  confirmar"…). Desde P2 y P4 esos textos ya no existen, así que el paso falla en cuanto se activa.

## Cambio
- **Pasar la venta al flujo actual de Vender:**
  1. Nueva venta;
  2. buscar el producto y agregarlo desde la lista;
  3. "Cobrar $…";
  4. efectivo con "Entregó";
  5. "Calcular y revisar venta";
  6. "Confirmar venta";
  7. el ticket.
- **La apertura y el cierre de la caja** no cambian, salvo el efectivo contado al cerrar, que sale del total de la
  venta.
- **Sin cambios** en la API, la web, los datos ni el CI.

## Cómo se corre (condiciones de Agus, 25/11)
- **`playwright-core`, versión exacta,** instalado en una carpeta temporal fuera del repo (el scratchpad de la sesión),
  con `--ignore-scripts`. No baja navegadores ni toca `package.json`.
- **El Chrome instalado,** con `chromium.launch`. Playwright le crea un perfil temporal: nunca el perfil del usuario.
- **Solo contra `127.0.0.1`** y el MySQL de prueba (`indecia-test-db`, base `indecia_flow_cash_dev` recién creada y
  migrada), con datos ficticios.
- **Al terminar** se borra la carpeta temporal y se anota la versión en `review.md`.

## Verificación
- El script de punta a punta, con el navegador.
- Verificación completa del carril normal:
  - `npm run typecheck`, `npm test` y `npm run build`;
  - todos los `scripts/verify-*.mjs` contra el MySQL de prueba.
- `revisor`. No corresponde `seguridad`: el cambio es solo del script de prueba.
