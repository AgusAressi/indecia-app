# `verify-cash-commerce` al flujo actual de Vender (pendientes técnicos, PR 3 de 3) · review

> Carril normal (chico) · 25/11/2026 · Rama `tp2/verify-cash-commerce-vender` · Plan: `plan.md`

## Qué cambió
**Solo `scripts/verify-cash-commerce.mjs`, en el paso opcional con el navegador** (`FINANCIAL_BROWSER_MODULE`).
- **La venta usa el flujo actual de Vender:**
  1. Nueva venta;
  2. buscar "FLOW_UNIT" y agregar "Flow Unit Product" desde la lista;
  3. "Cobrar $…" abre el panel "Cobro de la venta";
  4. efectivo con "Entregó" 2.000;
  5. "Calcular y revisar venta";
  6. "Confirmar venta";
  7. el ticket ("¡Gracias por tu compra!").
- **El total esperado es $2.000, fijo.** Las pruebas de D-51 y D-44 de la parte por API terminan apagando todas las
  reglas de descuento, así que la venta del navegador no tiene descuento, sea el día que sea.
  - El script ahora lo controla antes de abrir el navegador: si quedara una regla activa, falla con un mensaje claro.
  - El paso viejo esperaba siempre $1.900, el precio con la regla de efectivo de 5 %.
- **El efectivo contado al cerrar** es 100 de apertura más ese total.
- **La cuenta de ventas** pasa de un número fijo (6, que ya no correspondía) a "una venta más que antes del paso del
  navegador". El script también controla el total de la venta y el del cobro.

**Sin cambios:** la API, la web, los datos, el CI y la parte del script sin navegador.

## Desvío respecto del plan
- **El producto se agrega desde la lista y no con Enter.** Con Enter, Vender busca por código de barras, y el producto
  de prueba no tiene: aparece "No encontramos un producto con ese código de barras".
  - La ayuda de la pantalla dice "Un código exacto se agrega con Enter". Se puede leer como el código interno, pero se
    refiere al de barras.
  - **Anotado para Agus:** ¿conviene que diga "código de barras"? Es un texto de pantalla y no lo cambio sin su ok.

## Cómo se corrió (condiciones de Agus)
- **`playwright-core` 1.65.1** (versión exacta, publicada el 13/11/2026):
  - se instaló con `npm install --ignore-scripts --save-exact` en una carpeta temporal del scratchpad de la sesión,
    fuera del repo;
  - no bajó navegadores ni tocó `package.json`;
  - **la carpeta se borró al terminar.**
- **El Chrome instalado,** con `chromium.launch` (`CHROMIUM_PATH`). Playwright usa un perfil temporal propio, nunca el
  perfil del usuario.
- **Solo `127.0.0.1`.** El script levanta su propio servidor de la web compilada y su propia API.
- **El MySQL de prueba** (`indecia-test-db`), con cada base borrada, creada y migrada antes de su corrida. Datos
  ficticios.

## Verificación completa (Node 24)
- `npm run typecheck`: pasa.
- `npm test`: API 187 (179 pasan, 8 omitidos, 0 fallan); web 153 de 153.
- `npm run build`: pasa.
- `scripts/verify-*.mjs` contra el MySQL de prueba:

  | Script | Base | Resultado |
  |---|---|---|
  | `verify-auth` | `indecia_auth_test_dev` | Pasa |
  | `verify-cash-commerce`, **con navegador** | `indecia_flow_cash_dev` | Pasa: "Chromium opens shared cash, sells from Vender (search, cash with change, review), confirms once (2000.00) and closes seller turn" |
  | `verify-shared-shift` | `indecia_flow_shift_dev` | Pasa |
  | `verify-abm` | `indecia_abm_test_dev` | Pasa |
  | `verify-procurement` | `indecia_purchase_test_dev` | Pasa |
  | `verify-abm-browser` | `indecia_abm_test_dev`, después de `verify-abm` | **Falla:** busca "Código de cuenta" en la pantalla de Cuentas, y ahora ese campo está dentro del modal "Crear cuenta" |
  | `verify-procurement-browser` | `indecia_purchase_test_dev`, después de `verify-procurement` | **Falla:** busca "Total del documento (ARS)", y ahora dice "Total del documento ($)" |

- **Los dos que fallan** tienen el mismo problema que tenía este script: textos de pantallas que cambiaron con la serie
  de la interfaz. No están en el CI, no los toca este PR y fallan igual en `main`.
  - **Anotado:** actualizarlos va en un PR aparte, como este.
- **Después de las correcciones del `revisor`,** `verify-cash-commerce` se corrió otra vez:
  - con navegador: pasa, con las tres líneas PASS;
  - sin navegador, como en el CI: pasa, con las dos líneas PASS.

## Revisión
**`revisor`: un bloqueante, corregido.**
- **Bloqueante (corregido):** la primera versión calculaba el total según el día: $1.900 el jueves y el viernes, $2.000
  el resto.
  - Eso estaba mal: cuando corre el paso del navegador, D-44 ya apagó la regla del jueves.
  - El script habría fallado dos días por semana.
  - Ahora el total es fijo y el script controla que no quede ninguna regla activa.
- **Confirmó:**
  - que todos los selectores existen y apuntan a un solo elemento;
  - que las aserciones prueban una sola venta, el total y el cierre de caja;
  - que la parte sin navegador, la que corre el CI, no cambia.
- **Mejora aplicada:** el botón de la lista se busca por su nombre exacto, "Agregar Flow Unit Product".
- **Anotado:**
  - **"Cobrar $…" tiene dos botones,** el de escritorio y el de la barra del celular. El script usa el primero, el de
    escritorio a 1440 px, y funciona, aunque depende del orden en la página.
  - **El cobro se toma como "el último de la base".** Hoy es seguro, porque no hay otras escrituras en paralelo. Buscarlo
    por la imputación de la venta, y controlar el turno de la venta, queda como mejora.
