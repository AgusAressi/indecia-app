# `verify-abm-browser` a las pantallas actuales y texto de Vender · review

> Carril normal (chico), más un texto del carril rápido · 25 y 26/11/2026 · Rama `tp2/verify-browser-scripts` ·
> Pedido de Agus del 25/11 · Sigue a `../2026-11-verify-cash-commerce-vender/`

## Plan acordado
- **Actualizar `verify-abm-browser` y `verify-procurement-browser` a las pantallas actuales** y correrlos de punta a
  punta, con las mismas condiciones de Playwright que en el PR #65.
- **Vender:** la ayuda dice "código de barras" (carril rápido, en el mismo PR).
- **`PLAN_IMPLEMENTACION.md`:** en el ensayo de corte, correr los tres scripts de navegador antes del corte.

## Desvío: `verify-procurement-browser` queda para otro PR (lo decidió Agus el 26/11)
- **Por qué:** no alcanza con cambiar textos. Desde F2.2 la mercadería se recibe en "Recibir mercadería", con
  proveedor, remito, lote, vencimiento y costo opcional. La pestaña Recepciones de Compras solo lista lo recibido y lo
  vincula después a un documento.
- **Qué hace hoy el script:** sigue cargando la recepción desde Compras. Por eso **falla igual que en `main`**, al
  buscar "Referencia de recepción". No está en el CI.
- **Dónde quedó:** en `PLAN_IMPLEMENTACION.md` como **QA-PROC**, por el carril normal con plan, después de F3.7 y antes
  del inicio de la convivencia. Ahí figura lo que tiene que cubrir.
- **Este PR no toca ese script.**

## Qué cambió
**`scripts/verify-abm-browser.mjs`:** las mismas pruebas, adaptadas a las pantallas de la serie de la interfaz.
- **Botones de la cabecera.** "Crear cuenta" y "Crear usuario" se abren desde ahí y el formulario va en un diálogo.
  Para confirmar, el botón se busca dentro del diálogo abierto, porque el de la cabecera se llama igual.
- **Acciones de cada fila.** En Clientes y proveedores y en Productos van en el menú "…" ("Acciones del registro" o
  "Acciones de {nombre}"). La función `rowAction` abre ese menú y elige la opción.
- **Estado activo.** Antes se controlaba con el botón de la acción opuesta; ahora:
  - en las personas, se mira en la base;
  - en los productos, con el texto "Deshabilitado" de la fila.
- **"Precio (ARS)"** ahora es "Precio ($)".
- **No cambian:** las pruebas de Cuentas (BICA conserva la apertura), de los ciclos de vida ni de Usuarios.

**`apps/web/src/Commerce.tsx`:** la ayuda de Vender dice "Un código de barras exacto se agrega con Enter." (antes,
"Un código exacto…"). Enter busca por código de barras, no por el código interno. Lo aprobó Agus el 25/11.
- **Por coherencia,** el botón de al lado pasa de "Agregar código exacto" a "Agregar código de barras exacto". Es su
  nombre accesible. Lo propuso el `revisor`; es la misma decisión.

**`docs/PLAN_IMPLEMENTACION.md`:**
- **GO-01:** antes del corte, correr los tres scripts de navegador, cada uno después de su par sin navegador.
- **Fila nueva QA-PROC** (ver arriba).

## Cómo se corrió el navegador (condiciones de Agus)
- **`playwright-core` 1.65.1,** versión exacta, en una carpeta temporal fuera del repo. Se instaló con
  `--ignore-scripts` y **se borró al terminar**.
- **El Chrome instalado,** con `chromium.launch` y un perfil temporal propio.
- **Solo `127.0.0.1`** y el MySQL de prueba (`indecia_abm_test_dev`, recién creada y migrada), con datos ficticios.
- **`verify-abm-browser`, después de `verify-abm`, pasa entero:** cuentas, personas, productos y usuarios, sin errores
  en la página.
- **Durante el desarrollo** se usó un enganche temporal que, ante una falla, guardaba la captura y el árbol de
  accesibilidad. Se sacó antes del commit.

## Verificación completa (Node 24)
- `npm run typecheck`: pasa.
- `npm test`: API 179 pasan y 8 omitidos; web 153 de 153.
- `npm run build`: pasa.
- `verify-auth`, `verify-cash-commerce` (sin navegador), `verify-shared-shift`, `verify-abm` y `verify-procurement`:
  pasan, cada uno en su base recién creada y migrada.
- **El paso con navegador de `verify-cash-commerce`** no se repitió: este PR no lo toca, y la carpeta de Playwright ya
  se había borrado por pedido de Agus.

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que todos los selectores coinciden con un solo elemento: el menú de la fila, los diálogos de "Crear cuenta" y "Crear
  usuario", "Deshabilitado" y "Precio ($)";
- que no quedó nada de la depuración;
- que la fila QA-PROC cubre lo que pidió Agus.

**Corregido**
- El nombre del botón de Vender, "Agregar código de barras exacto".
- Las fechas de la fila QA-PROC: el orden es del 26/11 y la regla de GO-01, del 25/11.

**Anotado (para la próxima corrida con navegador, la de GO-01)**
- **Personas:** el estado activo hoy se controla solo en la base. La tabla muestra "Inactivo" junto al nombre, así que
  conviene sumar ese control en pantalla, como en productos. No lo sumé acá porque no se puede correr el navegador:
  Playwright ya se borró.
- **`submit`:** busca el botón en el diálogo si hay uno abierto. Hoy todas las confirmaciones están en un diálogo. Si
  aparece una fuera de un diálogo, conviene pasarle el alcance explícito.
- **La fila F3.1 a F3.8 de `PLAN_IMPLEMENTACION.md`** tiene pegado un párrafo como cuarta celda. Ya estaba así en
  `main`: se arregla en el próximo PR de docs.
