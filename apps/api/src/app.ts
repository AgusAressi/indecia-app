import Fastify, { type FastifyError } from 'fastify';
import { registerAuth, type AuthOptions } from './auth/routes.js';

export interface AppOptions {
  checkDatabase: () => Promise<void>;
  logger?: boolean;
  auth?: AuthOptions;
}

export function buildApp({ checkDatabase, logger = false, auth }: AppOptions) {
  const app = Fastify({ bodyLimit: 4096, logger: logger ? { redact: ['req.headers.cookie', 'req.headers.authorization', 'req.headers["x-csrf-token"]', 'res.headers["set-cookie"]'] } : false });
  if (auth) registerAuth(app, auth);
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
