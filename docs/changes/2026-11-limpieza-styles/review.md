# Limpieza de `styles.css` y `commerce.css` (pendientes técnicos, PR 2 de 3) · review

> Carril rápido · 25/11/2026 · Rama `tp2/ui-limpieza-styles` · Orden de Agus (paso 4), aprobado completo el 25/11 ·
> Origen: `../2026-11-interfaz-prototipo/c1/review.md` §5 y `../2026-11-pendientes-tecnicos/review.md`

## Plan acordado
- **Borrar de la capa `legacy` las reglas que ya no usa ninguna pantalla,** incluidas las del panel de bienvenida (P1).
- **Antes de borrar,** buscar cada clase también en las que se arman con texto variable (template strings, `cx`/`clsx` y
  concatenaciones), no solo el nombre literal (pedido de Agus, 25/11).
- **Comparar todas las pantallas antes y después.**

## Cómo se decidió qué borrar
1. **Un script** (en el scratchpad, no va al repo) recorre las reglas de cada archivo, también dentro de `@media` y
   `@layer`. Busca cada clase del selector en todo el código de la web (`apps/web/src`, `.ts`/`.tsx`, e
   `index.html`).
2. **Clases armadas con texto variable:**
   - el script junta los prefijos y sufijos que aparecen pegados a `${…}` en los template strings y a `+` en las
     concatenaciones. Una clase que empieza o termina así cuenta como usada;
   - los `cx(...)` usan nombres literales, así que ya los cubre la búsqueda literal.
   - Aparecieron dos coincidencias: `account-` (de `` `account-${row.key}` ``) y `-help` (de `` `${id}-help` ``). Las
     dos son `id` de campos, no clases (`Commerce.tsx:87` y `:107`), así que sus reglas también se borraron.
3. **Una regla se borra solo si ninguno de sus selectores tiene uso.** Si tiene algunos selectores con uso y otros sin
   uso, se borran solo los que no tienen uso.
4. **Además,** cada clase borrada se buscó en los tests (`apps/web/test`), en `scripts/` y en la API: no aparece en
   ninguno.

## Qué cambió
**`styles.css`:** de 11.080 a 5.395 bytes, con 79 selectores menos.
- **Clases borradas:** `brand-caption`, `brand-name`, `brand-symbol`, `checking`, `connection-grid`,
  `connection-section`, `connection-help`, `environment-badge`, `leaf`, `leaf-one`, `leaf-two`, `leaf-three`,
  `module-list`, `module-status`, `nav-button`, `nav-caption`, `nav-current`, `page-footer`, `panel-action`,
  `panel-footnote`, `review-panel`, `section-heading`, `section-tag`, `service-card`, `service-state`, `sidebar-footer`,
  `small-dot`, `stem`, `topbar`, `welcome-art`, `welcome-panel` y `account-controls`.
- También se van `.service-state.available` y `.service-state.unavailable`: `available` y `unavailable` aparecen en
  el código, pero como nombres de estado y no como clases, y siempre van junto a `service-state`, que no se usa.
- Son el panel de bienvenida, la barra y el menú lateral del prototipo viejo y el estado de la conexión.
- **Se borró un comentario suelto** ("Personal access and account management"), que quedó sin las reglas que
  describía.

**`commerce.css`:** de 3.970 a 3.596 bytes, con 10 selectores menos.
- **Clases borradas:** `commerce-cart` (el carrito viejo, que ahora es `sale-cart`), `commerce-success` y
  `commerce-policy`. Las dos últimas las anotó el `revisor` en el PR 1. Con `commerce-policy` se va `.commerce-policy>.form-description`;
  `form-description` sigue en uso en otras reglas.

**Quedan, con uso:**
- las reglas sin clases (`:root`, `body`, `button`, `input`, `fieldset`, `th`, `td`…);
- las de los formularios, las tablas y los mensajes viejos que todavía usan las pantallas.

Pasarlas a `components` es otro trabajo.

## Comparación antes y después
**Un segundo script** recorre todas las pantallas con la dueña y la vendedora, en escritorio (1280 × 860) y en el
celular (390 × 844). Incluye el ingreso, las 16 secciones del menú, Nueva venta y el cambio de contraseña. En cada
pantalla guarda el estilo calculado de cada elemento: 35 propiedades más la clase.

| Pantallas | Elementos comparados | Diferencias |
|---|---|---|
| 56 | 10.133 | **0** |

`capturas/` tiene una muestra del después: el ingreso, Inicio con los dos roles y Nueva venta, en escritorio y en el
celular. El resto de las capturas es igual al antes, como muestra la comparación.

**Lo que no cubre:** los estados de hover, los errores y los modales que no se abren en el recorrido. Igual, una regla
borrada no puede aplicarse ahí, porque su clase no está en ningún archivo de la web.

## Comandos (Node 24)
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 153 de 153.

## Anotado
- **`modules.css` y `products.css`** todavía nombran `.section-heading` en dos reglas, que ya no tienen efecto. Quedan
  para cuando se limpien esos archivos.

## Revisión
**`revisor`: aprobado, sin bloqueantes.** Lo verificó por su cuenta, sin fiarse de este review:
- comparó las reglas de `main` y de la rama: no aparece ninguna regla nueva, ninguna de las que quedan cambia de cuerpo
  y el orden es el mismo, así que la cascada no cambia;
- buscó cada clase borrada en la web, los tests, `scripts/`, la API y `DESIGN.md`, literal y armada con texto variable
  (86 fragmentos de template strings y concatenaciones). Las únicas coincidencias son los `id` de `Commerce.tsx` y
  `ui/TextInput.tsx`;
- confirmó que no se borró ninguna regla sin clases y que el CSS es válido: llaves balanceadas, sin `@media` vacíos y
  sin avisos de `lightningcss`.

**Corregido:** el conteo (79 selectores), la mención de `available`, `unavailable` y `form-description`, y la fila en
`PLAN_IMPLEMENTACION.md`.
