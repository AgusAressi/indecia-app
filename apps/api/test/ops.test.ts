import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildApp } from '../src/app.js';
import type { AuthStore, AuthUser, LoginLimit } from '../src/auth/store.js';
import { readInstalledVersion } from '../src/version.js';

// OPS-04b (D-136): IP real detrás de Tailscale Serve, HSTS, WEB_DIST obligatorio y versión instalada. Datos ficticios.
const origin = 'https://indecia.test';

class Store implements Partial<AuthStore> {
  users = new Map<string, AuthUser>();
  keys: string[][] = [];
  async findUser() { return null; }
  async findSession() { return null; }
  async reserveLoginAttempt(limits: LoginLimit[]) { this.keys.push(limits.map(limit => limit.keyHash)); return { allowed: true, locked: [] }; }
}

async function loginIpKeys(trustLoopbackProxy: boolean, remoteAddress: string, forwardedFor: string) {
  const store = new Store();
  const app = buildApp({ checkDatabase: async () => {}, trustLoopbackProxy, auth: { store: store as unknown as AuthStore, publicOrigin: origin, secureCookies: true } });
  try {
    await app.inject({ method: 'POST', url: '/auth/login', remoteAddress, headers: { origin, 'x-forwarded-for': forwardedFor }, payload: { login: 'nadie', password: 'Synthetic-test-password-123!' } });
    return store.keys[0]![0]!; // la clave por IP (hash)
  } finally { await app.close(); }
}

test('D-136: con TRUST_PROXY_LOOPBACK, la IP sale de X-Forwarded-For solo si la conexión viene de 127.0.0.1', async () => {
  // Detrás del proxy local, dos clientes distintos tienen límites de intentos distintos.
  const a = await loginIpKeys(true, '127.0.0.1', '100.64.0.1');
  const b = await loginIpKeys(true, '127.0.0.1', '100.64.0.2');
  assert.notEqual(a, b);
  // Desde otra dirección, el encabezado se ignora: no se puede falsear la IP para esquivar el límite.
  const spoofed1 = await loginIpKeys(true, '192.168.0.10', '100.64.0.1');
  const spoofed2 = await loginIpKeys(true, '192.168.0.10', '100.64.0.2');
  assert.equal(spoofed1, spoofed2);
  assert.notEqual(spoofed1, a);
  // Sin la variable, como hoy: el encabezado se ignora siempre.
  assert.equal(await loginIpKeys(false, '127.0.0.1', '100.64.0.1'), await loginIpKeys(false, '127.0.0.1', '100.64.0.2'));
});

test('D-136: HSTS solo si se pide; /health informa la versión instalada', async () => {
  const version = { commit: 'a'.repeat(40), ref: 'v0.1.0', installedAt: '2026-11-18T03:00:00.000Z' };
  const app = buildApp({ checkDatabase: async () => {}, hsts: true, version });
  const plain = buildApp({ checkDatabase: async () => {} });
  try {
    const health = await app.inject('/health');
    assert.equal(health.headers['strict-transport-security'], 'max-age=31536000');
    assert.deepEqual(health.json(), { status: 'ok', service: 'indecia-api', version });
    assert.equal((await app.inject('/no-existe')).headers['strict-transport-security'], 'max-age=31536000');
    const bare = await plain.inject('/health');
    assert.equal(bare.headers['strict-transport-security'], undefined);
    assert.deepEqual(bare.json(), { status: 'ok', service: 'indecia-api' });
  } finally { await app.close(); await plain.close(); }
});

test('readInstalledVersion: lee el archivo del script; si falta o está mal, no informa versión', () => {
  const dir = mkdtempSync(join(tmpdir(), 'indecia-version-'));
  const file = join(dir, 'version.json');
  try {
    assert.equal(readInstalledVersion(pathToFileURL(file)), undefined);
    writeFileSync(file, JSON.stringify({ commit: 'b'.repeat(40), ref: 'main', installedAt: '2026-11-18T03:00:00Z', extra: 'x' }));
    assert.deepEqual(readInstalledVersion(pathToFileURL(file)), { commit: 'b'.repeat(40), ref: 'main', installedAt: '2026-11-18T03:00:00Z' });
    for (const bad of ['no es json', JSON.stringify({ commit: 'corto', ref: 'main', installedAt: '2026-11-18' }), JSON.stringify({ commit: 'b'.repeat(40), ref: '<script>', installedAt: '2026-11-18' })]) {
      writeFileSync(file, bad);
      assert.equal(readInstalledVersion(pathToFileURL(file)), undefined);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('D-136: en producción la API no arranca sin WEB_DIST', () => {
  const run = spawnSync(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 30000,
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: 'production', PUBLIC_ORIGIN: origin, DATABASE_URL: 'mysql://ficticio:ficticio@127.0.0.1:1/ficticia', PORT: '39999' },
  });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /WEB_DIST required in production/);
});
