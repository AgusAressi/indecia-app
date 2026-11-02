# Brief para Codex: UI estilo Twenty en `apps/web`

Fecha: 02/11/2026. Rama de trabajo: `ui-estilo-twenty` (creada desde `main` en `1165d27`, que ya incluye ABM y Compras/Gastos).

Este documento es la consigna completa. Leelo entero antes de tocar código. Trabajá **por etapas**, y al final de cada una **frená y reportá** (qué cambiaste, resultado de typecheck/tests, capturas si aplica). No avances a la etapa siguiente sin OK.

---

## 1. Objetivo

Darle a `apps/web` la estética minimalista de [Twenty CRM](https://github.com/twentyhq/twenty) (grises sutiles, bordes casi invisibles, tipografía chica y nítida, estilo Notion) mediante una biblioteca de componentes visuales propios, y aplicarla como piloto a:

1. La navegación lateral de toda la app (`src/main.tsx`).
2. La pantalla **Personas** (`src/People.tsx`): tabla, edición en panel lateral, menús de acción y filtro.

El resto de las pantallas (Products, Commerce, Treasury, Procurement, UserManagement) **no se migra** en este cambio: tienen que seguir viéndose y funcionando exactamente igual.

## 2. Reglas no negociables

- **No copiar código de Twenty.** Twenty es AGPLv3. Solo se toman **valores de diseño** (los tokens de la sección 4) y patrones visuales generales. Todos los componentes se escriben desde cero. No agregar dependencias de `twenty-ui` ni pegar archivos suyos.
- **No tocar el backend** (`apps/api`), ni el esquema Prisma, ni los endpoints. La UI consume lo que ya existe.
- **No hacer `git push`, ni tags, ni tocar ramas remotas.** Commits locales chicos, uno por etapa, con Conventional Commits (tipo en inglés, descripción en español). Ej: `feat(web): agrega tokens de diseño y Tailwind sin preflight`. Terminá cada mensaje con la línea de coautoría que corresponda a tu herramienta.
- **Cambios mínimos.** Nada de refactors, renombres ni "ya que estamos" fuera de lo pedido.
- **No hardcodear secretos.** No hay ninguno que necesites para esto.
- **Control de acceso intacto.** Los permisos se siguen derivando de `session.permissions` y `session.user.role`. La UI nueva no puede mostrar acciones que hoy están ocultas (ver sección 8.3).
- **Dependencias con versión exacta** (el repo fija versiones, sin `^` ni `~`). Solo se permiten las de la sección 5. Si creés que necesitás otra, frená y preguntá.
- Line endings LF.

## 3. Estado actual (leelo en el código para confirmar)

- `apps/web`: React 19.2, TypeScript 5.9 (`strict`, `noUnusedLocals`, `noUnusedParameters`), Vite 7.3. **No hay Tailwind, ni router, ni librería de íconos.**
- Estilos: CSS plano minificado, importado desde JS (`import './styles.css'` en `main.tsx`, y un CSS por pantalla). Identidad actual: verde `#31533b`, fondo `#f7f8f4`, títulos en Georgia.
- **Ojo:** `styles.css` tiene selectores globales por elemento (`input`, `select`, `label`, `button`, `table`, `th`, `td`, `h1`, `h2`, `main`). Afectan a cualquier componente nuevo (ver 5.2).
- Pantallas: People, Products, Commerce (Ventas y Cobros), Treasury (Cuentas y Caja), Procurement (Compras y proveedores, Gastos y pagos; se renderiza con `mode="purchases"` o `mode="expenses"` y requiere `procurement.manage`) y UserManagement. Módulos aún "En preparación": Reportes y Configuración.
- Navegación: `main.tsx` mantiene `section` en un `useState` y pinta botones `.nav-button` según permisos. Los botones se deshabilitan con `financialPending` (una pantalla financiera con operación en curso bloquea la navegación). Hay que conservar ese comportamiento.
- API: `src/api.ts` exporta `request<T>()` (fetch a `/api`, cookie de sesión, header `x-csrf-token` en mutaciones, timeout de 15 s, `AbortSignal`) y `errorMessage()` (traduce códigos de error a mensajes en español). **Toda llamada nueva pasa por `request`; no agregar axios.**
- `People.tsx`: búsqueda server-side (`GET /people?q=&page=&pageSize=25&kind=`), paginación server-side, el servidor ordena por nombre. Crear (`POST /people`), editar (`PATCH /people/:id`), cambiar estado (`PATCH /people/:id/status` con `reason` y `active`) y borrar (`DELETE /people/:id` con `reason`). El rol `SELLER` solo puede editar el email: no ve el filtro de perfil, ni "Crear persona", ni las acciones de estado o borrado.
- Tests: `node --test` con `tsx`, solo archivos `.ts` en `apps/web/test/`. No hay DOM de pruebas (ni jsdom ni Testing Library).

## 4. Tokens de diseño

Valores tomados de `packages/twenty-ui/src/theme/theme-light.css` (commit `6ca5dab`). Twenty los define en `display-p3`; acá están convertidos a sRGB hex. Usá estos nombres en `@theme`.

### 4.1 Grises y superficies

| Token | Hex | Uso |
|---|---|---|
| `gray-1` | `#FFFFFF` | Fondo primario (contenido, paneles) |
| `gray-2` | `#FCFCFC` | Fondo secundario (sidebar, header de tabla) |
| `gray-3` | `#F9F9F9` | Fondo de tag gris |
| `gray-4` | `#F1F1F1` | Fondo terciario, borde light |
| `gray-5` | `#EBEBEB` | Borde medium (bordes por defecto) |
| `gray-6` | `#D6D6D6` | Borde strong (inputs, hover de borde) |
| `gray-7` | `#CCCCCC` | |
| `gray-8` | `#B3B3B3` | Texto light (placeholder, deshabilitado) |
| `gray-9` | `#999999` | Texto terciario (labels, títulos de sección) |
| `gray-10` | `#838383` | |
| `gray-11` | `#666666` | Texto secundario (ítems de nav, celdas) |
| `gray-12` | `#333333` | Texto primario |

- Hover/active de ítems clickeables: `rgba(0,0,0,0.04)` (Twenty: `background-transparent-light`), con `transition: background 0.1s ease`.
- Hover más suave (filas de tabla): `rgba(0,0,0,0.02)`.
- Overlay del panel lateral: `rgba(0,0,0,0.07)` (Twenty: `overlay-tertiary`). Si se ve demasiado sutil para "fondo bloqueado", subir a `rgba(0,0,0,0.36)` (`overlay-secondary`) y reportarlo.

### 4.2 Acento (decisión: grises de Twenty + verde Indecia)

- `accent`: `#31533B` (verde Indecia actual). Botón primario, foco, ítem activo si hace falta reforzarlo.
- `accent-hover`: `#24432D`.
- `accent-soft`: `#EDF3E9` (fondos suaves de acento).
- Anillo de foco: `outline: 2px solid #31533B; outline-offset: 2px` en `:focus-visible`. No quitar el foco visible en ningún componente.

### 4.3 Colores de tags/badges (pastel)

| Color | Texto | Fondo |
|---|---|---|
| gray | `#666666` | `#F9F9F9` |
| green | `#00824D` | `#E6F6EB` |
| blue | `#3A5BC7` | `#EDF2FE` |
| purple | `#8145B5` | `#F7EDFD` |
| red | `#CE2C31` | `#FEEBEC` |
| orange | `#D14E00` | `#FFEFD6` |
| yellow | `#A06E00` | `#FFFAB8` |

### 4.4 Tipografía

- Familia: **Inter** en toda la UI nueva (decisión: se abandona Georgia en lo migrado). Self-hosted con `@fontsource-variable/inter`, **no** Google Fonts (evita mandar tráfico de usuarios a terceros).
- Base de Twenty: 13px. Escala relativa a 13px: `xxs` 0.625rem, `xs` 0.85rem (~11px), `sm` 0.92rem (~12px), `md` 1rem (13px), `lg` 1.23rem (16px), `xl` 1.54rem (20px), `xxl` 1.85rem (24px).
  - **No cambies el `font-size` del `:root`** (hoy es 15px y lo usan las pantallas viejas). Definí la escala en px fijos en `@theme` (11/12/13/16/20/24) para que no dependa del root.
- Pesos: 400 regular, 500 medium, 600 semibold.
- Interlineado: 1.5 en párrafos, 1.1 en elementos compactos (ítems, celdas).

### 4.5 Espaciado, radios, sombras, íconos

- Espaciado: múltiplos de 4px (el default de Tailwind ya sirve: `1` = 4px).
- Radios: `sm` 4px (tags, inputs chicos), `md` 8px (ítems de nav, dropdowns, paneles).
- Sombras:
  - `light`: `0 2px 4px rgba(0,0,0,0.04), 0 0 4px rgba(0,0,0,0.08)`.
  - `strong` (dropdowns): `2px 4px 16px rgba(0,0,0,0.16), 0 2px 4px rgba(0,0,0,0.08)`.
  - `super-heavy` (panel lateral): `0 0 8px rgba(0,0,0,0.16), 0 8px 64px -16px rgba(0,0,0,0.48), 0 24px 56px -16px rgba(0,0,0,0.08)`.
- Íconos: `lucide-react`, tamaño 16px (14px en contextos compactos), `strokeWidth` 1.6 (Twenty usa Tabler con trazo fino; Lucide por defecto es 2 y se ve más pesado).
- Duraciones de animación: rápida 150ms, normal 300ms.

### 4.6 Métricas de componentes (referencia visual de Twenty)

- Sidebar: ancho expandido ~220px, colapsado ~40px (solo íconos). Fondo `gray-2`, sin borde fuerte (a lo sumo `gray-4`).
- Ítem de nav: alto 28px, padding 4px 8px, radio 8px, gap 8px entre ícono y texto, 13px. Color `gray-11`. Hover y activo: fondo `rgba(0,0,0,0.04)`. Activo: texto `gray-12`, peso 500.
- Título de sección del sidebar: 11px, `gray-9`, peso 500, colapsable con chevron.
- Tabla: alto de fila ~32px, padding horizontal de celda 8px, bordes `gray-4`/`gray-5` de 1px, header fondo `gray-2` con texto `gray-9` 12px peso 500 e ícono del tipo de columna a la izquierda.
- Panel lateral: 500px de ancho (100% en mobile), fondo blanco, `shadow-super-heavy`, entra desde la derecha con transición de 300ms.
- Dropdown: fondo blanco, borde `gray-5` 1px, radio 8px, `shadow-strong`, padding 4px, ítems de 32px con radio 4px, texto 13px, ícono 16px.

## 5. Etapa 1: base de estilos

### 5.1 Dependencias (versiones exactas, las últimas estables al momento de instalar)

En `apps/web`:

- `tailwindcss` y `@tailwindcss/vite` (Tailwind v4).
- `lucide-react`.
- `@fontsource-variable/inter`.

Ninguna otra. Para combinar clases escribí un helper propio `cx(...clases)` en `src/ui/cx.ts` (filtra falsy y une con espacio); no agregues `clsx` ni `tailwind-merge`.

Reportá las versiones exactas instaladas.

### 5.2 Integración sin romper las pantallas viejas

Problema: el CSS actual no está en ninguna `@layer`. En la cascada, **los estilos sin capa ganan siempre a los que están en capa**, y Tailwind v4 pone todo en capas. Si no se resuelve, `input{min-height:46px}` o `label{margin:18px 0 8px}` van a pisar las utilidades de los componentes nuevos.

Hacelo así:

1. Crear `src/ui/theme.css`:
   ```css
   @layer theme, base, legacy, components, utilities;
   @import "tailwindcss/theme.css" layer(theme);
   @import "tailwindcss/utilities.css" layer(utilities);
   /* SIN preflight: no importar "tailwindcss/preflight.css" ni "tailwindcss" completo */
   @import "@fontsource-variable/inter";
   @import "../styles.css" layer(legacy);

   @theme {
     /* tokens de la sección 4 */
   }
   ```
2. En `main.tsx`, reemplazar `import './styles.css'` por `import './ui/theme.css'`.
3. Los CSS por pantalla (`people.css`, `products.css`, etc.) se importan desde cada `.tsx`, así que no quedan en capa. Envolvé su contenido en `@layer legacy { ... }` (dentro de un bloque `@layer` se pueden anidar `@media`). Es un cambio mecánico sin modificar reglas.
4. Agregar el plugin `@tailwindcss/vite` en `vite.config.ts`, sin tocar el proxy.

Por qué funciona: entre reglas `legacy` el orden y la especificidad son los mismos que hoy, así que las pantallas viejas no cambian. Las utilidades (`utilities`) quedan por encima de `legacy` y ganan sobre los selectores de elemento globales.

Igual, en los componentes nuevos **seteá explícitamente** `margin`, `min-height`, `padding`, `border`, `font-size` y `background` en `input`, `select`, `label`, `button`, `table`, `th` y `td`, para no depender de los defaults viejos.

### 5.3 Checkpoint de la etapa 1

- `npm run typecheck -w @indecia/web` y `npm run build -w @indecia/web` pasan.
- `npm test -w @indecia/web` pasa.
- Todas las pantallas actuales se ven **idénticas** a antes (capturas antes/después en escritorio 1280px y mobile 375px de Inicio, Personas y una pantalla financiera).
- Commit: `feat(web): agrega Tailwind sin preflight y tokens de diseño`.

## 6. Etapa 2: componentes visuales puros

Ubicación: `apps/web/src/ui/`. Reglas para **todos**:

- **Cero llamadas a la API, cero conocimiento de `Session` ni del dominio.** Solo props y callbacks. Esto es la separación UI/lógica que pide el proyecto.
- Tipado estricto, sin `any`. Props documentadas con JSDoc (en español).
- Componentes controlados cuando hay estado relevante para el padre (sort, filtro, abierto/cerrado), con estado interno solo para detalles visuales.
- Accesibles por teclado, con roles ARIA correctos y foco visible.
- Exportar todo desde `src/ui/index.ts`.

### 6.1 `Sidebar`

Archivos sugeridos: `Sidebar.tsx`, `SidebarItem.tsx`, `SidebarSection.tsx`.

```ts
export type SidebarItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Texto chico a la derecha, p. ej. "En preparación". */
  hint?: string;
  disabled?: boolean;
};
export type SidebarSection = {
  id: string;
  title?: string;
  items: SidebarItem[];
  /** Si es true, el título colapsa/expande la sección. */
  collapsible?: boolean;
};
export type SidebarProps = {
  brand: React.ReactNode;
  sections: SidebarSection[];
  activeId: string;
  onSelect: (id: string) => void;
  /** Pie con avatar, nombre y rol del usuario, más acciones. */
  user: { name: string; caption?: string; initials: string };
  userActions?: DropdownItem[];
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
};
```

- Expandido y colapsado (solo íconos, con `title` y `aria-label` en cada ítem). Animá el ancho con transición CSS de 150 a 300ms.
- Ítems como `<button>` con `aria-current="page"` en el activo. Respetar `disabled`.
- Avatar: círculo con iniciales, fondo `accent-soft`, texto `accent`. El pie abre un `Dropdown` con `userActions`.
- **Mobile (<768px):** el sidebar se oculta y aparece un botón hamburguesa en la barra superior que lo abre como drawer superpuesto (reusá el mecanismo de `SidePanel`, desde la izquierda). Al elegir un ítem, se cierra.
- Ítems "en preparación" (los módulos sin pantalla de `main.tsx`): mostralos deshabilitados con `hint`, como hoy.

### 6.2 `RecordTable`

Archivos sugeridos: `RecordTable.tsx`, `cells/TextCell.tsx`, `cells/EmailCell.tsx`, `cells/PhoneCell.tsx`, `cells/BadgeCell.tsx`, `Badge.tsx`, `tableState.ts`.

```ts
export type SortDirection = 'asc' | 'desc';
export type SortState<K extends string> = { key: K; direction: SortDirection } | null;

export type ColumnDef<Row, K extends string = string> = {
  key: K;
  header: string;
  icon?: LucideIcon;
  /** Ancho CSS opcional, p. ej. '180px'. */
  width?: string;
  sortable?: boolean;
  /** Render de la celda. Usar las celdas de ui/cells. */
  cell: (row: Row) => React.ReactNode;
  /** Valor para ordenar en cliente. Obligatorio si sortable y el sort es local. */
  sortValue?: (row: Row) => string | number | null;
};

export type RecordTableProps<Row, K extends string = string> = {
  columns: ColumnDef<Row, K>[];
  rows: Row[];
  getRowId: (row: Row) => string;
  sort?: SortState<K>;
  onSortChange?: (sort: SortState<K>) => void;
  onRowClick?: (row: Row) => void;
  /** Acciones por fila (se muestran en un Dropdown "⋯" al final). */
  rowActions?: (row: Row) => DropdownItem[];
  loading?: boolean;
  emptyMessage: string;
  caption: string; // accesible, oculto visualmente
};
```

- Header fondo `gray-2`, texto `gray-9`, ícono del tipo de columna. Header de columna ordenable: `<button>` con `aria-sort` en el `<th>` y flecha (`ArrowUp` o `ArrowDown`).
- Filas con hover `rgba(0,0,0,0.02)` y transición. Si hay `onRowClick`, la fila es clickeable y además accesible por teclado: el clic va en un botón dentro de la primera celda, no un `onClick` suelto en el `<tr>`.
- Celdas:
  - `TextCell`: truncado con ellipsis y `title`.
  - `EmailCell`: `mailto:` con ícono `Mail`, en `gray-11`.
  - `PhoneCell`: `tel:` con ícono `Phone`.
  - `BadgeCell`/`Badge`: `color` del set 4.3, 12px, radio 4px, padding 0 8px, alto 20px.
  - Valor vacío: `gray-8` con texto "Sin dato", configurable.
- Estado `loading`: filas skeleton (fondo `gray-4` animado), con `aria-busy`.
- Scroll horizontal en pantallas chicas, con header sticky.
- `tableState.ts`: funciones puras `sortRows(rows, columns, sort)`, `filterRows(rows, predicate)` y `nextSort(current, key)` (ciclo asc → desc → null). Son las que se testean.
- **Importante:** el sort y filtro en cliente solo valen para datos ya cargados completos. La tabla no decide eso: si el padre no pasa `onSortChange`, no hay sort.

### 6.3 `SidePanel` (slide-over)

```ts
export type SidePanelProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  side?: 'right' | 'left'; // left se usa para el drawer de nav en mobile
  width?: number; // default 500
  /** Si es true, Esc y clic en el overlay no cierran (p. ej. mientras guarda). */
  preventClose?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode; // botones fijos abajo
};
```

- Render con `createPortal` a `document.body`.
- `role="dialog"`, `aria-modal="true"`, `aria-labelledby` al título.
- **Foco:** al abrir va al primer campo enfocable (o al panel). Tab y Shift+Tab quedan atrapados dentro. Al cerrar vuelve al elemento que lo abrió.
- Esc cierra (salvo `preventClose`). Clic en el overlay cierra (salvo `preventClose`).
- Bloquea el scroll del `body` mientras está abierto y lo restaura al cerrar.
- Fondo inerte: aplicar el atributo `inert` al contenedor de la app (`#root > *` hermano del portal) mientras está abierto.
- Animación: `translateX(100%)` → `0` en 300ms, overlay con fade. Respetar `prefers-reduced-motion` (sin animación).
- Header con título (16px, 600), descripción (`gray-11`) y botón cerrar (`X`). Cuerpo con scroll propio. Footer sticky.

### 6.4 `Dropdown` / menús de acción

```ts
export type DropdownItem =
  | { kind?: 'item'; id: string; label: string; icon?: LucideIcon; onSelect: () => void; disabled?: boolean; danger?: boolean }
  | { kind: 'separator'; id: string };

export type DropdownProps = {
  /** Botón que abre el menú. Recibe props ARIA y ref que hay que aplicarle. */
  trigger: (props: DropdownTriggerProps) => React.ReactNode;
  items: DropdownItem[];
  align?: 'start' | 'end';
  /** Etiqueta accesible del menú. */
  label: string;
};
```

Más una variante de selección para filtros:

```ts
export type SelectDropdownProps<V extends string> = {
  label: string;
  value: V | null;
  options: { value: V; label: string; icon?: LucideIcon; color?: TagColor }[];
  onChange: (value: V | null) => void;
  /** Texto cuando value es null, p. ej. "Todos". */
  placeholder: string;
  clearable?: boolean;
};
```

- Implementación propia (decisión tomada; no Radix ni floating-ui). Render en portal. Posición calculada con `getBoundingClientRect()` del trigger: abre hacia abajo y, si no entra, hacia arriba. Recalcular en scroll y resize mientras está abierto.
- Patrón ARIA *menu button*: el trigger con `aria-haspopup="menu"`, `aria-expanded` y `aria-controls`. El menú con `role="menu"` e ítems `role="menuitem"`. En `SelectDropdown`, `role="listbox"` y `role="option"` con `aria-selected`.
- Teclado:
  - Enter, Espacio o flecha abajo abren y enfocan el primer ítem.
  - Las flechas navegan saltando separadores y deshabilitados. Home y End van al primero y al último.
  - Enter selecciona. Esc cierra y devuelve el foco al trigger. Tab cierra.
- Clic afuera cierra.
- Estilo de la sección 4.6. Ítem `danger` en rojo (`#CE2C31`).

### 6.5 Botones e inputs mínimos

Solo lo necesario para el piloto: `Button` (variantes `primary` con acento, `secondary` con borde `gray-5` y fondo blanco, `tertiary` sin borde, `danger`; tamaños `sm` 24px y `md` 32px), `TextInput` y `Checkbox`, con label asociado. Alto de input 32px, borde `gray-5`, foco con anillo de acento.

### 6.6 Checkpoint de la etapa 2

- Página de muestra **solo en desarrollo**: `src/ui/Playground.tsx`, accesible con `?ui-playground` en la URL **solo si `import.meta.env.DEV`**. Debe mostrar cada componente con datos mock. No tiene que quedar alcanzable en el build de producción.
- Tests en `apps/web/test/ui-table-state.test.ts` para `sortRows`, `nextSort` y `filterRows` (incluye `null`, strings con acentos ordenados con `localeCompare('es-AR')` e igualdad estable).
- typecheck, build y test pasan.
- Commit: `feat(web): agrega componentes de UI base (sidebar, tabla, panel, dropdown)`.

## 7. Etapa 3: patrón de conexión a la API

Separación en tres capas para cada pantalla:

```
src/features/people/
  peopleApi.ts        // funciones tipadas que llaman a request(); sin React
  usePeople.ts        // hook de lectura: estado de carga, error, datos, recarga
  usePersonActions.ts // hook de mutaciones: guardar, cambiar estado, borrar
  peopleColumns.tsx   // ColumnDef<PersonSummary> (mapeo dominio → celdas visuales)
  PersonForm.tsx      // formulario controlado (vista pura)
src/People.tsx        // contenedor: une hooks + componentes de src/ui
```

### 7.1 `peopleApi.ts`

```ts
export type PeopleQuery = { q: string; page: number; pageSize: number; kind?: 'customer' | 'supplier' };
export function listPeople(query: PeopleQuery, signal?: AbortSignal): Promise<PeopleResult>;
export function createPerson(input: CreatePersonInput, csrfToken: string): Promise<void>;
export function updatePerson(id: string, input: UpdatePersonInput, csrfToken: string): Promise<void>;
export function setPersonStatus(id: string, active: boolean, reason: string, csrfToken: string): Promise<void>;
export function deletePerson(id: string, reason: string, csrfToken: string): Promise<void>;
```

- Moverles exactamente las URLs, métodos y cuerpos que hoy están en `People.tsx` (incluido `encodeURIComponent` en los IDs y el cuerpo reducido `{ email }` para SELLER). **No cambiar el contrato.**
- Validación explícita: no llamar con `id` vacío (`if (!id) throw ...`). No usar chequeos falsy sobre valores que pueden ser legítimos.
- `kind` solo se envía si no es SELLER (igual que hoy).
- Mover los tipos `PersonSummary` y `PeopleResult` acá. Mantener el `export type PersonSummary` desde `People.tsx` (re-export) si otro archivo lo importa; verificá con grep.

### 7.2 `usePeople`

```ts
export function usePeople(params: { query: PeopleQuery; onExpired: (e: unknown) => void }): {
  data: PeopleResult | null;
  loading: boolean;
  error: string; // ya traducido con errorMessage()
  reload: () => void;
};
```

- Un `AbortController` por request, que aborta en cleanup (igual que hoy). Ignorar resultados de requests abortados.
- `onExpired` guardado en ref (igual que hoy) para no re-disparar el efecto.
- Si `page` queda fuera de rango después de una carga, exponerlo (`lastPage`) para que el contenedor corrija la página. Hoy se hace con `setPage(lastPage)`.

### 7.3 `usePersonActions`

```ts
export function usePersonActions(params: { csrfToken: string; seller: boolean; onExpired: (e: unknown) => void; onDone: (notice: string) => void }): {
  saving: boolean;
  error: string;
  save: (target: { mode: 'create' } | { mode: 'edit'; id: string }, values: PersonFormValues) => Promise<boolean>;
  changeStatus: (person: PersonSummary, reason: string) => Promise<boolean>;
  remove: (person: PersonSummary, reason: string) => Promise<boolean>;
};
```

- Protección contra doble envío: si `saving` es `true`, no disparar otra mutación.
- Mensajes de éxito iguales a los actuales ("Persona guardada.", "Estado de persona actualizado.").

### 7.4 Documentar el patrón

Agregá `apps/web/src/ui/README.md` (corto) explicando las tres capas, con el ejemplo de Personas, para replicarlo en las otras pantallas más adelante.

## 8. Etapa 4: piloto

### 8.1 Navegación (`main.tsx`)

- Reemplazar el `<aside className="sidebar">` por `<Sidebar>`, manteniendo:
  - Mismos ítems, mismo orden, **mismas condiciones de permiso**.
  - `disabled={financialPending}` en todos los ítems.
  - Los módulos "En preparación" deshabilitados con hint.
- Íconos sugeridos (lucide): Inicio `House`, Usuarios y accesos `ShieldCheck`, Personas `Users`, Productos y stock `Package`, Cuentas `Landmark`, Caja y turnos `Wallet`, Ventas `ShoppingCart`, Cobros `HandCoins`, Compras `Truck`, Gastos `Receipt`, Reportes `ChartColumn`, Configuración `Settings`. Si alguno no existe en la versión instalada, elegí el más cercano y reportalo.
- Secciones: "Operación" (Ventas, Cobros, Caja y turnos), "Compras y gastos" (Compras y proveedores, Gastos y pagos), "Datos" (Personas, Productos y stock, Cuentas), "Administración" (Usuarios y accesos) y "Próximamente" (Reportes y Configuración, colapsable). Una sección sin ítems visibles para el usuario no se muestra. Inicio va arriba, sin sección.
- Pie de usuario: iniciales de `session.user.login`, rol con `roleNames`. Acciones: "Cambiar contraseña" y "Salir" (mismo comportamiento y mismos `disabled` que los botones actuales de la topbar). La topbar puede simplificarse, pero sin perder esas acciones en mobile.
- Estado colapsado del sidebar en `localStorage` (envuelto en try/catch; si falla, expandido).
- El login, la pantalla de carga y "Volvamos a conectar" **no se tocan**.
- Las pantallas no migradas siguen renderizándose dentro del área de contenido con su CSS legacy.

### 8.2 Personas (`People.tsx`)

- Encabezado de página con estilo nuevo: título 20px/600 Inter, descripción `gray-11`. Mismo texto que hoy según rol.
- Barra de herramientas sobre la tabla:
  - Input de búsqueda con ícono `Search` (submit con Enter, como hoy).
  - `SelectDropdown` "Perfil" (Todos/Clientes/Proveedores), **solo si no es SELLER**.
  - Botón "Actualizar" (`RefreshCw`) y botón primario "Crear persona" (**solo si no es SELLER**).
- `RecordTable` con columnas:
  - Nombre (`TextCell` + badge gris "Inactivo" si `!active`).
  - Perfil (`Badge`: Cliente azul, Proveedor violeta, Cliente y proveedor en ambos badges, Sin perfil gris).
  - Documento, Teléfono (`PhoneCell`) y Email (`EmailCell`).
  - Acciones (`rowActions`): no SELLER → "Editar", "Deshabilitar"/"Reactivar" y separador más "Borrar" (`danger`). SELLER → solo "Editar email".
- **Sin sort en la tabla de Personas:** la paginación es server-side y el servidor ordena por nombre. Ordenar en cliente solo reordenaría 25 filas y sería engañoso. Agregar sort al servidor queda fuera de este cambio.
- Clic en fila → abre edición (mismo permiso que "Editar").
- Paginación debajo: "Anterior / Página X de Y / Siguiente" con estilo nuevo, misma lógica. Contador "N personas encontradas".
- **Crear y editar** en `SidePanel` con `PersonForm`. Mismos campos, `maxLength`, `required` y textos de ayuda que hoy. SELLER solo ve Email. `preventClose` mientras `saving`.
- **Deshabilitar, reactivar y borrar** en `SidePanel` (más angosto, 400px) con el texto explicativo actual y el campo "Motivo" (`required`, `minLength` 3, `maxLength` 255).
- Mensajes `error` (`role="alert"`) y `notice` (`role="status"`) visibles con estilo nuevo. Los de mutaciones se muestran dentro del panel.
- Eliminar de `people.css` lo que quede sin uso (o el archivo entero si no queda nada).

### 8.3 Comportamiento que NO puede cambiar

- Endpoints, métodos, cuerpos y headers (CSRF) idénticos.
- Restricciones de SELLER idénticas (ver sección 3).
- Una respuesta 401 sigue llamando a `onExpired` y vuelve al login.
- Búsqueda: `trim()`, `maxLength` 100, vuelve a página 1. Cambiar el filtro vuelve a página 1.
- La navegación sigue bloqueada mientras `financialPending`.

### 8.4 Checkpoint de la etapa 4

- typecheck, build y test pasan.
- Prueba manual con la API local (`npm run dev` desde la raíz) con un usuario ADMIN y uno SELLER:
  1. Listar, buscar, filtrar por perfil y paginar.
  2. Crear, editar, deshabilitar, reactivar y borrar (con motivo).
  3. SELLER: solo ve y edita el email.
  4. Teclado: abrir el menú de fila con Enter, navegar con flechas, abrir el panel, Tab atrapado, Esc cierra y el foco vuelve a la fila.
  5. Mobile 375px: drawer de navegación, tabla con scroll horizontal, panel a pantalla completa.
  6. Las otras pantallas (Productos, Ventas, Caja, Compras, Gastos) se ven como antes dentro del layout nuevo.
- Capturas de escritorio y mobile de Personas (lista, panel de edición, menú abierto) y del sidebar expandido y colapsado.
- Commit: `feat(personas): migra la pantalla al nuevo sistema de UI`, más uno separado para el sidebar: `feat(web): reemplaza la navegación lateral por el Sidebar nuevo`.

## 9. Fuera de alcance

- Migrar Products, Commerce, Treasury, Procurement o UserManagement.
- Modo oscuro (los tokens quedan preparados, pero no se implementa).
- Router o URLs por sección.
- Cambios de backend (sort server-side, nuevos filtros, etc.).
- Tests de componentes con DOM (requeriría sumar jsdom o Testing Library: proponerlo, no hacerlo).

## 10. Entregable final

Al terminar la etapa 4, dejar en `docs/changes/2026-11-ui-estilo-twenty/review.md`:

- Resumen de lo hecho por etapa y lista de commits.
- Versiones exactas de dependencias agregadas.
- Resultado de typecheck, build y test.
- Desvíos respecto de este brief y por qué.
- Pendientes y riesgos conocidos (por ejemplo, contraste del overlay o accesibilidad no verificada con lector de pantalla).
