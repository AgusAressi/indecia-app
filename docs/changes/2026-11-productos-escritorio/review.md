# Productos en escritorio · review

> Carril rápido · 21/11/2026 · Rama `tp2/ui-productos-escritorio` · Orden de Agus (paso 2), PR A de 2 · Origen:
> `../2026-11-interfaz-prototipo/c1/review.md` §4

## Plan acordado
- **Acciones de cada fila en un menú "…",** como en Clientes y proveedores.
- **De 11 a 8 columnas sin perder datos,** para que la tabla entre a 1280 px.
- **Buscador y lista en una tarjeta.**
- **`products.css`** pasa de la capa `legacy` a `components`, con tokens, y se corrige el gris de 4,19:1.
- **Las tarjetas del celular** van en el PR B.

## Qué cambió
**`Products.tsx`:** solo el render. No cambian el estado, los handlers, la API ni los permisos.
- **Menú "…" por fila:** el `Dropdown` de `ui/`, con el nombre accesible "Acciones de {producto}".
  - Tiene las mismas acciones que los botones: Lotes, Editar barras, Editar producto, Vencimiento (si el producto tiene
    tipo de vencimiento), Deshabilitar o Reactivar y Borrar.
  - Cada acción mantiene sus condiciones de permiso: Lotes con `canLots`; las demás, con `canEditBarcode`.
  - Mantienen el mismo `disabled`: `saving` o `expiryLocked`.
  - "Borrar" va al final, separado y en rojo.
  - La vendedora ve solo "Lotes", como antes.
- **Columnas:**

  | Columna | Qué muestra |
  |---|---|
  | Producto | El nombre y, debajo, el código, la marca y la categoría. Si está deshabilitado, dice "Deshabilitado" |
  | Barras | Igual que antes |
  | Modalidad | Igual que antes |
  | Stock | El actual con su unidad y, debajo, "Origen: …" |
  | Vencimiento | Igual que antes |
  | Precio | Igual que antes |
  | Costo origen | Solo con `canReadCost`, como antes |
  | Menú | Las acciones de la fila |

  Los montos y el stock van a la derecha, también en el encabezado.
- **"Buscar"** pasa a `Button`.

**`products.css`:** capa `components` y tokens.
- **La tarjeta (radio xl, borde y sombra)** solo va en `.products-panel`. Cuentas y Usuarios, que usan el mismo
  `.ui-data-panel`, no cambian.
- **Los grises fijos** (`#687660` y `#71806C`, este último de 4,19:1) pasan a `text-2`.
- **La modalidad** va en píldora, con `surface-3`; la pendiente, en amarillo.

## Desvío menor (lo decidí yo)
- **Una marca vacía decía "Sin dato" y ahora dice "Sin marca":** va junto al código y la categoría, y "Sin dato" solo no
  dejaba claro qué faltaba.

## Comandos (Node 24)
- `npm run typecheck`: pasa.
- `npm run build`: pasa.
- `npm test -w apps/web`: 152 de 152.

## Capturas (`capturas/`) y medidas
Con la dueña y la vendedora, con datos ficticios:

| Medida | Scroll horizontal de la tabla | Alto de las filas | Antes |
|---|---|---|---|
| 1920 × 1080 | No | 60 px | Más de 200 px, con las acciones apiladas |
| 1366 × 768 | No | 75 a 80 px | — |
| 1280 × 800 | No | 80 a 96 px | La tabla se desplazaba y las acciones no se veían |
| Celular 390 | Sí (PR B) | — | Igual que antes |

- **Menú abierto** (`1280x800-*-2-menu`):
  - la dueña ve "Lotes, Editar barras, Editar producto, Vencimiento, Deshabilitar y Borrar";
  - la vendedora, solo "Lotes".
- **Probado en el navegador:** "Lotes" desde el menú abre "Lotes de Budín de prueba".

## Revisión
**`revisor`: sin bloqueantes, aprobado.** Confirmó:
- que cada acción del menú mantiene su condición de permiso y de deshabilitado;
- RN-COM-04 (el costo sigue dependiendo de `canReadCost`);
- que no se pierde ningún dato;
- el foco al cerrar el menú;
- que la tarjeta solo alcanza a Productos;
- que los modales no cambian.

**Corregido**
- **Los textos chicos bajo el nombre y bajo el stock no tomaban su estilo:** perdían contra `.ui-main table td small` de
  `modules.css`. Ahora llevan `.ui-main .products-table td`.
  - Medido: el código, la marca y la categoría en 12 px y `text-2`; el origen, en 11,5 px.
  - "Deshabilitado" va en negrita.
- **El encabezado oculto de la columna de acciones** usa `ui-sr-only`, como `RecordTable`.

**Anotado**
- **Las ayudas de arriba de la tabla** ("El stock conserva…") pasan de 12 px en `gray-11` a 13 px en `text-2`. Ahora
  ganan las reglas de este archivo.
- **En el celular, los botones de páginas** toman el relleno de `products.css` (10 × 11 px) y siguen en 44 px de alto.
  Se revisa en el PR B.
- **"1 unidades":** el plural ya venía de antes (`stockUnits`). Se corrige en el PR B.
- **Después de "Borrar" o "Deshabilitar",** el foco puede quedar en la página si la fila desaparece. Ya pasaba con los
  botones.
