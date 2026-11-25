# Pendientes técnicos (PR 1 de 3) · review

> Carril rápido · 25/11/2026 · Rama `tp2/ui-pendientes-tecnicos` · Orden de Agus (paso 4), aprobado completo el
> 25/11 · Origen: `../2026-11-interfaz-prototipo/c1/review.md` §5

## Plan acordado
- **Arreglos chicos:** pestañas de Compras deshabilitadas, "Descuento %" en el carrito, el foco `--ring` al contorno de
  v1.4 y los colores fijos de `commerce.css` a tokens.
- **Pendientes del 24/11:** `.claude/settings.local.json` al `.gitignore` y la regla nueva del carril rápido en
  `CLAUDE.md`.
- **Después:** la limpieza de `styles.css` va en el PR 2 y `verify-cash-commerce` en el PR 3.

## Qué cambió
- **Pestañas de Compras (`procurement.css`):** mientras se guarda, la opción no elegida se ve gris (`gray-8`), como en
  Tareas (P9).
- **"Descuento %" (`Commerce.tsx`)**
  - Cambia el encabezado de la columna y la etiqueta de la tarjeta del celular.
  - El campo se llama "Descuento % de {producto}" (antes, "Porcentaje de descuento de …"). Así el nombre que anuncia el
    lector de pantalla contiene el texto visible (WCAG 2.5.3). Lo aprobó Agus el 25/11.
- **Foco (DESIGN.md v1.4)**
  - Los cinco focos que usaban la sombra `--ring` pasan al contorno verde de 2 px con 2 px de separación.
  - Están en `stock.css` (aviso y opciones de motivo), `tasks.css` (aviso y lotes) y `receiving.css`.
  - El token `--ring` sale de `ui/theme.css` porque ya nada lo usa.
- **`commerce.css`:** los nueve colores fijos que quedaban pasan a tokens (`text`, `text-2`, `border`, `border-strong`,
  `accent`, `accent-soft` y `tag-yellow`). Ya no queda ningún color fijo en el archivo.
- **`.gitignore`:** suma `.claude/settings.local.json`, los permisos locales de cada máquina.
- **`CLAUDE.md`, carril rápido:** dentro de un orden que Agus ya aprobó, no hace falta su ok del plan corto. Se frena
  solo si cambia el alcance, si aparece una decisión del negocio o si toca lógica o API.

**Sin cambios:** el estado, los handlers, la API y los permisos.

## Comandos (Node 24)
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 153 de 153.

## Capturas (`capturas/`) y medidas
Con la dueña y la vendedora, con datos ficticios, a 1280 × 800 y en el celular (390 × 844):

| Qué | Medida |
|---|---|
| Vender con un producto en el detalle | Encabezado "Descuento %", etiqueta del celular "Descuento %" y nombre del campo "Descuento % de Budín de prueba". Sin desborde |
| Compras con un guardado simulado (botones deshabilitados) | Las no elegidas pasan de `text-2` a `gray-8`; la elegida queda en blanco sobre `ink`. La vendedora no tiene Compras |
| Foco de los lotes en Tareas | Contorno sólido de 2 px en `accent`, con 2 px de separación y sin sombra |

**Nota:** con el guardado simulado, la pestaña elegida también se ve más clara. Es la opacidad de los botones
deshabilitados que ya existía (`styles.css`), y no cambia en este PR.

## Revisión
**`revisor`: sin bloqueantes.** Confirmó:
- que solo cambian tres textos de "Descuento %", sin tocar el campo, la API ni los permisos;
- que ningún test ni script depende del texto viejo;
- que no queda ningún uso de `--ring`;
- que los contrastes de los tokens nuevos de `commerce.css` siguen en 4,5:1 o más donde se usan;
- que ningún contenedor recorta los contornos nuevos.

**Corregido**
- **`CLAUDE.md`:** las dos líneas que pedían el ok del plan "en todos los casos" ahora remiten a la excepción del
  carril rápido, para que no la contradigan.
- **Pestañas de Compras:** la no elegida suma `opacity:1`, como en Tareas, para que el gris no se vea más lavado.

**Anotado**
- **`.commerce-success` y `.commerce-policy`** no se usan en ninguna pantalla: salen con la limpieza de CSS del PR 2.
- **El foco de las opciones de motivo de Mermas** se ve doble: el de la píldora y el del radio. Ya pasaba con la sombra
  vieja.
- **El total del cobro** pasa del verde oscuro `#264b3a` a `text`, casi negro: un cambio de tono mínimo.
