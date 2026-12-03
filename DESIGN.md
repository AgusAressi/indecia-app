# DESIGN.md — Indecia App

> Especificación visual y de interacción para llevar el prototipo React (`Indecia/apps/web`) al diseño del TP1.
> Estado: **v1.4** · Responsable: Agus (D-011) · 2026-11-05 · v1.1 (10/11/2026, TP2, UI-T): `--color-text-3` pasa a `#626962` y la jerarquía del texto se marca con tamaño y peso, no con el color, por legibilidad en el mostrador (contraste mínimo 4,5:1) · v1.2 (10/11/2026, TP2, UI-14): texto base a 14 px con tokens (`--text-base`, `--text-md`), campos a 16 px en pantallas chicas o táctiles y menú lateral en 13 px · v1.3 (11/11/2026, TP2, UI-C): "Sin dato", "Sin código" y el texto de ejemplo de los campos en `text-3`; el texto de ejemplo en cursiva · v1.4 (21/11/2026, TP2, decisiones de Agus sobre C1): tablas sin sombra, foco verde de 2 px como estándar, etiquetas verde, amarilla y naranja a 4,5:1, borde de los campos a 3:1 (`--color-border-input`) y la verificación contra el prototipo HTML · Relacionado: D-014 (decidido, Mati+Agus), `07-interfaz/LEEME.md` v3. Nota (red-team, 06/11): el prototipo suma un tercer rol, superadmin, con la misma estructura.
> **Referencia visual:** `prototipo/indecia-prototipo.html` (v2). Las capturas de `capturas/` no están en el repo; desde v1.4 se compara contra el prototipo HTML. Si este documento y el prototipo HTML no coinciden, **manda este documento** y se corrige el HTML.
> Uso previsto: en el TP2 se copia al repo (`Indecia/DESIGN.md`) para programar. Hasta entonces, la única copia es esta.

---

## 1. Principios

1. **Mostrador primero.** Las tareas de mostrador (vender, cobrar, consultar precio) tienen que poder hacerse rápido, con clientes esperando: pocos toques, botones grandes, nada que tape el carrito.
2. **Advertir, no bloquear.** Lote vencido, stock insuficiente, límite de cuenta corriente, precio bajo costo: se avisa en el lugar y se deja seguir. Solo se bloquea lo que rompe datos (falta la fecha en una recepción, diferencia de caja sin motivo, falta de permiso).
3. **Nunca solo color.** Toda advertencia, error o estado lleva **ícono + texto**.
4. **Cada rol ve lo suyo.** La vendedora no ve costos, márgenes, saldos de cuentas ni números del local. Ocultar en pantalla no alcanza: el servidor no envía esos datos (RNF-04).
5. **Lo pendiente, a la vista.** Lo que pide acción se junta en un solo lugar ("Qué pide atención") y cada ítem lleva a su pantalla.
6. **Una sola fuente de verdad visual.** Todo color, radio y sombra sale de un token. Ningún componente usa valores sueltos.

## 2. Origen del estilo

- **Se mantiene del prototipo:** logo (`public/brand/indecia.svg`), verde Indecia `#31533B`, tipografía Inter, navegación, nombres de secciones y sistema de componentes de `src/ui/`.
- **Se adapta (estilo v2, I-30):** de una interfaz de referencia de otro sistema aportada por Agus. **No** se copian su marca, sus textos ni sus íconos. Rasgos tomados: fondo verde muy claro, barra lateral clara con sección activa en píldora oscura, tarjetas grandes y redondeadas, controles en forma de píldora, tarjeta destacada y bloque de atención en verde oscuro.
- **Solo tema claro** (I-27).

## 3. Tokens

### 3.1 Colores
Equivalencias con `src/ui/theme.css` (`@theme`). "Nuevo" = token a agregar; "Cambia" = se reemplaza el valor.

| Uso | Token propuesto | Valor | En `theme.css` hoy | Acción |
|---|---|---|---|---|
| Marca, íconos activos, enlaces | `--color-accent` | `#31533B` | `#31533B` | Se mantiene |
| Hover de acciones primarias | `--color-accent-hover` | `#3C6347` | `#24432D` | Cambia (el primario pasa a `ink` y su hover a un verde más claro) |
| Fondo suave de marca (íconos de tarjeta, día de hoy) | `--color-accent-soft` | `#E2EDDD` | `#EDF3E9` | Cambia |
| Verde oscuro: ítem activo, botón primario, tarjeta destacada | `--color-ink` | `#1C3322` | — | Nuevo |
| Segundo tono del degradé oscuro | `--color-ink-2` | `#3D6345` | — | Nuevo |
| Fondo de la app | `--color-background-app` | `#EDF2EA` (+ degradé, §3.5) | `#FFFFFF` | Cambia |
| Barra lateral | `--color-sidebar` | `#F5F8F3` | — | Nuevo |
| Superficie (tarjetas, tablas, modales) | `--color-surface` | `#FFFFFF` | `gray-1` | Nuevo alias |
| Superficie 2 (campos, encabezado de tabla, hover de fila) | `--color-surface-2` | `#F7FAF5` | — | Nuevo |
| Superficie 3 (hover, píldora inactiva, contadores) | `--color-surface-3` | `#EDF2EA` | — | Nuevo |
| Borde | `--color-border` | `#E2E9DE` | `gray-4/5` | Nuevo (verdoso, reemplaza grises en bordes) |
| Borde fuerte (botones secundarios, recuadros punteados) | `--color-border-strong` | `#CFD9CA` | `gray-6/7` | Nuevo. Desde v1.4 ya no es el borde de los campos |
| Borde de los campos (inputs, selects, áreas de texto y casillas) | `--color-border-input` | `#848B81` | — | Nuevo en v1.4 (Agus, 21/11/2026): 3:1 de WCAG 1.4.11 (3,33:1 sobre `surface-2` y 3,51:1 sobre blanco). Antes los campos usaban `border-strong` (1,38:1) |
| Texto principal | `--color-text` | `#1C2620` | `gray-12 #333333` | Nuevo |
| Texto secundario | `--color-text-2` | `#5A665C` | `gray-11` | Nuevo |
| Texto terciario (etiquetas de sección, ayudas) | `--color-text-3` | `#626962` | `gray-9` | Nuevo. **Antes `#8C978C`** (de 2,4 a 3,0:1): se oscureció al valor más claro con el mismo tono que da 4,5:1 sobre todos los fondos, incluido el degradé, por legibilidad en el mostrador (UI-T, Agus 10/11/2026) |
| Foco | Contorno `2px solid` verde (`accent`) con separación de 2 px | — | — | v1.4 (Agus, 21/11/2026): el contorno verde de 2 px que usa todo `ui/` queda como el estándar, en lugar del `--ring` de v1.0 (`0 0 0 3px rgba(49,83,59,.30)`) |

**Jerarquía del texto:** `text-2` y `text-3` tienen casi el mismo contraste (los dos pasan 4,5:1). La diferencia entre texto secundario y terciario se marca con **tamaño y peso** (por ejemplo, etiquetas de sección en 11–12.5 px, semibold y mayúsculas; ayudas en 12–12.5 px, regular), **no con el color**. Objetivo: ningún texto por debajo de 4,5:1 (UI-T, Agus 10/11/2026). Desde UI-T, los textos en `gray-9`/`gray-10` pasaron a `gray-11`. Desde UI-C, "Sin dato" (`.ui-empty`), "Sin código" (`.products-missing`) y el texto de ejemplo de todos los campos (`::placeholder`) van en `text-3` (mínimo 5,09:1, sobre campo deshabilitado); el texto de ejemplo, además, en cursiva y con `opacity: 1`, para distinguirse de un valor cargado sin depender solo del color. Quedan colores legacy sin medir uno por uno (por ejemplo, `.products-edit-help` en `#71806C`, 4,19:1, y grises como `#74806F` o `#8A9481` en `styles.css`); se miden y corrigen al migrar esas pantallas a `ui/`.

**Colores semánticos:** se usan los `--color-tag-*` que ya existen (verde = ok, amarillo = advertencia, rojo = error, azul = información, naranja = acción pendiente, violeta = novedad, gris = neutro). Los valores del prototipo HTML son aproximaciones de esos mismos tokens; **no** crear una segunda paleta. Desde v1.4, `tag-green`, `tag-yellow` y `tag-orange` están oscurecidos hasta 4,5:1 sobre su fondo (ver §5, Etiqueta).

| Estado | Texto / ícono | Fondo |
|---|---|---|
| Ok, confirmado | `tag-green` | `tag-green-bg` |
| Advertencia (no bloquea) | `tag-yellow` | `tag-yellow-bg` |
| Error (bloquea) | `tag-red` | `tag-red-bg` |
| Información | `tag-blue` | `tag-blue-bg` |
| Para freezar / acción pendiente | `tag-orange` | `tag-orange-bg` |
| Novedad | `tag-purple` | `tag-purple-bg` |

### 3.2 Tipografía
Inter (`--font-inter`). Números con `font-variant-numeric: tabular-nums` en tablas, montos y totales.

| Uso | Tamaño | Peso | Notas |
|---|---|---|---|
| Título de módulo | 28 px | 700 | `letter-spacing: -0.02em` (nuevo `--text-display`) |
| Monto de tarjeta de número | 26 px | 700 | |
| Título de bloque ("Qué pide atención") | 22 px | 700 | |
| Total de venta | 20 px | 700 | `--text-xl` |
| Título de tarjeta | 15 px | 600 | |
| Texto base | **14 px** | 400 | Sube de 13 px: legibilidad en el mostrador. Token `--text-base` (cuerpo, tablas, botones, campos, avisos) |
| Campos de formulario en celular y tablet | 16 px | 400 | Token `--text-field-touch`, con `max-width: 767px` o `pointer: coarse`: Safari en iPhone hace zoom al enfocar un campo de menos de 16 px. Nunca `maximum-scale` |
| Texto secundario, celdas de ayuda | 12.5–13 px | 400 | Token `--text-md` (13 px): ayudas, notas, rótulos. También los ítems del menú lateral, que con 14 px se cortan en 220 px (el prototipo usa 13,5 px) |
| Antetítulo / etiqueta de sección | 11–12.5 px | 600 | Mayúsculas solo en etiquetas de sección de la barra y del panel, con `letter-spacing: .06–.08em` |
| Código, lote, DNI | JetBrains Mono / mono del sistema, 12.5 px | 400 | Sin cortar líneas en tablas |

### 3.3 Radios
| Token | Valor | Uso |
|---|---|---|
| `--radius-sm` | 4 px | Se mantiene (detalles internos) |
| `--radius-md` | 8 px | Se mantiene (celdas del calendario: 12 px) |
| `--radius-lg` (nuevo) | 14 px | Campos, avisos, bloqueos |
| `--radius-xl` (nuevo) | 22–24 px | Tarjetas, tablas (18 px), modales, popovers (20 px) |
| `--radius-2xl` (nuevo) | 26 px | Contenedor de la app y bloque "Qué pide atención" |
| `--radius-full` (nuevo) | 999 px | Botones, píldoras, selectores, etiquetas, contadores, buscador |

### 3.4 Sombras
| Token | Valor | Uso |
|---|---|---|
| `--shadow-soft` (nuevo) | `0 1px 2px rgba(28,51,34,.04), 0 8px 24px rgba(28,51,34,.05)` | Tarjetas. Las tablas van sin sombra, como el prototipo (v1.4, Agus 21/11/2026) |
| `--shadow-raised` (nuevo) | `0 14px 30px rgba(28,51,34,.18–.22)` | Tarjeta destacada, bloque de atención, ítem activo y botón primario (`0 6px 16px`, .18) |
| `--shadow-strong` | se mantiene | Popovers, modales |

### 3.5 Fondo
`--color-background-app` + dos degradés radiales suaves, fijos al hacer scroll:
`radial-gradient(900px 520px at 88% -8%, #FBFDF9, transparent 62%), radial-gradient(760px 520px at -4% 104%, #DFE9DA, transparent 60%)`.

### 3.6 Espaciado
Base 4 px (`--spacing`, se mantiene). Separación entre bloques del módulo: 18 px. Relleno de tarjeta: 18 × 20 px. Relleno del encabezado del módulo: 24 px arriba, 28 px a los lados. Margen lateral mínimo en el celular: 16 px.

## 4. Estructura de pantalla

```
┌──────────────┬─────────────────────────────────────────────────────┐
│ Barra lateral│ Antetítulo (verde, 12.5 px)                         │
│ clara        │ Título del módulo (28 px)   [fecha]  [secundario] [primario] │
│              │─────────────────────────────────────────────────────│
│ logo verde   │ Contenido: tarjetas en grilla, gap 18 px            │
│ secciones    │                                                     │
│ ítem activo  │                                                     │
│ = píldora    │                                                     │
│ usuario      │                                                     │
└──────────────┴─────────────────────────────────────────────────────┘
```

- **Barra lateral:** fondo `--color-sidebar`, borde derecho `--color-border`. Logo en `--color-accent`. Títulos de sección en `--color-text-3`, mayúsculas. Ítem: píldora (`--radius-full`), 8 × 12 px, ícono 16 px en `--color-text-2`; hover `--color-surface-3`; **activo:** fondo `--color-ink`, texto e ícono blancos, `--shadow-raised` liviana. **Contador** a la derecha (píldora `--color-surface-3`, 11 px, semibold): Tareas pendientes, Compras (pedidos a cerrar), Precios a confirmar. Pie con avatar `--color-ink` e iniciales.
- **Encabezado de módulo:** sin borde ni fondo. Antetítulo opcional, título, metadato opcional (fecha y turno) alineado a la derecha junto a las acciones. Breadcrumb arriba del título cuando la pantalla es un detalle.
- **Celular (< 760 px):** la barra se colapsa en una barra superior con el logo y el menú en un panel lateral (comportamiento actual de `Sidebar`). Grillas de 3 columnas pasan a 1; de 2 columnas, a 1 por debajo de 520 px. Nada desborda horizontalmente salvo tablas, gráficos y calendario dentro de su contenedor con scroll.

## 5. Componentes

Para cada uno: cómo se ve y **qué cambia en `src/ui/`**.

| Componente | Especificación | En el prototipo React |
|---|---|---|
| **Botón** | Píldora. Alto 38 px en PC; 44–48 px en acciones del celular. *Primario:* fondo `ink`, texto blanco, hover `accent`. *Secundario:* fondo blanco, borde `border-strong`, hover `surface-3`. *Terciario:* sin borde. *Peligro:* borde y texto rojo. Ícono 16 px a la izquierda. | `Button.tsx` (`ui-button-*`): cambiar radio a `full`, colores de `primary` y alturas. Agregar tamaño `lg` (44 px). |
| **Selector segmentado** | Contenedor píldora `surface-3` con borde, opciones píldora; activa en `ink` y blanco. | Nuevo `SegmentedControl` (rol, apertura/cierre de caja, pestañas del celular). |
| **Etiqueta** | Píldora, 11.5 px, semibold, colores de §3.1. | `Badge.tsx`: verificar radio `full`. v1.4 (Agus, 21/11/2026): verde `#007D4A`, amarillo `#966700` y naranja `#BC4600`, oscurecidos hasta 4,5:1 sobre su fondo (antes 4,36, 4,15 y 3,87:1). |
| **Contador** | Píldora `surface-3`, mín. 22 × 20 px, número tabular. En ítem activo: blanco translúcido. | Nueva prop `count` en los ítems de `Sidebar`. |
| **Tarjeta** | Fondo `surface`, borde `border`, `--radius-xl`, `--shadow-soft`, relleno 18 × 20. Título 15/600. | Nuevo `Card` (hoy no existe como componente). |
| **Tarjeta de número** | Arriba: ícono en círculo 36 px (`accent-soft` / `accent`) y botón circular 34 px para ir al detalle. Etiqueta 13.5 px `text-2`, monto 26/700, detalle 12.5 px. **Destacada:** degradé `ink → ink-2` a 140°, texto blanco al 80 %, botón circular blanco. Solo **una** destacada por grupo (hoy: "Ventas de hoy"). | Nuevo `KpiCard` con `variant: 'default' | 'hero'`, `href`/`onOpen`. |
| **Bloque "Qué pide atención"** | Contenedor degradé `ink → ink-2`, `--radius-2xl`. Encabezado: antetítulo "Hoy · revisión de las 06:00", título 22/700, píldora blanca con la cantidad ("6 pendientes" / "todo al día"). Dentro, lista blanca `--radius-xl`: cada ítem con ícono en círculo de color de estado, título semibold, detalle 12.5 px, chevron; todo el ítem es un botón que lleva a su pantalla. Pie: "Ver todas las tareas". | Nuevo `AttentionList`. Datos: tareas automáticas y manuales del día + avisos (M-02). |
| **Aviso** | `--radius-lg`, fondo y borde del estado, ícono 18 px + título semibold + texto. `role="alert"` si bloquea; `role="status"` si no. | Nuevo `Alert`. |
| **Bloqueo por rol** | Franja `surface-3` con candado: "Solo la administración puede…". | Nuevo `LockNote`. |
| **Tabla** | Contenedor `--radius-xl` (18 px), borde `border`. Encabezado `surface-2`, texto 12.5/600 **sin mayúsculas**. Filas 9–12 px de alto de relleno, hover `surface-2`. Avisos de fila debajo del nombre (ícono + texto del color del estado). Montos alineados a la derecha. | `RecordTable`: radio, encabezado en oración, hover. |
| **Campo** | `--radius-lg`, fondo `surface-2`, borde `border-input` (3:1, v1.4), alto 36–40 px. Error: borde y fondo rojos + mensaje con ícono debajo. Texto de ejemplo en `text-3` y cursiva (`opacity: 1`). **Buscador:** píldora con botón circular de búsqueda. | `TextInput`: radio, fondo, estado de error, variante `search`. |
| **Popover / tooltip de preferencias** | `--radius-xl` (20 px), `--shadow-strong`, ancho máx. 340 px. Se abre con un botón; **no** aparece solo. El botón lleva un punto rojo cuando hay algo para mirar. | `Dropdown` / `popup`: radio y sombra. |
| **Panel lateral** | Para detalles (ej. vencimientos de un producto si se abre en panel): `--radius-xl` del lado interno. | `SidePanel`: radio. |
| **Modal** | `--radius-xl` (24 px), relleno 22 px, acciones a la derecha (secundaria + primaria). | `Modal`: radio y relleno. |
| **Toast** | Fondo `text`, texto blanco, abajo al centro, 2,5 s. Confirma acciones ("Precio confirmado · se agregó a etiquetas a reimprimir"). | Nuevo `Toast`. |
| **Lista para tildar** | Filas con casilla 20 px (`accent-color: accent`), título, detalle y cantidad a la derecha; tachado al tildar. | Nuevo `CheckList` (pedidos, tareas). |
| **Calendario de vencimientos** | Grilla de 7 columnas desde el lunes; celdas `--radius-md` (12 px) `surface-2`; hoy con borde `ink` y fondo `accent-soft`; puntos de 6 px: rojo = vencimiento corto, amarillo = normal, azul = congelado; leyenda con los mismos puntos. | Nuevo `ExpiryCalendar`. |
| **Gráfico de barras** | Barras `accent-soft` con borde `accent`; la del día en `ink`; grilla `border`; ejes en `text-2`. Título y nota debajo ("ventas por fecha de venta, no por cobro"). | Nuevo `BarChart` simple (SVG). |
| **Estado vacío** | Ícono verde 28 px + título + una línea de qué va a aparecer y cuándo. | `EmptyState` (`.ui-empty-state`, G6, 18/11). `.ui-empty` sigue siendo el "Sin dato" de las celdas (`TextCell`). |
| **Celular: escáner** | Área oscura con marco y línea roja; botón primario "Escanear producto" de 48 px. | Nuevo (TP2: cámara real). |
| **Celular: cantidad** | Stepper píldora con botones de 40 px. | Nuevo `Stepper`. |
| **Celular: medios de pago** | Grilla 2 × 3 de botones de 56 px con subtítulo (Efectivo · calcula el vuelto, Transferencia · Mercado Pago, Débito/Crédito/QR · Payway, Más opciones). | Nuevo. |

## 6. Pantallas

| Pantalla | Orden y contenido | Captura |
|---|---|---|
| **Inicio (dueña)** | 1. Números del local (prioridad 2): **caja, cuentas y gastos → ventas → dinero a cobrar y a pagar**. 2. Qué pide atención. 3. Calendario de vencimientos + próximos 7 días. 4. Objetivos (prioridad 2). | `01-inicio-duena.png` |
| **Inicio (vendedora)** | Qué pide atención (sin precios a confirmar) → calendario. Sin números del local. | `01c-inicio-vendedora.png` |
| **Vender** | Buscador/lector arriba; tabla de renglones con avisos por renglón; a la derecha cliente (botón "Preferencias del cliente" con punto) y total con redondeo; botón primario "Cobrar $…". | `02-…`, `02b-…` |
| **Cobrar** | Tabla de medios; efectivo con "entregó" y vuelto; avisos; resumen con "Confirmar venta". Si cambió un precio: modal de revisión. | `03-…`, `03b-…`, `03c-…` |
| **Celular: vender / consultar precio** | Pestañas píldora; escáner; carrito con stepper; cobrar en 3 toques. | `04-…` |
| **Celular: recibir** | Proveedor, sugerencia de vincular pedido, tarjeta por producto con lote y fecha, error si falta la fecha. Sin "costo pendiente" para la vendedora (Agus, 19/11/2026, al cerrar P5: lo mantiene como lo dejó F2.2). | `05-…` |
| **Compras** | Tarjeta por proveedor con estado (llega al mínimo / no llega / programado); pedido como lista para tildar o texto para copiar. | `06-…` |
| **Vencimientos de un producto** | Etiquetas del producto; tabla de lotes con estado y acciones; tarjeta de promoción sugerida. | `07-…` |
| **Caja** | Selector Apertura / Cierre; tabla de efectivo esperado; contado; diferencia con motivo. | `08-…` |
| **Tareas** | Formulario para agregar; lista para tildar con etiquetas (automática, asignada, prioridad 2). | `09-tareas.png` |
| **Precios a confirmar** | Tabla con costo base, regla, sugerido, actual y acción; avisos de costo desactualizado y margen bajo; etiquetas a reimprimir. | `10-…` |

## 7. Estados

| Estado | Cómo se muestra |
|---|---|
| Vacío | Componente de estado vacío dentro de la tarjeta o la lista. Nunca una pantalla en blanco. |
| Cargando | Esqueleto (`ui-skeleton`) con la forma de la tarjeta; los montos no "saltan". |
| Advertencia | Aviso amarillo o nota de fila; la acción sigue disponible. |
| Error que bloquea | Campo en rojo + mensaje con ícono; botón de confirmar deshabilitado con una línea que explica qué falta. |
| Sin acceso | Estado vacío con candado: "No tenés acceso a esta sección" y por qué. La sección tampoco aparece en la barra. |
| Confirmación | Toast, o aviso verde dentro de la pantalla cuando hay datos para leer (vuelto, comprobante). |

## 8. Accesibilidad
- Contraste AA en texto sobre `surface`, sobre los fondos de aviso y sobre el degradé oscuro (texto blanco ≥ 80 % de opacidad).
- Foco visible en todos los controles: contorno verde de 2 px (v1.4; reemplaza al `--ring`).
- Todo se opera con teclado; el lector USB funciona como teclado en el buscador de la venta.
- Objetivos táctiles ≥ 44 px en el celular.
- Campos con etiqueta visible; errores anunciados con `role="alert"`.
- Respetar `prefers-reduced-motion`.

## 9. Textos
- Español rioplatense con **voseo** ("Escaneá", "Tildá", "Revisá").
- Moneda `es-AR` sin decimales salvo granel (`$ 4.737,50`); porcentajes con coma (`+9,1 %`).
- Fechas `dd/mm` en listas y `dd/mm/aaaa` en campos; días de la semana en minúscula dentro de oraciones.
- Botones con verbo y objeto ("Confirmar venta", "Marcar como enviado"). Los avisos dicen qué pasó y qué se puede hacer.

## 10. Qué no hacer
- No usar marca, textos ni íconos del sistema de referencia.
- No mostrar costos, márgenes, saldos ni números del local a la vendedora, ni en pantalla ni en las respuestas de la API.
- No usar color como única señal.
- No crear una segunda paleta para estados: usar `--color-tag-*`.
- No usar tema oscuro (decisión I-27).
- No más de una tarjeta destacada por grupo.

## 11. Para el TP2 (orden sugerido de adopción)
1. Tokens en `theme.css` (§3) y fondo (§3.5).
2. `Sidebar` (`tone="neutral"`, píldora activa, contadores) y encabezado de módulo.
3. `Button`, `Badge`, `TextInput`, `RecordTable`, `Modal`, `SidePanel` (radios y colores).
4. Componentes nuevos: `Card`, `KpiCard`, `AttentionList`, `Alert`, `SegmentedControl`, `CheckList`, `Toast`.
5. Pantallas en el orden de prioridad del TP1 (Inicio, Vender/Cobrar, Recibir, Vencimientos, Compras, Caja, Tareas, Precios).
6. Verificar contra el prototipo HTML (`07-interfaz/prototipo/indecia-prototipo.html`) y este documento. Las capturas de `07-interfaz/capturas/` no están en el repo (v1.4, Agus 21/11/2026).
