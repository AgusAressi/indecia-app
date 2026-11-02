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

Personas omite `kind` para SELLER y sus mutaciones solo envían `{ email }` al editar
con ese rol. Los callbacks de éxito conservan los mensajes existentes y recargan
la lectura. Los hooks exponen `clearError()` para limpiar errores al abrir o
cancelar operaciones sin mezclar el estado visual con la capa de red.

Personas usa `RecordTable` sin `onSortChange`, y `SidePanel` con `PersonForm`
para crear o editar. Los permisos se resuelven antes de armar los menús de fila;
la biblioteca visual no conoce los roles.
