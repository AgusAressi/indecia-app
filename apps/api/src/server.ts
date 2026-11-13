import { prismaProcurementStore } from './procurement/index.js';
import { createDatabase } from './database.js';
import { buildApp } from './app.js';
import { prismaAuthStore } from './auth/store.js';
import { prismaPeopleStore } from './people.js';
import { prismaProductsStore } from './products.js';
import { prismaExpiryStore } from './inventory/expiry-store.js';
import { prismaTreasuryStore } from './treasury/routes.js';
import { prismaCommerceStore } from './commerce/index.js';
import { createTicketMailer, ticketEmailWorker } from './commerce/ticket-mail.js';

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const database = createDatabase();
const ticketMailer = createTicketMailer();
const ticketWorker = ticketEmailWorker(database,ticketMailer,()=>app.log.warn('Ticket email queue unavailable'));
const publicOrigin = process.env.PUBLIC_ORIGIN ?? (process.env.NODE_ENV === 'production' ? '' : 'http://127.0.0.1:5173');
if (!publicOrigin) throw new Error('PUBLIC_ORIGIN required in production');
const app = buildApp({ logger: true, procurement: prismaProcurementStore(database), correctionDatabase: database, treasury: prismaTreasuryStore(database), commerce: prismaCommerceStore(database,!!ticketMailer), people: prismaPeopleStore(database), products: prismaProductsStore(database), expiry: prismaExpiryStore(database), auth: { store: prismaAuthStore(database), publicOrigin, secureCookies: process.env.NODE_ENV === 'production' }, checkDatabase: async () => { await database.$queryRaw`SELECT 1`; await database.role.count(); } });
app.addHook('onClose', async () => { await ticketWorker.stop(); await database.$disconnect(); });
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void app.close().catch(() => { process.exitCode = 1; }); });
}
try {
  await app.listen({ port, host: process.env.HOST ?? '127.0.0.1' });
  ticketWorker.start();
} catch {
  app.log.error('API startup failed');
  await app.close();
  process.exitCode = 1;
}
