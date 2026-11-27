// Browser verification against a disposable local database; never production.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { buildApp } from '../apps/api/src/app.ts';
import { createDatabase } from '../apps/api/src/database.ts';
import { hashPassword } from '../apps/api/src/auth/routes.ts';
import { prismaAuthStore } from '../apps/api/src/auth/store.ts';
import { prismaPeopleStore } from '../apps/api/src/people.ts';
import { prismaProductsStore } from '../apps/api/src/products.ts';
import { prismaTreasuryStore } from '../apps/api/src/treasury/routes.ts';
import { prismaCommerceStore } from '../apps/api/src/commerce/index.ts';
const url = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/^indecia_abm_[a-z0-9]+_dev$/.test(url.pathname.slice(1))) throw new Error('Use a disposable local indecia_abm_<id>_dev DB.');
if (!process.env.ABM_BROWSER_MODULE) throw new Error('Set ABM_BROWSER_MODULE to installed Playwright module.');
const { chromium } = await import(process.env.ABM_BROWSER_MODULE);
const db = createDatabase(); const suffix = randomBytes(4).toString('hex');
const password = randomBytes(24).toString('hex'); const login = 'browser_' + suffix;
const role = await db.role.findUniqueOrThrow({ where: { code: 'SUPERADMIN' } });
await db.user.create({ data: { login, roleId: role.id, passwordHash: await hashPassword(password), mustChangePassword: false } });
let app; let browser; const dist = resolve('apps/web/dist');
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path.startsWith('/api/')) {
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      const response = await app.inject({ method: req.method, url: req.url.slice(4), headers: req.headers, ...(chunks.length ? { payload: Buffer.concat(chunks) } : {}) });
      res.writeHead(response.statusCode, response.headers); res.end(response.rawPayload); return;
    }
    const file = resolve(dist, '.' + (path === '/' ? '/index.html' : decodeURIComponent(path)));
    if (!file.startsWith(dist + sep)) { res.statusCode = 403; res.end(); return; }
    res.setHeader('content-type', ({ '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' })[extname(file)] ?? 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.statusCode = 500; res.end('Browser verification failed'); }
});
try {
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const origin = 'http://127.0.0.1:' + server.address().port;
  app = buildApp({ checkDatabase: async () => {}, auth: { store: prismaAuthStore(db), publicOrigin: origin, secureCookies: false }, people: prismaPeopleStore(db), products: prismaProductsStore(db), treasury: prismaTreasuryStore(db), commerce: prismaCommerceStore(db), correctionDatabase: db });
  await app.ready();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } }); page.setDefaultTimeout(12000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const field = name => page.getByLabel(name, { exact: true });
  const row = text => page.getByRole('row').filter({ hasText: text });
  // Desde la serie de la interfaz (11/2026), las acciones de cada fila van en un menú "…" ("Acciones del registro" o "Acciones de {nombre}").
  const rowAction = async (text, label) => { await row(text).getByRole('button', { name: /^Acciones (del registro|de )/ }).click(); await page.getByRole('menuitem', { name: label, exact: true }).click(); };
  // Con un diálogo abierto, el botón de confirmar se busca adentro (el de la cabecera puede llamarse igual, como "Crear cuenta").
  const submit = async (name, method, path) => { const response = page.waitForResponse(r => r.request().method() === method && new URL(r.url()).pathname === '/api' + path); const dialog = page.getByRole('dialog'); await ((await dialog.count()) ? dialog.last().getByRole('button', { name, exact: true }) : button(name)).click(); const r = await response; assert(r.ok(), `${method} ${path}: ${r.status()}`); };
  await page.goto(origin); await field('Usuario').fill(login); await field('Contraseña').fill(password); await button('Ingresar').click();
  // Account/BICA priority: create pending + opening, change to bank, preserve opening.
  await button('Cuentas').click(); await button('Crear cuenta').click(); const accountCode = 'UI_BICA_' + suffix;
  await field('Código de cuenta').fill(accountCode); await field('Nombre de cuenta').fill(accountCode); await field('Tipo de cuenta').selectOption('PROCESSOR_PENDING');
  await field('Registrar saldo inicial ahora').check(); await field('Saldo inicial real').fill('1234.56');
  await submit('Crear cuenta', 'POST', '/accounts'); await row(accountCode).waitFor();
  const account = await db.account.findUniqueOrThrow({ where: { code: accountCode } }); const opening = await db.accountOpening.findFirstOrThrow({ where: { accountId: account.id } });
  await row(accountCode).getByRole('button', { name: 'Editar / deshabilitar', exact: true }).click(); await field('Nuevo tipo de cuenta').selectOption('BANK'); await field('Motivo del cambio de cuenta').fill('Synthetic BICA correction');
  await submit('Guardar cambios de cuenta', 'PATCH', '/accounts/' + account.id); await row(accountCode).getByText('Cuenta bancaria o Mercado Pago', { exact: true }).waitFor();
  assert.deepEqual(await db.accountOpening.findUniqueOrThrow({ where: { id: opening.id } }), opening);
  for (const active of [false, true]) {
    await row(accountCode).getByRole('button', { name: active ? 'Editar / reactivar' : 'Editar / deshabilitar', exact: true }).click(); await field('Cuenta activa').setChecked(active); await field('Motivo del cambio de cuenta').fill('Synthetic account lifecycle'); await submit('Guardar cambios de cuenta', 'PATCH', '/accounts/' + account.id);
    await row(accountCode).getByText(active ? 'Activa' : 'Inactiva', { exact: true }).waitFor();
  }
  await row(accountCode).getByRole('button', { name: 'Borrar', exact: true }).click(); await field('Motivo del cambio de cuenta').fill('Synthetic delete account'); await field('Confirmo que quiero borrar esta cuenta del listado y conservar su historial.').check(); await submit('Confirmar borrado de cuenta', 'DELETE', '/accounts/' + account.id); await row(accountCode).waitFor({ state: 'detached' });
  console.log('PASS: Chromium account lifecycle and BICA pending-to-bank keeps opening exactly.');
  // People.
  await button('Clientes y proveedores').click(); await button('Crear persona').click(); const personName = 'UI Person ' + suffix;
  await field('Nombre').fill(personName); await field('Email').fill('synthetic@example.invalid'); await submit('Guardar persona', 'POST', '/people'); await row(personName).waitFor();
  const person = await db.person.findFirstOrThrow({ where: { name: personName } });
  await rowAction(personName, 'Editar'); await field('Teléfono').fill('123456789'); await submit('Guardar persona', 'PATCH', '/people/' + person.id);
  for (const active of [false, true]) { await rowAction(personName, active ? 'Reactivar' : 'Deshabilitar'); await field('Motivo').fill('Synthetic person lifecycle'); await submit('Confirmar', 'PATCH', '/people/' + person.id + '/status'); assert.equal((await db.person.findUniqueOrThrow({ where: { id: person.id } })).active, active); }
  await rowAction(personName, 'Borrar'); await field('Motivo').fill('Synthetic delete person'); await submit('Confirmar', 'DELETE', '/people/' + person.id); await row(personName).waitFor({ state: 'detached' });
  console.log('PASS: Chromium people create/edit/disable/reactivate/delete.');
  // Products.
  await button('Productos y stock').click(); await button('Crear producto').click(); const productCode = 'UI_PRODUCT_' + suffix; const productName = 'UI Product ' + suffix;
  await field('Código').fill(productCode); await field('Nombre del producto').fill(productName); await field('Precio ($)').fill('10'); await field('Motivo').fill('Synthetic product create'); await submit('Guardar producto', 'POST', '/products'); await row(productCode).waitFor();
  const product = await db.sku.findUniqueOrThrow({ where: { code: productCode } });
  await rowAction(productCode, 'Editar producto'); await field('Precio ($)').fill('12'); await field('Motivo').fill('Synthetic product edit'); await submit('Guardar producto', 'PATCH', '/products/' + product.id + '/details');
  for (const active of [false, true]) { await rowAction(productCode, active ? 'Reactivar' : 'Deshabilitar'); await field('Motivo del cambio').fill('Synthetic product lifecycle'); await submit('Confirmar cambio', 'PATCH', '/products/' + product.id + '/details'); await row(productCode).getByText('Deshabilitado', { exact: true }).waitFor({ state: active ? 'detached' : 'visible' }); }
  await rowAction(productCode, 'Borrar'); await field('Motivo del cambio').fill('Synthetic delete product'); await submit('Confirmar cambio', 'DELETE', '/products/' + product.id); await row(productCode).waitFor({ state: 'detached' });
  console.log('PASS: Chromium products create/edit/disable/reactivate/delete.');
  // Users.
  await button('Usuarios y accesos').click(); await button('Crear usuario').click(); const member = 'ui_member_' + suffix;
  await field('Usuario').fill(member); await field('Contraseña inicial').fill(randomBytes(24).toString('hex')); await submit('Crear usuario', 'POST', '/admin/users'); await row(member).waitFor();
  const user = await db.user.findUniqueOrThrow({ where: { login: member } }); const renamed = member + '_edit';
  await rowAction(member, 'Editar acceso'); await field('Usuario',).last().fill(renamed); await field('Motivo del cambio').fill('Synthetic login edit'); await submit('Confirmar cambio', 'PATCH', '/admin/users/' + user.id); await row(renamed).waitFor();
  for (const active of [false, true]) { await rowAction(renamed, 'Editar acceso'); await field('Cuenta activa').setChecked(active); await field('Motivo del cambio').fill('Synthetic user lifecycle'); await submit('Confirmar cambio', 'PATCH', '/admin/users/' + user.id); await row(renamed).getByText(active ? /^Activo/ : /^Inactivo/).waitFor(); }
  // F3.8 (PR B, decisiones 7 y 8): cerrar sesiones sin desactivar y reiniciar la contraseña, desde el menú de la fila.
  await rowAction(renamed, 'Cerrar sesiones'); await field('Motivo').fill('Synthetic revoke sessions'); await submit('Cerrar sesiones', 'POST', '/admin/users/' + user.id + '/sessions/revoke');
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: user.id } })).active, true, 'Cerrar sesiones no desactiva');
  await rowAction(renamed, 'Reiniciar contraseña'); await field('Contraseña temporal').fill(randomBytes(24).toString('hex')); await field('Motivo').fill('Synthetic password reset'); await submit('Reiniciar contraseña', 'POST', '/admin/users/' + user.id + '/password-reset');
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: user.id } })).mustChangePassword, true, 'El reinicio exige cambiar la contraseña');
  // F3.8 (PR B): ya no se borra: no hay botón "Borrar usuario"; el ciclo termina desactivando la cuenta.
  assert.equal(await row(renamed).getByRole('button', { name: 'Borrar usuario ' + renamed, exact: true }).count(), 0);
  await rowAction(renamed, 'Editar acceso'); await field('Cuenta activa').setChecked(false); await field('Motivo del cambio').fill('Synthetic user disable'); await submit('Confirmar cambio', 'PATCH', '/admin/users/' + user.id); await row(renamed).getByText(/^Inactivo/).waitFor();
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: user.id } })).deletedAt, null);
  console.log('PASS: Chromium users create/edit/disable/reactivate, revoke sessions, reset password and disable (no delete), no page errors.'); assert.deepEqual(errors, []);
} finally { if (browser) await browser.close(); if (app) await app.close(); await new Promise(r => server.close(r)); await db.$disconnect(); }
