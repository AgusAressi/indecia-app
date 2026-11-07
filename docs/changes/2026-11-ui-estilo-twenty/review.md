# Review: UI estilo Twenty

Fecha: 02/11/2026. Rama: `ui-estilo-twenty`. Base verificada: `f6eef23`.

La implementación de las cuatro etapas está terminada. El checkpoint final es
parcial: falta la prueba manual con ADMIN y SELLER y ejecutar el script npm de
tests con un runtime que admita su opción existente. El usuario confirmó que
no recuerda las contraseñas de esos dos roles; las pruebas reales se hicieron
con la sesión SUPERADMIN disponible.

## Etapas y commits locales

| Etapa | Commit | Resultado |
| --- | --- | --- |
| 1 | `2755729` — `feat(web): agrega Tailwind sin preflight y tokens de diseño` | Tokens del brief, Inter local, Tailwind v4 sin preflight, CSS existente en legacy y helper cx. |
| 2 | `ceb9a57` — `feat(web): agrega componentes de UI base (sidebar, tabla, panel, dropdown)` | Componentes propios, controles accesibles, celdas, funciones puras y playground solo DEV. |
| 3 | `572577b` — `refactor(personas): separa acceso a la API, hooks y formulario` | API tipada, lectura cancelable, mutaciones, formulario controlado y documentación del patrón. |
| 4, navegación | `802f5d1` — `feat(web): reemplaza la navegación lateral por el Sidebar nuevo` | Grupos por permiso, colapso persistido, drawer mobile, pie de usuario y bloqueo financiero conservado. |
| 4, Personas | Commit que contiene este review — `feat(personas): migra la pantalla al nuevo sistema de UI` | RecordTable sin sort, filtro, celdas y acciones de fila; formularios y motivos en SidePanel. |

Todos son commits locales con coautoría. No se hicieron fetch, push ni tags.
No se copió código de Twenty: los componentes se escribieron desde cero usando
los valores del brief. No se modificaron apps/api, Prisma ni endpoints.

## Dependencias exactas

| Dependencia | Versión | Ubicación |
| --- | --- | --- |
| tailwindcss | 4.3.3 | devDependency de apps/web |
| @tailwindcss/vite | 4.3.3 | devDependency de apps/web |
| lucide-react | 1.66.0 | dependency de apps/web |
| @fontsource-variable/inter | 5.3.0 | dependency de apps/web |

Se consultó npm y se habilitó su acceso con autorización del usuario. No se
agregaron otras dependencias directas. Las etapas 2–4 no agregaron dependencias.
Los íconos sugeridos por el brief están disponibles; no hubo sustituciones.

## Verificaciones

Runtime disponible: Node 22.14.0.

| Comando | Resultado final |
| --- | --- |
| `npm run typecheck -w @indecia/web` | Pasa, salida 0. |
| `npm run build -w @indecia/web` | Pasa, salida 0: 2093 módulos; build en 26.49 s. JS 365.17 kB, gzip 106.91 kB; CSS 37.77 kB, gzip 8.49 kB. |
| `npm test -w @indecia/web` | Falla: `node: bad option: --test-isolation=none`. npm informa salida 1; el script ya existía y se conservó. |
| `node --import tsx --test apps/web/test/*.test.ts` | 13 tests, 13 aprobados, 0 fallos. |
| `git diff --check` y finales de línea | Sin errores; archivos nuevos y modificados con LF. |

Los tests cubren transporte común y errores, contratos de Personas, CSRF,
cookie, IDs escapados y vacíos, cuerpo de edición solo-email, estado false,
401 y cancelación. También cubren sort estable con acentos es-AR, null al
final en ambas direcciones, ciclo asc/desc/null y filtrado sin mutaciones.

Se comprobó que el playground y sus datos de muestra no entran al build de
producción. El acceso requiere `import.meta.env.DEV` y `?ui-playground`.

### Pruebas con API local y SUPERADMIN

- Listado, búsqueda con espacios, paginación y recarga.
- Búsqueda y cambio de perfil vuelven a página 1; filtros de proveedores y
  resultado vacío comprobados. Personas no tiene controles de sort.
- Creación, edición de email/teléfono, deshabilitación, reactivación y borrado
  con motivo del registro aislado `ZZ Prueba UI Etapa4 20261102`.
- Nombre obligatorio, límites de campos y minLength 3 del motivo conservados.
  Un motivo inválido devolvió el error dentro del panel.
- El registro de prueba se borró con autorización específica del usuario y ya
  no aparece. El listado volvió a 285 personas; se conservan las referencias
  históricas conforme al comportamiento existente del backend.
- Menú con Enter, flechas y Home; edición desde menú y botón de fila; Tab y
  Shift+Tab atrapados; Esc cierra y restaura el foco al trigger de la fila.
  Fondo inert y scroll del body bloqueado/restaurado comprobados.
- Mobile 375 px: drawer, cierre al seleccionar, acceso a cambiar contraseña
  desde el pie, tabla con scroll horizontal y panel de ancho completo.
  No se enviaron cambios de contraseña ni operaciones financieras.
- Sidebar expandido/colapsado y persistencia tras recargar comprobados.

La estructura de render de las pantallas y sus condiciones de permiso,
onPendingChange, Login y PasswordForm se compararon con el código anterior y
permanecen intactos. Los ítems y acciones de usuario conservan disabled con
financialPending. El guard de selección también rechaza navegar mientras
esa bandera está activa. No se indujo una operación financiera pendiente
para probarlo dinámicamente.

### Pantallas legacy

Se sirvió una copia temporal de apps/web del commit f6eef23 en el puerto 5174,
sin checkout, sin cambiar de rama y usando la API local solo para lectura.
La copia y su servidor se retiraron al terminar.

Se compararon 16 propiedades CSS de hasta nueve selectores de contenido
(main, h1, panel, input, label, botón primario, tabla y celdas): tipografía,
colores, bordes, radios, paddings, márgenes y min-height. Con ambos viewports
efectivamente alineados dieron igualdad:

- A 1280 px: Productos, Ventas, Caja y turnos, Compras y proveedores, Gastos y
  pagos, Cuentas, Cobros y Usuarios y accesos.
- A 375 px: Gastos y pagos.

Las capturas muestran esas pantallas con su estilo legacy dentro del nuevo
layout. Esta comparación no es una prueba automatizada de igualdad de cada
píxel: el ancho y la posición del contenido cambian con el sidebar nuevo.
No se modificaron sus componentes ni sus reglas CSS durante la Etapa 4.

## Capturas y evidencia local

Directorio de artefactos de esta sesión:

`C:/Users/<usuario>/.codex/visualizations/2026/11/02/01a19d08-2daf-7cb0-bca8-8c63b57ecbb1/`

| Evidencia | Archivo |
| --- | --- |
| Personas, lista de escritorio | etapa4-personas-lista-escritorio.jpg |
| Personas, menú de escritorio | etapa4-personas-menu-escritorio.jpg |
| Personas, edición de escritorio | etapa4-personas-panel-escritorio.jpg |
| Personas, lista mobile | etapa4-personas-lista-mobile.jpg |
| Personas, menú mobile | etapa4-personas-menu-mobile.jpg |
| Personas, edición mobile | etapa4-personas-panel-mobile.jpg |
| Sidebar expandido | etapa4-sidebar-expandido.jpg |
| Sidebar colapsado | etapa4-sidebar-colapsado.jpg |
| Drawer mobile | etapa4-sidebar-drawer-mobile.jpg |
| Comparación de estilos legacy | etapa4-comparacion-legacy.json |
| Referencias antes/después de Productos, Ventas, Caja, Compras y Gastos | etapa4-*-legacy-antes.jpg y etapa4-*-legacy-despues.jpg |
| Gastos antes/después a 375 px | etapa4-gastos-mobile-antes.jpg y etapa4-gastos-mobile-despues.jpg |

Las capturas del registro de prueba se tomaron antes de retirarlo. Los
artefactos quedan fuera del repositorio.

## Decisiones, desvíos y pendientes

- El usuario resolvió las contradicciones de la sección 8: se usa el orden de
  grupos detallado en 8.1 y dos commits en la Etapa 4, como pide 8.4.
- Se confirmó con el usuario que sortRows deja null siempre al final.
- Se conservaron las acciones de contraseña y salida en la topbar legacy,
  además del pie nuevo; siguen disponibles en mobile.
- La Etapa 3 se conectó inicialmente al HTML legacy y preparó las columnas;
  la migración visual se activó recién en la Etapa 4.
- El checkpoint de la Etapa 1 no contó con las capturas antes/después: el
  navegador integrado no accedía al servidor dentro del sandbox. Después se
  levantó fuera del sandbox y se pudo verificar la UI. La comparación final
  legacy descrita arriba no sustituye retroactivamente todas las capturas
  exigidas por 5.3.
- Falta la prueba manual específica con ADMIN y SELLER por falta de sus
  credenciales. Las restricciones de SELLER se revisaron en el contenedor,
  formulario y hooks; esto no se presenta como prueba end-to-end con ese rol.
- Falta ejecutar el comando npm de tests en un runtime compatible con su flag.
  Se reporta por separado la corrida alternativa de 13 tests aprobados.
- El overlay conserva rgba(0,0,0,0.07). Teclado, foco e inert se comprobaron;
  no se verificó con lector de pantalla ni con una preferencia real de reduced
  motion, aunque el CSS incluye la regla para desactivar animaciones.
- No hay tests con DOM ni dependencias de testing nuevas. La revisión visual
  y los ajustes de preferencia del usuario quedan para su revisión final.

La app local queda disponible en http://127.0.0.1:5173/ y la API en el puerto
3001. Para estabilizar esta sesión la API se ejecuta sin watch; no se cambió
su script ni sus archivos.
