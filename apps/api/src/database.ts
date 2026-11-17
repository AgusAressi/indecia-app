import { PrismaClient } from '@prisma/client';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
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
  // nuevo o MySQL recién reiniciado) necesita la clave pública RSA del servidor. Se permite pedirla solo si la base está
  // en la misma PC: sin red de por medio, nadie puede interponer otra clave.
  allowPublicKeyRetrieval: ['127.0.0.1', 'localhost', '[::1]'].includes(connection.hostname),
});
return new PrismaClient({ adapter });
}
