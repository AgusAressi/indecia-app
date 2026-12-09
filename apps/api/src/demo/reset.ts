import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PrismaClient } from '@prisma/client';
import { createDatabase } from '../database.js';
import type { DemoUser } from './guards.js';
import { seedDemo, type SeedSummary } from './seed.js';

// D-152: núcleo del reinicio de la demo. Recibe la URL YA VALIDADA (los frenos de Railway están en `guards.ts` y los
// aplica `reset-cli.ts`; el test de base aplica el suyo). Borra todas las tablas de esa base, corre
// `prisma migrate deploy` y carga la semilla ficticia. En consola, solo pasos y conteos.

/** `apps/api`, desde `src/demo` o desde `dist/demo` (el mismo nivel). Ahí están `prisma.config.ts` y `prisma/`. */
const API_DIR = fileURLToPath(new URL('../../', import.meta.url));

export type Log = (line: string) => void;
/** Sin `now`: la semilla usa el reloj del servidor (ver `seedDemo`). */
export interface ResetOptions { databaseUrl: string; users: DemoUser[]; log?: Log }
export interface ResetCounts { droppedTables: number; migrations: number; users: number; accounts: number; suppliers: number; customers: number; products: number; lots: number; nearLots: number; expiringToday: number; expiredLots: number; sales: number; closedShifts: number; tasks: number }

export async function resetDemoDatabase({ databaseUrl, users, log = line => console.log(line) }: ResetOptions): Promise<ResetCounts> {
  // `createDatabase` lee DATABASE_URL del entorno: se exige que sea la misma URL validada, así nunca se conecta a otra.
  if (process.env.DATABASE_URL !== databaseUrl) throw new Error('DATABASE_URL del proceso no es la URL validada.');
  if (users.length !== 3 || new Set(users.map(user => user.role)).size !== 3) throw new Error('Faltan los tres usuarios de prueba.');

  log('Paso 1/3: borrando las tablas de la base de la demo.');
  const droppedTables = await withDatabase(dropAllTables);
  log(`Tablas borradas: ${droppedTables}.`);

  log('Paso 2/3: aplicando las migraciones (prisma migrate deploy).');
  await migrateDeploy(databaseUrl);

  log('Paso 3/3: cargando la semilla ficticia.');
  return withDatabase(async db => {
    const migrations = await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    const summary: SeedSummary = await seedDemo(db, users);
    const counts: ResetCounts = {
      droppedTables, migrations: Number(migrations[0]?.n ?? 0),
      users: await db.user.count(), accounts: await db.account.count(), suppliers: await db.supplier.count(), customers: await db.customer.count(),
      products: await db.sku.count(), lots: await db.lot.count(), nearLots: summary.nearLots, expiringToday: summary.expiringToday, expiredLots: summary.expiredLots,
      sales: summary.sales, closedShifts: await db.shift.count({ where: { status: 'CONFIRMED' } }), tasks: await db.task.count(),
    };
    log(`Listo: ${Object.entries(counts).map(([name, value]) => `${name}=${value}`).join(' ')}.`);
    return counts;
  });
}

async function withDatabase<T>(work: (db: PrismaClient) => Promise<T>): Promise<T> {
  const db = createDatabase();
  try { return await work(db); } finally { await db.$disconnect(); }
}

/**
 * Borra todas las tablas (y vistas) de la base a la que está conectado `db`, incluida `_prisma_migrations`. La lista
 * sale de `information_schema.tables` de `DATABASE()`, nunca de un nombre que venga de afuera. `FOREIGN_KEY_CHECKS` es
 * de la sesión: todo corre en una transacción interactiva para que sea la misma conexión (los DROP confirman solos, en
 * MySQL no hay DDL transaccional; la transacción está solo para fijar la conexión).
 */
export async function dropAllTables(db: PrismaClient): Promise<number> {
  return db.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ name: string; type: string }[]>`SELECT TABLE_NAME AS name, TABLE_TYPE AS type FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE()`;
    await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
    try {
      for (const row of rows) await tx.$executeRawUnsafe(`DROP ${row.type === 'VIEW' ? 'VIEW' : 'TABLE'} IF EXISTS ${quoteIdentifier(row.name)}`);
    } finally {
      await tx.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
    }
    const left = await tx.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE()`;
    if (Number(left[0]?.n ?? 0) !== 0) throw new Error('Quedaron tablas sin borrar.');
    return rows.length;
  }, { timeout: 120_000, maxWait: 30_000 });
}

/** Identificador de MySQL entre comillas invertidas (se duplica la comilla invertida). */
export function quoteIdentifier(name: string): string {
  return '`' + name.replaceAll('`', '``') + '`';
}

/** Variables del entorno que el hijo hereda: las del sistema para ubicar Node y archivos temporales, y las de Prisma. */
const INHERITED = ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'windir', 'ComSpec', 'HOME', 'USERPROFILE', 'TEMP', 'TMP', 'TMPDIR', 'APPDATA', 'LOCALAPPDATA', 'XDG_CACHE_HOME'];

/** Entorno del hijo: sin las contraseñas de los usuarios de prueba ni otras variables de la app; DATABASE_URL va acá y nunca en los argumentos. */
export function migrateEnv(databaseUrl: string, parent: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const name of INHERITED) if (parent[name] !== undefined) env[name] = parent[name];
  for (const [name, value] of Object.entries(parent)) if (name.startsWith('PRISMA_') && value !== undefined) env[name] = value;
  return {
    ...env, DATABASE_URL: databaseUrl,
    // `prisma.config.ts` importa `dotenv/config`: se le apunta a un archivo que no existe, así nunca lee un `.env`.
    DOTENV_CONFIG_PATH: join(tmpdir(), 'indecia-demo-reset-no-dotenv.env'), DOTENV_CONFIG_QUIET: 'true',
    // Sin avisos de actualización ni telemetría de Prisma.
    PRISMA_HIDE_UPDATE_MESSAGE: '1', CHECKPOINT_DISABLE: '1', NO_COLOR: '1',
  };
}

/**
 * `prisma migrate deploy` como subproceso, con el `schema.prisma` y las migraciones de `apps/api/prisma` (los toma de
 * `prisma.config.ts`). La salida del hijo no se reenvía: Prisma imprime el host y el nombre de la base. Si falla, el
 * error lleva solo el código de salida y los códigos de error de Prisma (P1001, P3009...).
 */
export async function migrateDeploy(databaseUrl: string): Promise<void> {
  const cli = createRequire(import.meta.url).resolve('prisma/build/index.js');
  const output: string[] = [];
  const code = await new Promise<number | null>((resolve, reject) => {
    const child = spawn(process.execPath, [cli, 'migrate', 'deploy'], { cwd: API_DIR, env: migrateEnv(databaseUrl), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    child.stdout.on('data', chunk => output.push(String(chunk)));
    child.stderr.on('data', chunk => output.push(String(chunk)));
    child.once('error', reject);
    child.once('close', resolve);
  });
  if (code !== 0) {
    const codes = [...new Set(output.join('').match(/\bP\d{4}\b/g) ?? [])];
    throw new Error(`prisma migrate deploy terminó con código ${code}${codes.length ? ` (${codes.join(', ')})` : ''}.`);
  }
}
