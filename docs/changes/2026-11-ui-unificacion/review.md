# Unificación de módulos

## Alcance acordado

Continuación visual del piloto Twenty, solicitada el 2 de noviembre de 2026. Esta solicitud amplía el alcance del brief anterior a todos los módulos de `apps/web`.

- Fondo blanco, Inter, encabezados, controles y tablas con un tratamiento común.
- Navegación con el verde de Indecia. Identidad y acciones de cuenta en el pie de la navegación; se retiran la cabecera duplicada y el footer de página.
- Personas, Productos, Cuentas y Usuarios comienzan con el listado y acciones superiores. Altas y edición usan modales centrados, a pantalla completa en móvil. Se conservan los campos y restricciones propios de cada operación.
- Por confirmación expresa del usuario, Ventas, Cobros, Caja, Compras y Gastos conservan sus formularios visibles y sus circuitos actuales.

## Implementación

`Modal` reutiliza el control de foco, portal, inert y prevención de cierre de `SidePanel`. `ModuleHeader` ordena título, descripción y acciones. `modules.css` aplica los estilos al espacio autenticado y sus modales. Sidebar incorpora un tono verde opcional, también en móvil.

Se trasladaron los formularios existentes de Productos y Cuentas a modales, incluidas las confirmaciones auxiliares. Usuarios comparte un formulario de alta/edición y conserva la contraseña exclusivamente en el alta y el motivo de auditoría en la edición. Personas conserva su formulario y hooks, cambiando la presentación del diálogo.

No se agregaron dependencias ni se modificaron API, Prisma, endpoints o código de Commerce/Procurement. La comparación de AST contra el commit anterior confirmó intactas las 18 llamadas `request` de Productos (4), Treasury (10) y Usuarios (4), incluidos cuerpos, métodos y CSRF. Se conservan permisos, restricciones SELLER, onExpired, idempotencia y financialPending. Los modales de Cuentas muestran el reintento de una operación incierta dentro del diálogo y no permiten cerrarlo mientras está bloqueada.

## Verificación

- `npm run typecheck -w @indecia/web`: correcto.
- `npm run build -w @indecia/web`: correcto.
- `npm test -w @indecia/web`: falla antes de ejecutar la suite porque Node 22.14.0 no reconoce el flag existente `--test-isolation=none`.
- `node --import tsx --test apps/web/test/*.test.ts`: 13 pruebas aprobadas, 0 fallos.
- `git diff --check`: sin errores.

En navegador local, con la sesión SUPERADMIN disponible: listado inicial y apertura/cancelación de alta/edición de Productos, Usuarios y Cuentas; alta de Personas; formularios visibles en los cinco módulos operativos. Se comprobaron fondo blanco, Inter, ausencia de topbar/footer, menú verde en escritorio y móvil, foco atrapado con Tab/Shift+Tab, cierre con Escape y restauración del foco. Modal móvil comprobado a 375 × 812; escritorio a 1110 × 668 y 1280 × 900. No se guardaron registros ni se ejecutaron operaciones financieras o cambios de acceso durante esta revisión.

Las sesiones ADMIN y SELLER siguen pendientes de prueba manual por falta de credenciales, ya informada por el usuario. No se cambiaron contraseñas. La revisión estática de sus condiciones sigue aplicando; no equivale a una prueba autenticada de esos roles.

## Evidencia

Capturas locales en `C:/Users/<usuario>/.codex/visualizations/2026/11/02/01a19d08-2daf-7cb0-bca8-8c63b57ecbb1/`:

- `unificacion-personas-listado.jpg`
- `unificacion-persona-modal.jpg`
- `unificacion-persona-mobile.jpg`
- `unificacion-producto-modal.jpg`
- `unificacion-ventas.jpg`
- `unificacion-compras.jpg`

No se copió código de Twenty ni de Loguisoft. Las capturas aportadas se usaron como referencia de distribución.
