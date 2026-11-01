import Fastify, { type FastifyError } from 'fastify';
import { registerAuth, type AuthOptions } from './auth/routes.js';
import { registerPeople, type PeopleStore } from './people.js';
import { registerProducts, type ProductsStore } from './products.js';

export interface AppOptions {
  checkDatabase: () => Promise<void>;
  logger?: boolean;
  auth?: AuthOptions;
  people?: PeopleStore;
  products?: ProductsStore;
}

export function buildApp({ checkDatabase, logger = false, auth, people, products }: AppOptions) {
  const app = Fastify({ bodyLimit: 4096, logger: logger ? { serializers: { req: request => ({ method: request.method, url: request.url?.split('?')[0] }) }, redact: ['req.headers.cookie', 'req.headers.authorization', 'req.headers["x-csrf-token"]', 'res.headers["set-cookie"]'] } : false });
  const currentUser = auth ? registerAuth(app, auth) : undefined;
  if (people) {
    if (!currentUser) throw new Error('People routes require authentication');
    registerPeople(app, { store: people, currentUser: request => currentUser(request) ?? undefined });
  }
  if (products) {
    if (!currentUser) throw new Error('Product routes require authentication');
    registerProducts(app, { store: products, currentUser: request => currentUser(request) ?? undefined });
  }
  app.setErrorHandler((cause, _request, reply) => {
    const error = cause as FastifyError;
    if (error.validation) return reply.code(400).send({ message: 'Datos no válidos.' });
    app.log.error({ code: error.code }, 'Request failed');
    return reply.code(error.statusCode && error.statusCode < 500 ? error.statusCode : 503).send({ message: 'No se pudo completar la solicitud.' });
  });
  app.get('/health', async () => ({ status: 'ok', service: 'indecia-api' }));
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
