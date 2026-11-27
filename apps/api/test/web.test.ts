import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/auth/routes.js';
import type { AuthSession, AuthStore, AuthUser, SessionInput } from '../src/auth/store.js';
import { loadWebDist, rewriteForWeb } from '../src/web.js';

// OPS-04a: la API sirve la web compilada (lista cerrada de `dist`) y queda bajo `/api`. Datos ficticios.
const origin = 'https://indecia.test';
const password = 'Synthetic-test-password-123!';

function fakeDist(): string {
  const dir = mkdtempSync(join(tmpdir(), 'indecia-web-'));
  mkdirSync(join(dir, 'assets')); mkdirSync(join(dir, 'brand'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Indecia App</title><div id="root"></div>');
  writeFileSync(join(dir, 'assets', 'index-abc123.js'), 'console.log("web")');
  writeFileSync(join(dir, 'assets', 'index-abc123.css'), 'body{}');
  writeFileSync(join(dir, 'brand', 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  writeFileSync(join(dir, 'brand', 'README.md'), '# no se sirve');
  return dir;
}

class Store implements Partial<AuthStore> {
  users = new Map<string, AuthUser>(); sessions = new Map<string, AuthSession>();
  async findUser(login: string) { return this.users.get(login) ?? null; }
  async findSession(hash: string) { return this.sessions.get(hash) ?? null; }
  async createSession(input: SessionInput) { const user = [...this.users.values()][0]!; this.sessions.set(input.tokenHash, { ...input, revokedAt: null, user }); return true; }
  async reserveLoginAttempt() { return { allowed: true, locked: [] }; }
}

test('rewriteForWeb: `/api/x` va a la API; todo lo demás, a la web', () => {
  assert.equal(rewriteForWeb('/api/auth/login'), '/auth/login');
  assert.equal(rewriteForWeb('/api/products?page=2'), '/products?page=2');
  assert.equal(rewriteForWeb('/api'), '/');
  assert.equal(rewriteForWeb('/api?x=1'), '/?x=1');
  assert.equal(rewriteForWeb('/apix'), '/__web/apix');
  assert.equal(rewriteForWeb('/api/__web/index.html'), '/__api-no-web/__web/index.html');
  assert.equal(rewriteForWeb('/products'), '/__web/products');
  assert.equal(rewriteForWeb('/'), '/__web/');
});

test('loadWebDist: lista cerrada con tipos conocidos; sin index.html o sin carpeta no arranca', () => {
  const dir = fakeDist();
  try {
    assert.deepEqual([...loadWebDist(dir).keys()].sort(), ['assets/index-abc123.css', 'assets/index-abc123.js', 'brand/favicon.svg', 'index.html']);
    rmSync(join(dir, 'index.html'));
    assert.throws(() => loadWebDist(dir), /index\.html/);
    assert.throws(() => loadWebDist(join(dir, 'no-existe')), /carpeta/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('con WEB_DIST: la web sin sesión, la API solo bajo /api y con sesión, sin rutas armadas por el cliente', async () => {
  const dir = fakeDist();
  const store = new Store();
  store.users.set('seller', { id: 1n, login: 'seller', passwordHash: await hashPassword(password), active: true, mustChangePassword: false, role: { code: 'SELLER' } });
  const app = buildApp({ checkDatabase: async () => {}, webDist: dir, auth: { store: store as unknown as AuthStore, publicOrigin: origin, secureCookies: true } });
  app.get('/products-test', { config: { permission: 'inventory.read' } }, async () => ({ products: ['dato del negocio'] }));
  try {
    // La web: index.html con la CSP y sin caché; los archivos con su tipo y caché larga en assets/.
    const home = await app.inject('/');
    assert.equal(home.statusCode, 200); assert.match(String(home.headers['content-type']), /text\/html/);
    assert.match(String(home.headers['content-security-policy']), /default-src 'self'.*frame-ancestors 'none'/);
    assert.equal(home.headers['cache-control'], 'no-cache'); assert.equal(home.headers['x-content-type-options'], 'nosniff');
    const js = await app.inject('/assets/index-abc123.js');
    assert.equal(js.statusCode, 200); assert.match(String(js.headers['content-type']), /text\/javascript/);
    assert.match(String(js.headers['cache-control']), /immutable/);
    assert.match(String((await app.inject('/brand/favicon.svg')).headers['content-type']), /image\/svg\+xml/);
    // Lo que no está en la lista: una página → index.html; un archivo → 404; nada fuera de dist.
    assert.match((await app.inject('/tareas/hoy')).body, /Indecia App/);
    for (const url of ['/assets/no-existe.js', '/brand/README.md', '/../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/assets/%E0%A4%A.js']) {
      const response = await app.inject(url);
      // 404, la web, o 400 de Fastify ante una URL mal codificada: nunca un archivo de fuera de dist.
      assert.ok([400, 404].includes(response.statusCode) || /Indecia App/.test(response.body), `${url} → ${response.statusCode}`);
      assert.equal(response.body.includes('root:'), false);
    }
    assert.equal((await app.inject('/assets/no-existe.js')).statusCode, 404);
    // Sin /api, una ruta de la API devuelve la web, nunca datos; una escritura sin /api no existe.
    const bare = await app.inject('/products-test');
    assert.equal(bare.statusCode, 200); assert.match(bare.body, /Indecia App/); assert.equal(bare.body.includes('dato del negocio'), false);
    assert.equal((await app.inject({ method: 'POST', url: '/auth/login', headers: { origin }, payload: { login: 'seller', password } })).statusCode, 404);
    // `seguridad` M-5: HEAD de la web; OPTIONS no existe; mayúsculas, doble barra o /__web explícito nunca llegan a la API.
    const head = await app.inject({ method: 'HEAD', url: '/' });
    assert.equal(head.statusCode, 200); assert.match(String(head.headers['content-type']), /text\/html/);
    assert.equal((await app.inject({ method: 'OPTIONS', url: '/' })).statusCode, 404);
    assert.equal((await app.inject({ method: 'PUT', url: '/', headers: { origin } })).statusCode, 404);
    assert.equal((await app.inject('/api/__web/index.html')).statusCode, 404);
    for (const url of ['/API/products-test', '//api/products-test', '/__web/products-test', '/api%2Fproducts-test']) {
      const response = await app.inject(url);
      assert.equal(response.body.includes('dato del negocio'), false, url);
    }
    assert.equal((await app.inject({ method: 'HEAD', url: '/api/products-test' })).statusCode, 401);
    // La API, bajo /api: salud pública; datos con sesión.
    assert.equal((await app.inject('/api/health')).json().status, 'ok');
    assert.equal((await app.inject('/api/products-test')).statusCode, 401);
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin }, payload: { login: 'seller', password } });
    assert.equal(login.statusCode, 200);
    const cookie = String(login.headers['set-cookie']).split(';')[0]!;
    const data = await app.inject({ url: '/api/products-test', headers: { cookie } });
    assert.deepEqual(data.json(), { products: ['dato del negocio'] });
    // D-137: toda respuesta de /api va sin caché (también los errores); la web conserva la suya.
    assert.equal(data.headers['cache-control'], 'no-store');
    for (const url of ['/api/health', '/api/products-test', '/api/no-existe']) assert.equal((await app.inject(url)).headers['cache-control'], 'no-store', url);
    assert.equal((await app.inject('/')).headers['cache-control'], 'no-cache');
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('sin WEB_DIST: todo sigue como hoy (rutas sin prefijo, sin web)', async () => {
  const app = buildApp({ checkDatabase: async () => {} });
  try {
    assert.equal((await app.inject('/health')).json().status, 'ok');
    assert.equal((await app.inject('/')).statusCode, 404);
    assert.equal((await app.inject('/api/health')).statusCode, 404);
    assert.equal((await app.inject('/health')).headers['cache-control'], 'no-store', 'D-137 también sin WEB_DIST');
  } finally { await app.close(); }
});
