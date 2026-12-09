import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkDemoGuards, isLocalHost, isTailscaleHost, readDemoUsers, type Env } from '../src/demo/guards.js';
import { migrateEnv, quoteIdentifier } from '../src/demo/reset.js';
import { addDays } from '../src/demo/seed.js';

// D-152 (plan de la Entrega 2, paso 2): frenos de `demo:reset`. Valores siempre ficticios: hosts `.invalid`, ids y
// contraseñas inventadas.
const FAKE_DB_PASS = 'ficticia-secreta-9f8e7d';
const valid: Env = {
  DEMO_MODE: 'true',
  DATABASE_URL: `mysql://demo_user:${FAKE_DB_PASS}@mysql.railway.internal:3306/railway`,
  DEMO_DATABASE_NAME: 'railway',
  RAILWAY_PROJECT_ID: 'proyecto-ficticio-1234',
  DEMO_RAILWAY_PROJECT_ID: 'proyecto-ficticio-1234',
};
const checksOf = (env: Env) => { const result = checkDemoGuards(env); return result.ok ? [] : result.failures.map(f => f.check); };

test('demo:reset: con todos los controles en orden, pasa y devuelve la URL', () => {
  const result = checkDemoGuards(valid);
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.databaseUrl, valid.DATABASE_URL);
});

test('demo:reset: cada control falla por separado y dice cuál', () => {
  const cases: [string, Env, string][] = [
    ['DEMO_MODE ausente', { ...valid, DEMO_MODE: undefined }, 'DEMO_MODE'],
    ['DEMO_MODE distinto de "true"', { ...valid, DEMO_MODE: 'TRUE' }, 'DEMO_MODE'],
    ['DEMO_MODE = 1', { ...valid, DEMO_MODE: '1' }, 'DEMO_MODE'],
    ['base distinta de DEMO_DATABASE_NAME', { ...valid, DEMO_DATABASE_NAME: 'otra' }, 'DATABASE_NAME'],
    ['falta DEMO_DATABASE_NAME', { ...valid, DEMO_DATABASE_NAME: undefined }, 'DATABASE_NAME'],
    ['la base difiere solo en mayúsculas', { ...valid, DEMO_DATABASE_NAME: 'Railway' }, 'DATABASE_NAME'],
    ['falta RAILWAY_PROJECT_ID (no es Railway)', { ...valid, RAILWAY_PROJECT_ID: undefined }, 'RAILWAY_PROJECT'],
    ['RAILWAY_PROJECT_ID vacío', { ...valid, RAILWAY_PROJECT_ID: '' }, 'RAILWAY_PROJECT'],
    ['falta DEMO_RAILWAY_PROJECT_ID', { ...valid, DEMO_RAILWAY_PROJECT_ID: undefined }, 'RAILWAY_PROJECT'],
    ['otro proyecto de Railway', { ...valid, RAILWAY_PROJECT_ID: 'otro-proyecto' }, 'RAILWAY_PROJECT'],
  ];
  for (const [label, env, check] of cases) assert.deepEqual(checksOf(env), [check], label);
});

test('demo:reset: el host local o de Tailscale frena', () => {
  const withHost = (host: string) => ({ ...valid, DATABASE_URL: `mysql://demo_user:${FAKE_DB_PASS}@${host}:3306/railway` });
  for (const host of ['localhost', 'LOCALHOST', 'db.localhost', '127.0.0.1', '127.1.2.3', '[::1]', '0.0.0.0', '[::]', '[::ffff:127.0.0.1]', '2130706433', '0x7f.1'])
    assert.deepEqual(checksOf(withHost(host)), ['DATABASE_HOST'], host);
  for (const host of ['servidor.tail1234.ts.net', 'INDECIA.TAIL1234.TS.NET', '100.64.0.1', '100.100.100.100', '100.127.255.254', '[fd7a:115c:a1e0::1]'])
    assert.deepEqual(checksOf(withHost(host)), ['DATABASE_HOST'], host);
  // Lista blanca: solo la red privada de Railway. Un host público, el proxy TCP público de Railway o cualquier otra IP frena.
  for (const host of ['roundhouse.proxy.rlwy.net', 'monorail.proxy.rlwy.net', '203.0.113.10', '100.63.255.255', '100.128.0.1', '10.0.0.5', 'db.example.com', 'railway.internal', 'a.b.railway.internal', 'mysql.railway.internal.example.com', 'mysql_x.railway.internal'])
    assert.deepEqual(checksOf(withHost(host)), ['DATABASE_HOST'], host);
  const publicResult = checkDemoGuards(withHost('roundhouse.proxy.rlwy.net'));
  assert.match(JSON.stringify(publicResult), /red privada de Railway/);
  for (const host of ['mysql.railway.internal', 'MySQL.Railway.Internal', 'mysql-demo.railway.internal', 'mysql.railway.internal.'])
    assert.deepEqual(checksOf(withHost(host)), [], host);
});

test('demo:reset: una base que empieza con "indecia" frena aunque coincida con DEMO_DATABASE_NAME', () => {
  for (const name of ['indecia', 'indecia_dev', 'Indecia_Demo', 'INDECIA'])
    assert.deepEqual(checksOf({ ...valid, DATABASE_URL: `mysql://demo_user:${FAKE_DB_PASS}@mysql.railway.internal:3306/${name}`, DEMO_DATABASE_NAME: name }), ['DATABASE_NAME_PREFIX'], name);
  assert.deepEqual(checksOf({ ...valid, DATABASE_URL: `mysql://demo_user:${FAKE_DB_PASS}@mysql.railway.internal:3306/demo_indecia`, DEMO_DATABASE_NAME: 'demo_indecia' }), []);
});

test('demo:reset: sin URL válida o de otro motor, fallan los controles que dependen de ella', () => {
  assert.deepEqual(checksOf({ ...valid, DATABASE_URL: undefined }), ['DATABASE_URL', 'DATABASE_NAME', 'DATABASE_HOST', 'DATABASE_NAME_PREFIX']);
  assert.deepEqual(checksOf({ ...valid, DATABASE_URL: 'no es una url' }), ['DATABASE_URL', 'DATABASE_NAME', 'DATABASE_HOST', 'DATABASE_NAME_PREFIX']);
  assert.deepEqual(checksOf({ ...valid, DATABASE_URL: `postgres://u:${FAKE_DB_PASS}@db.invalid/railway` }), ['DATABASE_URL', 'DATABASE_NAME', 'DATABASE_HOST', 'DATABASE_NAME_PREFIX']);
  assert.deepEqual(checksOf({ ...valid, DATABASE_URL: `mysql://u:${FAKE_DB_PASS}@mysql.railway.internal:3306/` }), ['DATABASE_URL', 'DATABASE_NAME', 'DATABASE_NAME_PREFIX']);
});

test('demo:reset: con todo mal, informa todos los controles y ningún mensaje lleva la URL ni la contraseña', () => {
  const env = { DATABASE_URL: `mysql://usuario_ficticio:${FAKE_DB_PASS}@127.0.0.1:3306/indecia_dev` };
  const result = checkDemoGuards(env);
  assert.equal(result.ok, false);
  assert.deepEqual(!result.ok && result.failures.map(f => f.check), ['DEMO_MODE', 'DATABASE_NAME', 'RAILWAY_PROJECT', 'DATABASE_HOST', 'DATABASE_NAME_PREFIX']);
  const text = JSON.stringify(result);
  for (const value of [FAKE_DB_PASS, 'usuario_ficticio', '127.0.0.1', 'indecia_dev', 'mysql://']) assert.ok(!text.includes(value), value);
});

test('isLocalHost / isTailscaleHost', () => {
  assert.equal(isLocalHost('127.0.0.1'), true); assert.equal(isLocalHost('::ffff:7f00:1'), true); assert.equal(isLocalHost('10.1.1.1'), false);
  assert.equal(isTailscaleHost('100.64.0.0'), true); assert.equal(isTailscaleHost('100.127.255.255'), true); assert.equal(isTailscaleHost('100.128.0.0'), false);
  assert.equal(isTailscaleHost('::ffff:100.70.1.1'), true); assert.equal(isTailscaleHost('host.ts.net.'), true);
});

const userEnv: Env = {
  DEMO_LOGIN_SUPERADMIN: 'demo.super', DEMO_PASSWORD_SUPERADMIN: 'Contraseña-ficticia-S1',
  DEMO_LOGIN_ADMIN: 'Demo.Admin ', DEMO_PASSWORD_ADMIN: 'Contraseña-ficticia-A1',
  DEMO_LOGIN_SELLER: 'demo.vendedora', DEMO_PASSWORD_SELLER: 'Contraseña-ficticia-V1',
};

test('demo:reset: usuarios de prueba válidos, con el login normalizado', () => {
  const result = readDemoUsers(userEnv);
  assert.equal(result.ok, true);
  assert.deepEqual(result.ok && result.users.map(u => [u.role, u.login]), [['SUPERADMIN', 'demo.super'], ['ADMIN', 'demo.admin'], ['SELLER', 'demo.vendedora']]);
});

test('demo:reset: falta o no valida un usuario de prueba: frena y nombra la variable, nunca el valor', () => {
  const failing = (env: Env) => { const result = readDemoUsers(env); assert.equal(result.ok, false); return result.ok ? [] : result.failures; };
  assert.match(failing({ ...userEnv, DEMO_LOGIN_SELLER: undefined }).join(), /Falta DEMO_LOGIN_SELLER/);
  assert.match(failing({ ...userEnv, DEMO_PASSWORD_ADMIN: '' }).join(), /Falta DEMO_PASSWORD_ADMIN/);
  assert.match(failing({ ...userEnv, DEMO_LOGIN_ADMIN: 'ab' }).join(), /DEMO_LOGIN_ADMIN no es un usuario válido/);
  assert.match(failing({ ...userEnv, DEMO_LOGIN_ADMIN: 'con espacio' }).join(), /DEMO_LOGIN_ADMIN no es un usuario válido/);
  // 15 caracteres: vale para la app (12) pero no para la demo (16).
  const short = failing({ ...userEnv, DEMO_PASSWORD_SUPERADMIN: 'Corta-ficticia1' });
  assert.match(short.join(), /DEMO_PASSWORD_SUPERADMIN tiene que tener entre 16 y 128/);
  assert.ok(!short.join().includes('Corta-ficticia1'));
  assert.match(failing({ ...userEnv, DEMO_PASSWORD_SELLER: 'x'.repeat(129) }).join(), /DEMO_PASSWORD_SELLER/);
  // Distintos ya normalizados.
  assert.match(failing({ ...userEnv, DEMO_LOGIN_SELLER: 'DEMO.SUPER' }).join(), /tienen que ser distintos/);
  assert.equal(readDemoUsers({ ...userEnv, DEMO_PASSWORD_SELLER: 'y'.repeat(16) }).ok, true);
});

test('demo:reset: el CLI frena antes de tocar la base y no imprime la URL ni contraseñas', () => {
  const cli = fileURLToPath(new URL('../src/demo/reset-cli.ts', import.meta.url));
  // Host local: frena por los controles, sin conectarse. Entorno mínimo armado acá (nada del .env).
  const env = { PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '', ...valid, ...userEnv, DATABASE_URL: `mysql://demo_user:${FAKE_DB_PASS}@127.0.0.1:1/railway`, DEMO_PASSWORD_ADMIN: 'corta' };
  const run = spawnSync(process.execPath, ['--import', 'tsx', cli], { env, encoding: 'utf8', timeout: 60_000 });
  assert.equal(run.status, 2, run.stderr);
  assert.match(run.stderr, /\[DATABASE_HOST\]/);
  assert.match(run.stderr, /\[USUARIOS\] DEMO_PASSWORD_ADMIN/);
  for (const value of [FAKE_DB_PASS, '127.0.0.1', 'mysql://', 'corta', 'Contraseña-ficticia']) assert.ok(!(run.stdout + run.stderr).includes(value), value);
});

test('demo:reset: el subproceso de migración recibe DATABASE_URL por entorno y nada de los usuarios de prueba', () => {
  const env = migrateEnv('mysql://u:p@db.invalid:3306/railway', { PATH: '/bin', DEMO_PASSWORD_ADMIN: 'x', DEMO_LOGIN_ADMIN: 'y', ANTHROPIC_API_KEY: 'z', PRISMA_ENGINES_MIRROR: 'm' });
  assert.equal(env.DATABASE_URL, 'mysql://u:p@db.invalid:3306/railway');
  assert.equal(env.PATH, '/bin'); assert.equal(env.PRISMA_ENGINES_MIRROR, 'm');
  for (const name of ['DEMO_PASSWORD_ADMIN', 'DEMO_LOGIN_ADMIN', 'ANTHROPIC_API_KEY']) assert.equal(env[name], undefined, name);
});

test('demo:reset: utilidades (identificador de MySQL y fechas relativas a hoy)', () => {
  assert.equal(quoteIdentifier('Sale'), '`Sale`'); assert.equal(quoteIdentifier('a`b'), '`a``b`');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02'); assert.equal(addDays('2027-03-01', -1), '2027-02-28'); assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});
