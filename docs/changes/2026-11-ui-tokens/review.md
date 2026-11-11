# UI-T · Tokens de DESIGN.md · Revisión al cerrar

> 10/11/2026. Rama `tp2/ui-tokens`. Plan: [`plan.md`](plan.md).

## Qué quedó hecho
- **`apps/web/src/ui/theme.css`:**
  - tokens nuevos de §3.1 a §3.4;
  - valores nuevos de `accent-hover`, `accent-soft` y `background-app`;
  - `--radius-lg` en 14 px;
  - `--text-display`;
  - `--ring` en `:root`, porque no es un espacio de nombres de Tailwind.
  
  El bloque pasa a `@theme static`: Tailwind v4 solo emite los tokens que se usan, y así quedan disponibles para los componentes. Se comprobó en el `build` que salen todos con los valores de DESIGN.md.
- **`apps/web/src/modules.css`:** el fondo de la app suma los dos degradés de §3.5, fijos al hacer scroll.
- **`apps/web/src/ui/components.css`:** `ui/Alert` usa `var(--radius-lg)` sin respaldo.
- **Lo que cambia a la vista:**
  - el fondo de la app (verde muy claro, con degradés);
  - el radio del aviso;
  - el hover del botón primario y el verde suave (`accent-soft`) donde se usa.
  
  Ninguna pantalla usa todavía los tokens nuevos ni las clases `rounded-*` de Tailwind.
- **La pantalla de ingreso también cambia** (`login.css` usa `--color-background-app`): pasa a `#EDF2EA` plano, sin degradé, y su botón primario toma el hover nuevo. No está en las capturas (obs. 4 del `revisor`).

## Capturas (datos ficticios)
Se tomaron con Chrome sin ventana (script del scratchpad, sin commitear), contra `indecia_flow_ui_dev` y el usuario ficticio `duena_demo`. Las pantallas solo muestran datos ficticios:
- clientes "Cliente demo con cuenta" y "Cliente demo contado";
- "Dueña de prueba";
- el producto "Budín de prueba";
- comprobantes 0002 de prueba.

En el aviso, el cobro pendiente es un registro ficticio sin cuerpo.

| Pantalla | Antes | Después |
|---|---|---|
| Inicio · escritorio | ![antes](capturas/antes/escritorio-1-inicio.png) | ![después](capturas/despues/escritorio-1-inicio.png) |
| Ventas · escritorio | ![antes](capturas/antes/escritorio-2-ventas.png) | ![después](capturas/despues/escritorio-2-ventas.png) |
| Nueva venta · escritorio | ![antes](capturas/antes/escritorio-3-nueva-venta.png) | ![después](capturas/despues/escritorio-3-nueva-venta.png) |
| Cobros · escritorio | ![antes](capturas/antes/escritorio-4-cobros.png) | ![después](capturas/despues/escritorio-4-cobros.png) |
| Caja y turnos · escritorio | ![antes](capturas/antes/escritorio-5-caja.png) | ![después](capturas/despues/escritorio-5-caja.png) |
| Aviso (`ui/Alert`) · escritorio | ![antes](capturas/antes/escritorio-6-aviso.png) | ![después](capturas/despues/escritorio-6-aviso.png) |
| Inicio · celular | ![antes](capturas/antes/celular-1-inicio.png) | ![después](capturas/despues/celular-1-inicio.png) |
| Ventas · celular | ![antes](capturas/antes/celular-2-ventas.png) | ![después](capturas/despues/celular-2-ventas.png) |
| Nueva venta · celular | ![antes](capturas/antes/celular-3-nueva-venta.png) | ![después](capturas/despues/celular-3-nueva-venta.png) |
| Cobros · celular | ![antes](capturas/antes/celular-4-cobros.png) | ![después](capturas/despues/celular-4-cobros.png) |
| Caja y turnos · celular | ![antes](capturas/antes/celular-5-caja.png) | ![después](capturas/despues/celular-5-caja.png) |
| Aviso (`ui/Alert`) · celular | ![antes](capturas/antes/celular-6-aviso.png) | ![después](capturas/despues/celular-6-aviso.png) |

## Contraste
Medido por el `revisor` el 10/11/2026 con la fórmula de WCAG 2.1 (luminancia relativa, sRGB linealizado; relación = (L1 + 0,05) / (L2 + 0,05)), con `node -e`, sin redondeos intermedios. Mínimos: 4,5:1 texto normal; 3:1 texto grande (≥ 24 px, o ≥ 18,66 px en negrita) y elementos no textuales. El degradé claro (#FBFDF9) y el oscuro (#DFE9DA) de §3.5 son los extremos del fondo: el peor caso es #DFE9DA.

| Combinación | Texto | Fondo | Relación | Cumple 4,5:1 | Cumple 3:1 |
|---|---|---|---|---|---|
| `text` sobre `background-app` | #1C2620 | #EDF2EA | 13,72:1 | Sí | Sí |
| `text` sobre `surface` | #1C2620 | #FFFFFF | 15,58:1 | Sí | Sí |
| `text` sobre `surface-2` | #1C2620 | #F7FAF5 | 14,80:1 | Sí | Sí |
| `text` sobre `accent-soft` | #1C2620 | #E2EDDD | 12,91:1 | Sí | Sí |
| `text` sobre degradé #DFE9DA | #1C2620 | #DFE9DA | 12,47:1 | Sí | Sí |
| `text-2` sobre `background-app` | #5A665C | #EDF2EA | 5,30:1 | Sí | Sí |
| `text-2` sobre `surface` | #5A665C | #FFFFFF | 6,02:1 | Sí | Sí |
| `text-2` sobre `surface-2` | #5A665C | #F7FAF5 | 5,72:1 | Sí | Sí |
| `text-2` sobre `accent-soft` | #5A665C | #E2EDDD | 4,98:1 | Sí | Sí |
| `text-2` sobre degradé #DFE9DA | #5A665C | #DFE9DA | 4,82:1 | Sí | Sí |
| `text-3` sobre `background-app` | #8C978C | #EDF2EA | 2,67:1 | **No (bloqueante)** | No |
| `text-3` sobre `surface` | #8C978C | #FFFFFF | 3,03:1 | **No (bloqueante)** | Sí |
| `text-3` sobre `surface-2` | #8C978C | #F7FAF5 | 2,88:1 | **No (bloqueante)** | No |
| `text-3` sobre `accent-soft` | #8C978C | #E2EDDD | 2,51:1 | **No (bloqueante)** | No |
| `text-3` sobre degradé #DFE9DA | #8C978C | #DFE9DA | 2,43:1 | **No (bloqueante)** | No |
| `text-3` sobre `sidebar` | #8C978C | #F5F8F3 | 2,83:1 | **No (bloqueante)** | No |
| `gray-12` (texto actual) sobre `background-app` | #333333 | #EDF2EA | 11,12:1 | Sí | Sí |
| `gray-12` sobre `surface` | #333333 | #FFFFFF | 12,63:1 | Sí | Sí |
| `gray-12` sobre `surface-2` | #333333 | #F7FAF5 | 12,00:1 | Sí | Sí |
| `gray-12` sobre `accent-soft` | #333333 | #E2EDDD | 10,46:1 | Sí | Sí |
| `gray-12` sobre degradé #DFE9DA | #333333 | #DFE9DA | 10,11:1 | Sí | Sí |
| `gray-11` (texto actual) sobre `background-app` | #666666 | #EDF2EA | 5,06:1 | Sí | Sí |
| `gray-11` sobre `surface` | #666666 | #FFFFFF | 5,74:1 | Sí | Sí |
| `gray-11` sobre `surface-2` | #666666 | #F7FAF5 | 5,45:1 | Sí | Sí |
| `gray-11` sobre `accent-soft` | #666666 | #E2EDDD | 4,76:1 | Sí | Sí |
| `gray-11` sobre degradé #DFE9DA | #666666 | #DFE9DA | 4,59:1 | Sí (justo) | Sí |
| `accent` sobre `accent-soft` | #31533B | #E2EDDD | 7,15:1 | Sí | Sí |
| `accent` sobre `background-app` | #31533B | #EDF2EA | 7,61:1 | Sí | Sí |
| `accent` sobre degradé #DFE9DA | #31533B | #DFE9DA | 6,91:1 | Sí | Sí |
| Blanco sobre `accent-hover` (hover del primario) | #FFFFFF | #3C6347 | 6,85:1 | Sí | Sí |
| Blanco sobre `ink` | #FFFFFF | #1C3322 | 13,58:1 | Sí | Sí |
| `gray-9` (texto actual de ayudas) sobre `background-app` | #858585 | #EDF2EA | 3,25:1 | **No (bloqueante)** | Sí |
| `gray-9` sobre degradé #DFE9DA | #858585 | #DFE9DA | 2,95:1 | **No (bloqueante)** | No |
| `gray-9` sobre `accent-soft` | #858585 | #E2EDDD | 3,06:1 | **No (bloqueante)** | Sí |
| `gray-10` sobre `background-app` | #838383 | #EDF2EA | 3,34:1 | **No (bloqueante)** | Sí |

Referencia (no son combinaciones nuevas): `gray-9` sobre blanco ya daba 3,69:1 (no cumplía antes de este PR); el hover anterior (#24432D) con blanco daba 10,96:1; `border` (#E2E9DE) y `border-strong` (#CFD9CA) sobre blanco dan 1,24:1 y 1,46:1 (no llegan a 3:1, pero en este PR no se usan como único indicador de un control).

**Dónde se usaría lo que no cumple:**
- **`text-3` (#8C978C):** DESIGN.md §3.1 lo destina a "etiquetas de sección, ayudas" (texto de 11 a 13 px). No cumple 4,5:1 sobre ningún fondo; solo sirve como no textual sobre blanco (3,03:1). Hoy no lo usa ninguna pantalla, así que no rompe nada en este PR, pero **bloquea su adopción** en los pasos 2 a 4. Para llegar a 4,5:1 sobre el peor fondo (#DFE9DA) habría que oscurecerlo a ~#616861 (4,59:1), que queda casi igual a `text-2` (#5A665C): decisión de diseño para Agus.
- **`gray-9` / `gray-10` sobre el fondo nuevo:** ya en uso. Por ejemplo `.sales-summary-help` (`apps/web/src/sales.css:28`, 11 px, nota "Totales de todos los resultados filtrados…" debajo del resumen de Ventas, directo sobre el fondo de la app). Ya no cumplía sobre blanco (3,69:1); con el fondo nuevo baja a 3,25:1 y, cerca del degradé oscuro, a 2,95:1. Los `gray-9` que quedan dentro de tarjetas o tablas blancas no cambian.

## Para que decida Agus (antes del merge)
1. **`--color-text-3` (#8C978C) no llega a 4,5:1 sobre ningún fondo:** va de 2,43 a 3,03. DESIGN.md lo destina a etiquetas de sección y ayudas. Hoy no lo usa nada, pero bloquea los pasos 2 a 4. Para llegar a 4,5:1 habría que oscurecerlo a ~#616861, casi igual a `text-2`.
2. **Ayudas en `gray-9`/`gray-10` sobre el fondo nuevo:** por ejemplo, la nota de 11 px bajo el resumen de Ventas (`sales.css:28`). Pasa de 3,69:1, que ya no cumplía sobre blanco, a 3,25:1, y a 2,95:1 cerca del degradé. La corrección mínima es pasarlas a `gray-11` (5,06:1), fuera del alcance de "tokens y fondo".

## Revisión y verificación
- **`revisor`:** sin errores de alcance.
  - `@theme static` está bien usado.
  - Las capturas tienen solo datos ficticios.
  - `surface-3` es igual al fondo de la app: hay que tenerlo en cuenta en el paso 2.
- **Verificación:**
  - typecheck; `npm test` (API 127 y 3 omitidos, web 76); build;
  - pasan los 5 `verify-*.mjs` y los 3 tests de MySQL;
  - el `build` emite todos los tokens con los valores de DESIGN.md.
