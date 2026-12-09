import { registerProcurement, type ProcurementStore } from './procurement/index.js';
import type { PrismaClient } from '@prisma/client';
import { registerShiftCorrections } from './treasury/corrections.js';
import Fastify, { type FastifyError } from 'fastify';
import { registerAuth, type AuthOptions } from './auth/routes.js';
import { registerPeople, type PeopleStore } from './people.js';
import { registerProducts, type ProductsStore } from './products.js';
import { registerExpiry, type ExpiryStore } from './inventory/expiry-store.js';
import { registerTasks } from './tasks.js';
import { registerStockControl } from './stock-control.js';
import { registerBackupStatus } from './backup-status.js';
import { registerTreasury, type TreasuryStore } from './treasury/routes.js';
import { registerCommerce, type CommerceStore } from './commerce/index.js';
import { DomainError } from './treasury/money.js';
import { CommerceError } from './commerce/calculation.js';
import { loadWebDist, registerWeb, rewriteForWeb, WEB_ROUTE } from './web.js';

export interface AppOptions {
  checkDatabase: () => Promise<void>;
  logger?: boolean;
  auth?: AuthOptions;
  people?: PeopleStore;
  products?: ProductsStore;
  expiry?: ExpiryStore;
  tasksDatabase?: PrismaClient;
  treasury?: TreasuryStore;
  commerce?: CommerceStore;
  correctionDatabase?: PrismaClient;
  procurement?: ProcurementStore;
  /** OPS-04a: carpeta de la web compilada. Con esto, la API sirve la web y queda bajo `/api`. */
  webDist?: string;
  /** OPS-04b (D-136): detrás de Tailscale Serve, la IP del cliente sale de `X-Forwarded-For` solo si la conexión viene de 127.0.0.1. */
  trustLoopbackProxy?: boolean;
  /** D-152: detrás del proxy de Railway, cantidad de saltos de `X-Forwarded-For` en los que se confía (excluyente con `trustLoopbackProxy`). */
  trustProxyHops?: number;
  /** D-152: demo pública; la API rechaza toda acción sobre cuentas de usuario. */
  demo?: boolean;
  /** OPS-04b (D-136): `Strict-Transport-Security` en toda respuesta (solo producción, si Serve no lo agrega). */
  hsts?: boolean;
  /** OPS-04b: versión instalada (la escribe el script de instalación); se informa en `/health`. */
  version?: { commit: string; ref: string; installedAt: string };
}

/**
 * F3.8 (M-5 de `seguridad`, coherente con la auditoría de 403): el log de cada pedido lleva el método y la PLANTILLA de la
 * ruta (`/people/:id`), nunca la URL real ni la query, que pueden traer búsquedas por nombre o documento.
 */
export function requestLogFields(request: { method?: string; routeOptions?: { url?: string } }) {
  return { method: request.method, route: request.routeOptions?.url ?? null };
}

export function buildApp({ checkDatabase, logger = false, auth, people, products, expiry, tasksDatabase, treasury, commerce, correctionDatabase, procurement, webDist, trustLoopbackProxy = false, trustProxyHops, demo = false, hsts = false, version }: AppOptions) {
  // OPS-04a: la lista cerrada de la web se arma antes de levantar; si falta la carpeta o index.html, no arranca.
  const webFiles = webDist ? loadWebDist(webDist) : null;
  if (trustProxyHops !== undefined && (!Number.isInteger(trustProxyHops) || trustProxyHops < 1 || trustProxyHops > 3 || trustLoopbackProxy)) throw new Error('Invalid trustProxyHops');
  // D-152: se confía en los últimos `trustProxyHops` saltos (el par directo y los proxies anotados al final de
  // `X-Forwarded-For`), sea cual sea su IP: la de Railway no es fija. Con función y no con número porque Fastify 5.12
  // trata `trustProxy: <número>` como "no confiar en nada" (fail closed).
  const trustProxy = trustProxyHops !== undefined ? (_address: string, hop: number) => hop < trustProxyHops : trustLoopbackProxy ? '127.0.0.1' : false;
  const app = Fastify({ trustProxy, rewriteUrl: request => webFiles ? rewriteForWeb(request.url ?? '/') : request.url ?? '/', bodyLimit: 4096, logger: logger ? { serializers: { req: requestLogFields }, redact: ['req.headers.cookie', 'req.headers.authorization', 'req.headers["x-csrf-token"]', 'res.headers["set-cookie"]'] } : false });
  // D-137: ninguna respuesta de la API se guarda en la caché del navegador (ni en el historial ni en el bfcache), así
  // una pantalla con costos no reaparece después de cerrar sesión en una PC compartida (RN-COM-04). La web tiene la suya.
  app.addHook('onRequest', async (request, reply) => { if (request.routeOptions.url !== WEB_ROUTE) reply.header('Cache-Control', 'no-store');
    // D-136: sin includeSubDomains ni preload (el dominio ts.net no es nuestro).
    if (hsts) reply.header('Strict-Transport-Security', 'max-age=31536000');
  });
  const currentUser = auth ? registerAuth(app, { ...auth, demo: demo || auth.demo === true }) : undefined;
  if (people) {
    if (!currentUser) throw new Error('People routes require authentication');
    registerPeople(app, { store: people, currentUser: request => currentUser(request) ?? undefined });
  }
  if (products) {
    if (!currentUser) throw new Error('Product routes require authentication');
    registerProducts(app, { store: products, currentUser: request => currentUser(request) ?? undefined });
  }
  if (tasksDatabase) {
    if (!currentUser) throw new Error('Task routes require authentication');
    registerTasks(app, { db: tasksDatabase, currentUser: request => currentUser(request) ?? undefined });
    // F2.6: bajas, conteo y control de stock, con la misma base que las tareas.
    registerStockControl(app, { db: tasksDatabase, currentUser: request => currentUser(request) ?? undefined });
    // D-146 (`06` 4.9): estado del respaldo cifrado que anota el script nocturno en ScheduledRun.
    registerBackupStatus(app, { db: tasksDatabase, currentUser: request => currentUser(request) ?? undefined });
  }
  if (expiry) {
    if (!currentUser) throw new Error('Expiry routes require authentication');
    registerExpiry(app, { store: expiry, currentUser: request => currentUser(request) ?? undefined });
  }
  if (procurement) {
    if (!currentUser) throw new Error('Procurement routes require authentication');
    registerProcurement(app, {store: procurement, currentUser: request => currentUser(request) ?? undefined});
  }
  if (correctionDatabase) {
    if (!currentUser) throw new Error('Correction routes require authentication');
    registerShiftCorrections(app, correctionDatabase, request => currentUser(request) ?? undefined);
  }
  if (treasury || commerce) {
    if (!currentUser) throw new Error('Financial routes require authentication');
    const userFor = (request: Parameters<typeof currentUser>[0]) => currentUser(request) ?? undefined;
    if (treasury) registerTreasury(app, { store: treasury, currentUser: userFor, sessionClosed: currentUser.sessionClosed });
    if (commerce) registerCommerce(app, { store: commerce, currentUser: userFor });
  }
  app.setErrorHandler((cause, _request, reply) => {
    if (cause instanceof DomainError || cause instanceof CommerceError) return reply.code(cause.statusCode).send({ code: cause.code, message: cause.message });
    const error = cause as FastifyError;
    if (error.validation) return reply.code(400).send({ message: 'Datos no válidos.' });
    app.log.error({ code: error.code }, 'Request failed');
    return reply.code(error.statusCode && error.statusCode < 500 ? error.statusCode : 503).send({ message: 'No se pudo completar la solicitud.' });
  });
  if (webFiles) registerWeb(app, webFiles);
  app.get('/health', async () => ({ status: 'ok', service: 'indecia-api', ...(version ? { version } : {}) }));
  app.get('/ready', async (_request, reply) => {
    try {
      await checkDatabase();
      return { status: 'ready' };
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
  });
  return app;
}
