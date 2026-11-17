# OPS-04a · La API sirve la web compilada con el prefijo `/api` · Review

> Rama `tp2/ops-04a-servir-web`. Plan aprobado por Agus el 17/11/2026 con las dos recomendaciones (`plan.md`).
> Paso 1 del orden aprobado (D-135).

## Qué se hizo
- **Modo "servir la web"** (`apps/api/src/web.ts`): se activa con `WEB_DIST`.
  - **Al arrancar:** se arma la lista cerrada de los archivos de `dist`, solo con las extensiones conocidas y sin enlaces. Si falta la carpeta o `index.html`, la API no arranca.
  - **Qué se sirve:** solo lo que está en la lista. Una página que no existe (sin extensión) devuelve `index.html`; un archivo que no existe da 404.
  - **Caché:** `assets/` por un año, `immutable`; `index.html`, `no-cache`.
  - **Encabezados:** CSP estricta (`default-src 'self'`, sin `unsafe-inline`, `frame-ancestors 'none'`), `nosniff`, `no-referrer`, `Cross-Origin-Opener-Policy` y `Permissions-Policy`.
- **Prefijo `/api`** con `rewriteUrl`:
  - `/api/x` llega a la ruta `/x`, así que las rutas, los permisos y los tests no cambian;
  - cualquier otro camino va a la web, que nunca devuelve datos;
  - `/api/__web/...` da 404.
- **Autenticación:** solo la ruta de la web (GET y HEAD) se sirve sin sesión. Origin, CSRF, sesión y permiso por ruta siguen igual.
- **Sin `WEB_DIST`, todo queda como hoy:** desarrollo con Vite, tests y `verify`.
- **`apps/api/.env.example`:** una sección de producción, comentada y sin valores.
- **`dudas.md`:**
  - **Respuestas de Agus:** D-131 a D-136 y las de D-70 a D-77, que se suben con este PR por pedido de Agus.
  - **Propuestas nuevas:** D-137, y la nota "Pendiente de llevar al diseño" sobre `/api` en `06`.

## Desvíos y por qué
- **En `verify-procurement` no hay nada nuevo:** sin `WEB_DIST` no cambia nada. Los casos de la web van en `test/web.test.ts`, con un `dist` ficticio.
- **`rewriteUrl` está siempre presente y devuelve la misma URL sin `WEB_DIST`:** con la opción condicional, los tipos de Fastify no compilaban.

## Verificación (Node 24, datos ficticios)
- **typecheck y build:** pasan.
- **`npm test`:** la API, 175 pasan y 8 omitidos (los de MySQL); la web, 142 de 142.
- **`test/web.test.ts`** cubre:
  - el rewrite;
  - la lista cerrada;
  - la web sin sesión, con la CSP y la caché;
  - una página inexistente → `index.html`, y un archivo inexistente → 404;
  - `../`, `%2e%2e` y `README.md` → 404 o la web, nunca un archivo de afuera;
  - una ruta de la API sin `/api` → la web, sin datos (también con `/API`, `//api`, `/__web` explícito y `%2F`);
  - HEAD, OPTIONS y PUT;
  - `/api/health` público, 401 sin sesión, y login con cookie y datos con sesión;
  - que sin `WEB_DIST` todo queda igual.
- **Arranque compilado:** `npm run build` y `node dist/server.js` con `WEB_DIST`, contra el MySQL de prueba (`indecia_flow_ui_dev`), en `127.0.0.1:3002`.
- **Navegador**, en esa misma instancia:
  - la web compilada carga y la sesión funciona;
  - Tareas lee por `/api/tasks`;
  - crear una tarea (`POST /api/tasks`) da 201;
  - la consola queda sin errores, tampoco de CSP.
- **Los 5 `verify-*.mjs` y los tests de MySQL:** el resultado va en la descripción del PR.

## Revisión
- **`seguridad`: aprobado, sin bloqueantes.**
  - Sondeó 26 URLs con 4 métodos, incluido un junction de Windows dentro de `dist`.
  - **Corregido:**
    - la doble decodificación;
    - los encabezados COOP y `Permissions-Policy`;
    - los casos de regresión en el test.
  - **Para OPS-04b (D-136):** el límite del login por IP detrás de Tailscale Serve, verificado con Serve real, y si Serve agrega HSTS.
  - **Propuesta aparte (D-137):** `no-store` en todas las respuestas de `/api`.
- **`revisor`: sin bloqueantes en el código.**
  - **Corregido:**
    - `/api/__web` da 404;
    - el caso PUT en el test;
    - el orden de las columnas de D-131.
  - **Para OPS-04b (D-136):** exigir `WEB_DIST` con `NODE_ENV=production`.
  - **Para el diseño:** la nota de `/api` en `06`.
