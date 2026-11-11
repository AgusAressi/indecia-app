# UI-T · Tokens de DESIGN.md

> 10/11/2026. Rama `tp2/ui-tokens`. Plan aprobado por Agus, sin el texto a 14 px.

## Qué
Paso 1 del orden de adopción de `DESIGN.md` (§11): los tokens de §3 en `apps/web/src/ui/theme.css` y el fondo de §3.5.
- **Tokens nuevos** (todavía sin uso en las pantallas):
  - colores `ink`, `ink-2`, `sidebar`, `surface`, `surface-2`, `surface-3`, `border`, `border-strong`, `text`, `text-2` y `text-3`;
  - `--ring`;
  - `--radius-xl`, `--radius-2xl` y `--radius-full`;
  - `--shadow-soft` y `--shadow-raised`;
  - `--text-display`.
- **Valores que cambian, y se ven:**
  - `--color-accent-hover`: `#3C6347`;
  - `--color-accent-soft`: `#E2EDDD`;
  - `--color-background-app`: `#EDF2EA`, con los dos degradés fijos de §3.5;
  - `--radius-lg`: 14 px. Solo lo usa `ui/Alert`, que deja de necesitar el respaldo.
- **Fuera de este PR:**
  - el texto base a 14 px (UI-14, PR propio, después de este);
  - aplicar los tokens en los componentes (pasos 2 a 4 de DESIGN.md).

## Pedidos de Agus
- Capturas del antes y el después, en escritorio y celular, solo con datos ficticios.
- El `revisor` mide la relación de contraste de cada combinación nueva y la anota en `review.md`. Mínimo 4,5:1 para texto.
