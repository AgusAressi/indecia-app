# Patrón de conexión de pantallas

La pantalla se divide en tres capas:

1. **API tipada** (`features/people/peopleApi.ts`): URLs, métodos y cuerpos a través
   de `request()` de `src/api.ts`. No importa React. Conserva cookies, CSRF,
   timeout, cancelación y errores HTTP del cliente común.
2. **Hooks de estado** (`usePeople.ts`, `usePersonActions.ts`): lectura cancelable,
   carga, errores traducidos, recarga y mutaciones con bloqueo de doble envío.
   El contenedor recibe `lastPage` para corregir páginas fuera de rango y pasa
   `onExpired` para conservar el tratamiento de 401.
3. **Vista y contenedor**: `People.tsx` deriva permisos de la sesión y une los hooks
   con el formulario controlado `PersonForm` y las columnas `peopleColumns`.
   `src/ui/` solo recibe props y callbacks: no conoce sesiones ni hace requests.

Para otra pantalla, crear primero su API y hooks en `src/features/`, y adaptar sus
datos a los componentes visuales. Los filtros y la paginación del servidor se
resuelven en el contenedor; nunca ordenar una página aislada con `sortRows`.

Personas omite `kind` para SELLER. Con ese rol (F3.1) el alta es solo de un cliente, y al editar
manda solo el teléfono o el correo que se escribieron (vacío = no cambiar), porque no recibe los actuales.
Las reglas de qué campos lleva el formulario están en `features/people/customers.ts`. Los callbacks de éxito conservan los mensajes existentes y recargan
la lectura. Los hooks exponen `clearError()` para limpiar errores al abrir o
cancelar operaciones sin mezclar el estado visual con la capa de red.

Personas usa `RecordTable` sin `onSortChange`, y `SidePanel` con `PersonForm`
para crear o editar. Los permisos se resuelven antes de armar los menús de fila;
la biblioteca visual no conoce los roles.

## Alert

`Alert` es el aviso de `DESIGN.md` (fila "Aviso"). Tiene radio `--radius-lg`, fondo y borde del estado, ícono de 18 px y
título en semibold. El texto va en gris oscuro, para contraste AA sobre cualquier fondo.

- `tone`: `info` (por defecto), `warning`, `danger` o `success`. Siempre lleva ícono: el estado nunca se comunica solo
  con color. `icon` permite cambiarlo.
- `blocking`: `true` usa `role="alert"` (el aviso bloquea la tarea); `false` usa `role="status"`. Por defecto, solo
  `danger` bloquea.
- `title`, `children` (el texto: qué pasó y qué se puede hacer) y `actions` (botones). En pantallas táctiles o
  angostas, los botones de `actions` miden al menos 44 px.

```tsx
<Alert tone="danger" blocking title="Quedó una confirmación sin respuesta"
  actions={<><Button variant="primary" onClick={retry}>Reintentar la misma confirmación</Button><Button onClick={discard}>Descartar</Button></>}>
  <p>No sabemos si se registró.</p>
</Alert>
```

Como el resto de `src/ui/`, no conoce sesiones ni reglas de negocio: la pantalla decide el texto y las acciones.

## Card, KpiCard, LockNote y EmptyState (G6)

Son los componentes de DESIGN.md §5. No tienen estado ni reglas de negocio.

- **`Card`:** tarjeta con título, descripción y acciones opcionales.
  - `headingLevel` elige `h2` (por defecto, debajo del `h1` del módulo) o `h3` (dentro de una sección que ya tiene `h2`).
  - `as="section"` la anuncia como región. Por defecto es un `div`, para que una pantalla con muchas tarjetas no se
    llene de regiones.
- **`KpiCard`:** tarjeta de número.
  - Recibe el valor ya formateado.
  - `variant="hero"` es la destacada: **una sola por grupo** (DESIGN.md §10).
  - `onOpen` muestra el botón circular para ir al detalle. Por ahora no hay `href`: la navegación de la app es por estado,
    no por URL.
  - **No decide quién ve el número:** la vendedora no recibe números del local, y eso lo controla el servidor
    (RN-COM-04).
- **`LockNote`:** franja con candado ("Solo la administración puede…"). Es solo aviso: el permiso lo controla el servidor.
- **`EmptyState`:** ícono verde de 28 px, título y una línea de qué va a aparecer y cuándo. Para "Sin acceso", la
  pantalla pasa el candado como `icon`.

## AttentionList, CheckList y SegmentedControl (G7)

Son controlados por la pantalla y no tienen estado de negocio.

- **`AttentionList`:** el bloque "Qué pide atención".
  - **La pantalla decide qué pendientes pasa según el rol:** por ejemplo, la vendedora no ve precios a confirmar.
  - Cada `item` lleva `icon`, `tone` (`warning`, `danger`, `info`, `pending`, `success` o `neutral`, con los colores
    `tag-*`), `title` y `detail`.
  - `onOpen` hace que el renglón sea un botón que lleva a su pantalla. Sin `onOpen`, no es clicable y no muestra
    chevron.
  - `onViewAll` agrega el pie "Ver todas las tareas".
  - `emptyText` es el texto de la lista vacía.
- **`CheckList`:** lista para tildar.
  - `label` es obligatorio: es el nombre de la lista.
  - `checked` viene del padre, y `onToggle(id, checked)` solo avisa: no guarda ni confirma nada.
  - `detail` y `trailing` son texto, porque van dentro de la etiqueta de la casilla y no pueden llevar botones ni
    enlaces.
- **`SegmentedControl`:** selector segmentado con semántica de grupo de radios.
  - Tab entra a la opción elegida; las flechas, Inicio y Fin cambian la opción, salteando las deshabilitadas.
  - Se espera que `onChange` acepte el cambio: con el teclado, el foco ya pasa a la opción nueva.
  - La lógica de teclado es `segmentKeyTarget` (`segmented.ts`), una función pura con su test en
    `test/ui-segmented.test.ts`.
