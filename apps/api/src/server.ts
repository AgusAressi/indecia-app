import { prismaProcurementStore } from './procurement/index.js';
import { createDatabase } from './database.js';
import { buildApp } from './app.js';
import { readInstalledVersion } from './version.js';
import { prismaAuthStore } from './auth/store.js';
import { prismaPeopleStore } from './people.js';
import { prismaProductsStore } from './products.js';
import { prismaExpiryStore } from './inventory/expiry-store.js';
import { dailyReviewScheduler } from './inventory/daily-review.js';
import { runRetentionPurge } from './retention.js';
import { prismaTreasuryStore } from './treasury/routes.js';
import { prismaCommerceStore } from './commerce/index.js';
import { createTicketMailer, ticketEmailWorker } from './commerce/ticket-mail.js';

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
// D-152: la demo en Railway va detrás de su proxy; se confía en una cantidad fija de saltos (1 a 3), nunca en todos.
const hopsText = process.env.TRUST_PROXY_HOPS;
if (hopsText !== undefined && hopsText !== '' && !/^[1-3]$/.test(hopsText)) throw new Error('Invalid TRUST_PROXY_HOPS');
const trustProxyHops = hopsText ? Number(hopsText) : undefined;
if (trustProxyHops !== undefined && process.env.TRUST_PROXY_LOOPBACK === 'true') throw new Error('TRUST_PROXY_HOPS and TRUST_PROXY_LOOPBACK are exclusive');
// D-152: un valor raro (typo) no arranca, para que la demo nunca quede sin el bloqueo de usuarios.
const demoText = process.env.DEMO_MODE ?? '';
if (!['', 'true', 'false'].includes(demoText)) throw new Error('Invalid DEMO_MODE');
const demo = demoText === 'true';
const database = createDatabase();
const ticketMailer = createTicketMailer();
const ticketWorker = ticketEmailWorker(database,ticketMailer,()=>app.log.warn('Ticket email queue unavailable'));
const publicOrigin = process.env.PUBLIC_ORIGIN ?? (process.env.NODE_ENV === 'production' ? '' : 'http://127.0.0.1:5173');
if (!publicOrigin) throw new Error('PUBLIC_ORIGIN required in production');
// D-136: en producción la API no arranca sin la web; así no queda una instalación que responde la API pero no la web.
const production = process.env.NODE_ENV === 'production';
if (production && !process.env.WEB_DIST) throw new Error('WEB_DIST required in production');
const version = readInstalledVersion();
const app = buildApp({ logger: true, procurement: prismaProcurementStore(database), correctionDatabase: database, treasury: prismaTreasuryStore(database), commerce: prismaCommerceStore(database,!!ticketMailer), people: prismaPeopleStore(database), products: prismaProductsStore(database), expiry: prismaExpiryStore(database), tasksDatabase: database, webDist: process.env.WEB_DIST || undefined, trustLoopbackProxy: process.env.TRUST_PROXY_LOOPBACK === 'true', trustProxyHops, demo, hsts: production && process.env.SEND_HSTS === 'true', version, auth: { store: prismaAuthStore(database), publicOrigin, secureCookies: process.env.NODE_ENV === 'production' }, checkDatabase: async () => { await database.$queryRaw`SELECT 1`; await database.role.count(); } });
// F2.4: el programador de la revisión diaria se detiene antes de cerrar la conexión (`revisor`).
const dailyReview = dailyReviewScheduler(database, detail => app.log.warn({ detail }, 'Daily review failed'));
// F3.8: la purga de retención usa el mismo programador, con su propio job (una falla no toca la revisión de vencimientos).
const retentionPurge = dailyReviewScheduler(database, detail => app.log.warn({ detail }, 'Retention purge failed'), undefined, undefined, runRetentionPurge);
app.addHook('onClose', async () => { dailyReview.stop(); retentionPurge.stop(); await ticketWorker.stop(); await database.$disconnect(); });
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void app.close().catch(() => { process.exitCode = 1; }); });
}
try {
  await app.listen({ port, host: process.env.HOST ?? '127.0.0.1' });
  ticketWorker.start();
  // F2.4 (D-115): la revisión diaria se chequea cada 15 minutos; corre si ya pasaron las 6:00 y no hay una OK de hoy.
  dailyReview.start();
  retentionPurge.start();
} catch {
  app.log.error('API startup failed');
  await app.close();
  process.exitCode = 1;
}
