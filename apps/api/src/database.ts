import { PrismaClient } from '@prisma/client';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
/**
 * OPS-04b: pedir la clave pública RSA del servidor solo si nadie puede interponer otra: la base en la misma PC o, en la
 * demo de la Entrega 2 (D-152), la red privada de Railway (`*.railway.internal`, que no sale a internet).
 */
export function allowsPublicKeyRetrieval(hostname: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (['127.0.0.1', 'localhost', '[::1]'].includes(hostname)) return true;
  return env.DEMO_MODE === 'true' && /^[a-z0-9-]+\.railway\.internal$/.test(hostname);
}
export function createDatabase() {
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const connection = new URL(process.env.DATABASE_URL);
if (connection.protocol !== 'mysql:') throw new Error('DATABASE_URL must use mysql protocol');
if (connection.search || connection.hash) throw new Error('DATABASE_URL options are not supported by this local development adapter');
if (!connection.hostname || connection.pathname === '/') throw new Error('DATABASE_URL must specify host and database');
const adapter = new PrismaMariaDb({
  host: connection.hostname,
  port: Number(connection.port || 3306),
  user: decodeURIComponent(connection.username),
  password: decodeURIComponent(connection.password),
  database: decodeURIComponent(connection.pathname.slice(1)),
  connectionLimit: 5,
  // OPS-04b (ensayo): con MySQL 8.4, un usuario con caching_sha2_password sin la clave en la caché del servidor (usuario
  // nuevo o MySQL recién reiniciado) necesita la clave pública RSA del servidor (ver `allowsPublicKeyRetrieval`).
  allowPublicKeyRetrieval: allowsPublicKeyRetrieval(connection.hostname),
});
return new PrismaClient({ adapter });
}
