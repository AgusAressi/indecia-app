# OPS-04a · La API sirve la web compilada con el prefijo `/api` · Plan

> Estado: **aprobado por Agus el 17/11/2026** con las dos recomendaciones (sin dependencia nueva, con la lista cerrada de `dist`; una página inexistente devuelve `index.html`). Paso 1 del orden aprobado (D-135). Rama `tp2/ops-04a-servir-web`,
> desde `main` (`8f24de9`). Carril normal: toca la autenticación (qué rutas son públicas), así que revisan `revisor` y
> `seguridad`.

## Para qué
- **Qué pide el diseño:** `06` §2 dice "API y frontend compilado servidos desde el mismo proceso".
- **Qué pasa hoy:** solo en desarrollo Vite le pasa `/api/...` a la API y le saca el prefijo. En producción no hay quién sirva la web.
- **Qué destraba:** la primera instalación (OPS-04b), detrás de Tailscale Serve, que publica `https://<pc>.<tailnet>.ts.net` → `127.0.0.1:3001`.

## Cómo (cambio mínimo, sin tocar las rutas)
1. **Modo "servir la web":** se activa solo si está la variable `WEB_DIST`, la carpeta de `apps/web/dist`.
   - **Sin `WEB_DIST`,** todo queda como hoy: desarrollo con Vite, tests y `verify-*.mjs`.
   - **El arranque falla** si la carpeta no existe o no tiene `index.html`.
2. **Prefijo `/api` con `rewriteUrl` de Fastify:**
   - **Con prefijo:** `/api/x` pasa a `/x`. Las rutas de la API, los permisos y los tests no cambian.
   - **Sin prefijo:** cualquier otro camino va a un espacio reservado de la web. Así `GET /products`, escrito a mano en el navegador, devuelve la web y **nunca datos de la API**: en este modo la API solo responde con `/api`.
3. **La web estática, sin dependencias nuevas.** Al arrancar se arma la lista exacta de archivos de `dist`; se sirve solo lo que está en esa lista. Así:
   - nunca se lee una ruta que arme el cliente, y no hay `../` posible;
   - **cada extensión lleva su tipo** (`.js`, `.css`, `.svg`, `.png`, `.woff2`, `.ico`, `.webmanifest`);
   - **lo que no está en la lista:**
     - si es `GET` de una página (sin extensión), devuelve `index.html`;
     - si es un archivo con extensión, 404;
     - cualquier otro método, 404.
   - **Caché:** `assets/*`, que traen hash en el nombre, va con un año e `immutable`; `index.html`, con `no-cache`.
   - **Encabezados de seguridad en la web:**
     - `Content-Security-Policy`: `default-src 'self'`, sin `unsafe-inline` en scripts, `frame-ancestors 'none'`, `base-uri 'none'` y `form-action 'self'`; se ajusta y se prueba en el navegador si algo de Vite lo necesita;
     - `X-Content-Type-Options: nosniff`;
     - `Referrer-Policy: no-referrer`.
4. **Autenticación:**
   - el hook `onRequest` deja pasar sin sesión solo el espacio de la web (HTML y archivos, sin datos del negocio);
   - todo lo demás sigue igual: Origin y CSRF en las escrituras, sesión, permiso por ruta, y "Operación no habilitada" para las rutas sin permiso;
   - `/api/health` y `/api/ready` siguen públicos.
5. **`.env.example` de la API:** una sección "producción" sin valores, con:
   - `NODE_ENV=production`;
   - `HOST=127.0.0.1`;
   - `PUBLIC_ORIGIN=https://<pc>.<tailnet>.ts.net`;
   - `WEB_DIST`;
   - `DATABASE_URL` con un usuario propio;
   - `TICKET_EMAIL_ENABLED=false`.
6. **Arranque compilado:** compruebo que `npm run build` y `npm start` (`dist/server.js`) levantan con `WEB_DIST`. Si algo del build falla, lo arreglo acá.

## Tests
- **Inyección en Fastify (`app.inject`), con un `dist` ficticio en una carpeta temporal:**
  - `/api/health` responde;
  - `/` y `/cualquier-pagina` devuelven `index.html`;
  - `/assets/x.js` llega con su tipo y su caché;
  - `/assets/no-existe.js` y `/../../etc/passwd` dan 404;
  - `GET /products` sin `/api` devuelve HTML, no JSON;
  - `GET /api/products` sin sesión da 401;
  - `POST /products` sin `/api` da 404;
  - el login por `/api/auth/login` funciona con Origin y deja la cookie;
  - los encabezados de seguridad están en la web.
- **Sin `WEB_DIST`:** las rutas sin prefijo siguen como hoy. Los tests existentes cubren esto.
- **Navegador:**
  - la web compilada, servida por la API en `127.0.0.1:3001` con `WEB_DIST`, contra el MySQL de prueba y con datos ficticios;
  - iniciar sesión, una pantalla con datos y una escritura (por ejemplo, una tarea);
  - consola sin errores de CSP.

## Riesgos y lo que no cubre
- **Rate limit del login con Tailscale Serve:** el login limita los intentos por IP. Detrás de Tailscale Serve, todas las peticiones llegarían desde `127.0.0.1` y compartirían el límite. **No sé** si Serve agrega `X-Forwarded-For`, y no lo invento: lo anoto para verificar en OPS-04b. Si hace falta, se configura `trustProxy` solo para `127.0.0.1`. Queda en el plan de OPS-04b (D-136).
- **Queda para OPS-04b:** el servicio de Windows, el script de instalación y actualización, HTTPS con Tailscale y la renovación del certificado (S-ARQ-02).
- **Sin migración ni datos.**

## Preguntas para Agus (con lo que recomiendo)
1. **¿La web estática sin dependencias** (la lista de archivos de `dist` armada al arrancar, unas 60 líneas), **o `@fastify/static`** (versión fija, por ejemplo 8.3.0)? Recomiendo **sin dependencia**: es menos superficie, no hay que aprobar ni mantener un paquete y la lista cerrada evita rutas armadas por el cliente. `@fastify/static` es más estándar, pero suma una dependencia y su configuración.
2. **¿Una página que no existe devuelve `index.html`?** Recomiendo **que sí**: si un día la web usa rutas propias, recargar no da 404. Hoy la web no las usa, así que el riesgo es nulo.

**Estimación:** 4 a 6 h mías y ~1 h tuya (leer el plan y el resultado).
