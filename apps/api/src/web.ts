import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';

// OPS-04a (`06` §2 "un solo proceso"; plan en docs/changes/2026-11-servir-web/). Con WEB_DIST, la API sirve la web
// compilada y la API queda bajo `/api`:
// - `rewriteUrl` saca el prefijo: `/api/x` llega a la ruta `/x` (las rutas, permisos y tests no cambian);
// - cualquier otro camino va al espacio reservado WEB_PREFIX, que sirve la web y nunca datos del negocio.
// La web se sirve desde una lista CERRADA armada al arrancar: nunca se lee del disco una ruta que arme el cliente.

/** Espacio reservado de la web. El hook de autenticación lo deja pasar sin sesión (solo HTML y archivos). */
export const WEB_PREFIX = '/__web';
export const WEB_ROUTE = `${WEB_PREFIX}/*`;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};
// La web no usa scripts ni estilos en línea; React pone los estilos por el DOM (permitido por la CSP).
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

interface WebFile { body: Buffer; type: string }

/** Lista cerrada de `dist`: ruta relativa con `/` → contenido y tipo. Solo extensiones conocidas. */
export function loadWebDist(dir: string): Map<string, WebFile> {
  const root = resolve(dir);
  const files = new Map<string, WebFile>();
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!entry.isFile()) continue; // ni enlaces ni nada raro
      const type = TYPES[extname(entry.name).toLowerCase()];
      if (!type) continue;
      files.set(relative(root, full).split(sep).join('/'), { body: readFileSync(full), type });
    }
  };
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) throw new Error('WEB_DIST no es una carpeta');
  walk(root);
  if (!files.has('index.html')) throw new Error('WEB_DIST no tiene index.html');
  return files;
}

/** `/api/x` → `/x`; cualquier otro camino → la web. Se usa como `rewriteUrl` de Fastify. */
export function rewriteForWeb(url: string): string {
  if (url === '/api' || url.startsWith('/api/') || url.startsWith('/api?')) {
    const rest = url.slice(4), path = rest.startsWith('/') ? rest : `/${rest}`;
    // La web no se sirve bajo /api (`revisor`): `/api/__web/...` va a una ruta que no existe (404).
    return path.startsWith(WEB_PREFIX) ? `/__api-no-web${path}` : path;
  }
  return `${WEB_PREFIX}${url.startsWith('/') ? url : `/${url}`}`;
}

/** Sirve la web desde la lista cerrada. Una página sin extensión que no existe devuelve index.html (plan, pregunta 2). */
export function registerWeb(app: FastifyInstance, files: Map<string, WebFile>) {
  const index = files.get('index.html')!;
  app.route<{ Params: { '*': string } }>({ method: ['GET', 'HEAD'], url: WEB_ROUTE, handler: async (request, reply) => {
    // find-my-way ya decodifica el comodín; se busca tal cual en la lista cerrada (`seguridad` M-2).
    const path = request.params['*'] ?? '';
    const file = path === '' ? index : files.get(path);
    const page = !file && !/\.[A-Za-z0-9]+$/.test(path.split('/').pop() ?? '');
    const chosen = file ?? (page ? index : null);
    if (!chosen) return reply.code(404).type('text/plain; charset=utf-8').send('No encontrado.');
    reply.header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'no-referrer')
      .header('Cross-Origin-Opener-Policy', 'same-origin').header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (chosen === index) reply.header('Content-Security-Policy', CSP).header('Cache-Control', 'no-cache');
    else reply.header('Cache-Control', path.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
    return reply.type(chosen.type).send(chosen.body);
  } });
}
