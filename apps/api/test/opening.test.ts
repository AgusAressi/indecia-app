import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Prisma } from '@prisma/client';
import { hashPassword } from '../src/auth/routes.js';
import { runOpeningCommand, type OpeningCommandDeps } from '../src/imports/opening-command.js';
import { assertOpeningDatabase, OpeningError, COUNT_TEMPLATE_NOTICE, countQuantity, countTemplateCsv, decodeSource, openingBlocked, parseBalance, parseCsv, parseCutoff, renderActa, sha256, summarizeOpening, type OpeningPlan } from '../src/imports/opening.js';

// F3.7 PR A, unitarios sin base: parseo, cantidades, saldos, corte, guard (CA-MIG-07) y determinismo del acta.
const D = (value: string) => new Prisma.Decimal(value);
const code = (fn: () => unknown) => { try { fn(); return null; } catch (error) { return (error as { code?: string }).code; } };

test('CSV: `;`, BOM, CRLF, comillas y filas vacías', () => {
  assert.deepEqual(parseCsv('\ufeffcodigo;cantidad\r\n1;2\r\n\r\n'), [['codigo', 'cantidad'], ['1', '2'], ['']]);
  assert.deepEqual(parseCsv('a;"b;c ""d""";e\n1;2;3'), [['a', 'b;c "d"', 'e'], ['1', '2', '3']]);
  assert.deepEqual(parseCsv('a;"línea\nnueva"\n'), [['a', 'línea\nnueva']]);
  assert.equal(code(() => parseCsv('a;"sin cerrar\n')), 'INVALID_CSV_QUOTES');
});

test('archivo de Excel en Windows-1252: se lee igual y el SHA es el de los bytes', () => {
  const bytes = Buffer.from([0x63, 0x3b, 0x6e, 0x0a, 0x31, 0x3b, 0xf1, 0x0a]); // "c;n\n1;ñ\n" en Windows-1252
  assert.equal(decodeSource(bytes), 'c;n\n1;ñ\n');
  assert.equal(sha256(bytes), sha256(new Uint8Array(bytes)));
  assert.equal(decodeSource(Buffer.from('c;ñ', 'utf8')), 'c;ñ');
});

test('cantidades del conteo (D-102): enteras por unidad sin coma ni punto, hasta 3 decimales a granel con coma o punto, nunca negativas', () => {
  const q = (raw: string, unit: 'UNIT' | 'KG') => { const r = countQuantity(raw, unit); return 'quantity' in r ? r.quantity.toFixed(unit === 'UNIT' ? 0 : 3) : r.error; };
  assert.equal(q('12', 'UNIT'), '12');
  assert.equal(q('0', 'UNIT'), '0');
  assert.equal(q('2,750', 'KG'), '2.750');
  assert.equal(q('2.5', 'KG'), '2.500');
  assert.equal(q('3', 'KG'), '3.000');
  // Unidades con separador: `1.000` podría ser mil o uno; no se adivina (UNIT_QUANTITY_FORMAT).
  for (const bad of ['1.000', '1,000', '1.0', '1,0', '1.5', '1,5', '1.000,5', '1,000,0', '-1,0']) assert.equal(q(bad, 'UNIT'), 'UNIT_QUANTITY_FORMAT', bad);
  for (const bad of ['-1', 'abc', ' ', '01']) assert.equal(q(bad, 'UNIT'), 'STOCK_QUANTITY_INVALID', bad);
  for (const bad of ['1.2345', '-0.5', '1,2,3', '1.000,5']) assert.equal(q(bad, 'KG'), 'STOCK_QUANTITY_INVALID', bad);
  // Granel: un punto con exactamente 3 dígitos es ambiguo (¿1,5 kg o 1500?); con coma, con 1 o 2 decimales o sin separador, no.
  for (const bad of ['1.500', '12.250']) assert.equal(q(bad, 'KG'), 'BULK_QUANTITY_AMBIGUOUS', bad);
  const grams = countQuantity('0.250', 'KG');
  assert.ok('quantity' in grams && grams.quantity.toString() === '0.25', '0.250 no es ambiguo');
  assert.equal(q('1,500', 'KG'), '1.500');
  assert.equal(q('1.5', 'KG'), '1.500');
  assert.equal(q('1.25', 'KG'), '1.250');
  assert.equal(q('1500', 'KG'), '1500.000');
});

test('saldos: coma o punto, hasta 2 decimales, sin miles; 0 y negativos se distinguen', () => {
  const amount = (raw: string) => { const r = parseBalance(raw); return 'amount' in r ? r.amount.toFixed(2) : r.error; };
  assert.equal(amount('1500,50'), '1500.50');
  assert.equal(amount('320.00'), '320.00');
  assert.equal(amount('7'), '7.00');
  assert.equal(amount('0'), '0.00');
  assert.equal(amount('-0,00'), '0.00');
  assert.equal(amount('-12,3'), '-12.30');
  assert.equal(amount('1,234'), 'BALANCE_DECIMALS');
  assert.equal(amount('1.500,50'), 'INVALID_BALANCE');
  assert.equal(amount('$ 10'), 'INVALID_BALANCE');
  assert.equal(amount(''), 'INVALID_BALANCE');
  assert.equal(amount('12345678901234567'), 'INVALID_BALANCE');
});

test('corte: hora del local (UTC-3) a UTC, formato estricto', () => {
  assert.equal(parseCutoff('2026-12-15T08:00').utc.toISOString(), '2026-12-15T11:00:00.000Z');
  assert.equal(parseCutoff('2026-12-31T22:30').utc.toISOString(), '2027-01-01T01:30:00.000Z');
  for (const bad of ['2026-12-15', '2026-12-15T08:00:00', '2026-12-15 08:00', '2026-02-30T08:00', '2026-12-15T24:00', '2026-13-01T08:00', '2026-12-15T08:00Z']) assert.equal(code(() => parseCutoff(bad)), 'INVALID_CUTOFF', bad);
});

test('CA-MIG-07: sin --real, solo base local *_dev y nunca indecia_dev; con --real, solo `indecia`', () => {
  assert.equal(assertOpeningDatabase('mysql://u:p@127.0.0.1:3317/indecia_opening_test_dev', false), 'indecia_opening_test_dev');
  assert.equal(assertOpeningDatabase('mysql://u:p@localhost/otra_dev', false), 'otra_dev');
  assert.equal(code(() => assertOpeningDatabase('mysql://u:p@127.0.0.1/indecia_dev', false)), 'LOCAL_TEST_DATABASE_REQUIRED');
  assert.equal(code(() => assertOpeningDatabase('mysql://u:p@127.0.0.1/indecia', false)), 'LOCAL_TEST_DATABASE_REQUIRED');
  assert.equal(code(() => assertOpeningDatabase('mysql://u:p@10.0.0.5/prueba_dev', false)), 'LOCAL_TEST_DATABASE_REQUIRED');
  // `seguridad` B1: en minúsculas y con nombre simple.
  for (const name of ['INDECIA_DEV', 'Indecia_Dev', 'prueba-x_dev', 'prueba%20x_dev', '_dev', 'prueba_dev2']) assert.equal(code(() => assertOpeningDatabase(`mysql://u:p@127.0.0.1/${name}`, false)), 'LOCAL_TEST_DATABASE_REQUIRED', name);
  assert.equal(assertOpeningDatabase('mysql://u:p@127.0.0.1/Prueba_DEV', false), 'Prueba_DEV');
  assert.equal(assertOpeningDatabase('mysql://u:p@127.0.0.1/indecia', true), 'indecia');
  assert.equal(assertOpeningDatabase('mysql://u:p@localhost:3306/indecia', true), 'indecia');
  for (const host of ['10.0.0.5', '100.64.1.2', 'servidor-local', 'example.com']) assert.equal(code(() => assertOpeningDatabase(`mysql://u:p@${host}/indecia`, true)), 'REAL_DATABASE_MUST_BE_LOCAL', host);
  for (const name of ['indecia_dev', 'indecia_opening_test_dev', 'Indecia', 'indecia2']) assert.equal(code(() => assertOpeningDatabase(`mysql://u:p@127.0.0.1/${name}`, true)), 'REAL_DATABASE_REQUIRED', name);
  assert.equal(code(() => assertOpeningDatabase(undefined, false)), 'DATABASE_URL_INVALID');
  assert.equal(code(() => assertOpeningDatabase('postgres://u:p@127.0.0.1/x_dev', false)), 'DATABASE_URL_INVALID');
});

const plan = (overrides: Partial<OpeningPlan> = {}): OpeningPlan => ({
  cutoff: parseCutoff('2026-12-15T08:00'), actorLogin: 'superadmin-ficticio', actorId: 1n,
  stock: {
    lines: [
      { rowNumber: 2, skuId: 11n, code: '900001', name: 'Galletitas ficticias', unit: 'UNIT', quantity: D('12'), sourceStock: D('10') },
      { rowNumber: 3, skuId: 12n, code: '900002', name: 'Avena | ficticia', unit: 'KG', quantity: D('2.75'), sourceStock: D('2.75') },
    ],
    notCounted: [{ code: '900003', name: 'Miel ficticia', unit: 'UNIT', sourceStock: D('4') }],
    inactiveNotCounted: [{ code: '900008', name: 'Té inactivo ficticio', unit: 'KG', sourceStock: D('1.123456789012') }],
    blankRows: 3,
    totals: { UNIT: D('12'), KG: D('2.75') },
  },
  customers: { lines: [{ rowNumber: 2, loguisoftId: '990001', customerId: 5n, name: 'Cliente Ficticio Uno', amount: D('1500.5'), creditEnabled: false }], total: D('1500.5'), zeroOmitted: 1 },
  negatives: [], rejections: [], ...overrides,
});
const context = { stockSha: 'a'.repeat(64), customersSha: 'b'.repeat(64), database: 'indecia_opening_test_dev' };

test('acta: determinista (mismo plan → mismo SHA), sin hora de generación y con todo lo que pide el plan', () => {
  const first = renderActa(plan(), context), second = renderActa(plan(), context);
  assert.equal(first, second);
  assert.equal(sha256(first), sha256(second));
  assert.doesNotMatch(first, new RegExp(new Date().toISOString().slice(0, 13)));
  for (const piece of ['`indecia_opening_test_dev`', '2026-12-15 08:00', '2026-12-15T11:00:00.000Z', 'a'.repeat(64), 'b'.repeat(64), '**LISTA PARA APLICAR**',
    '| 900003 | Miel ficticia | unidad | 4 |', '| 900001 | Galletitas ficticias | unidad | 10 | 12 | 2 |', 'Avena \\| ficticia',
    '| 900008 | Té inactivo ficticio | kg | 1.123456789012 |', 'Filas del conteo sin cantidad (no contadas): 3', '1 activos; 1 inactivos',
    '| 990001 | Cliente Ficticio Uno | 5 | $ 1500.50 |', '## Clientes con saldo y sin cuenta corriente habilitada', '¿Habilitar? (Sí / No)', '| 900001 | 11 | Galletitas ficticias | unidad | 12 |',
    'SHA-256 de esta acta (copiarlo a mano de la vista previa): ____', 'Total de saldos: $ 1500.50', '12 unidades y 2.750 kg', 'Firma: ____', '(dueña)', '(Superadmin)']) assert.ok(first.includes(piece), piece);
  // Cambia el corte, un archivo o la base → cambia el SHA.
  assert.notEqual(sha256(renderActa(plan({ cutoff: parseCutoff('2026-12-15T08:01') }), context)), sha256(first));
  assert.notEqual(sha256(renderActa(plan(), { ...context, stockSha: 'c'.repeat(64) })), sha256(first));
  assert.notEqual(sha256(renderActa(plan(), { ...context, database: 'indecia' })), sha256(first));
  // `seguridad` M2: los ids internos entran en el SHA.
  const other = plan(); other.customers.lines[0]!.customerId = 6n;
  assert.notEqual(sha256(renderActa(other, context)), sha256(first));
  const otherSku = plan(); otherSku.stock.lines[0]!.skuId = 99n;
  assert.notEqual(sha256(renderActa(otherSku, context)), sha256(first));
});

test('CA-MIG-06 (acta): un saldo negativo frena y aparece aparte, con el nombre solo en el acta y no en el resumen', () => {
  const blocked = plan({ negatives: [{ rowNumber: 4, loguisoftId: '990005', name: 'Cliente Ficticio Cinco', amount: D('-80') }] });
  assert.equal(openingBlocked(blocked), true);
  const acta = renderActa(blocked, context);
  assert.ok(acta.includes('**NO SE PUEDE APLICAR** (0 rechazo(s), 1 saldo(s) negativo(s))'));
  assert.ok(acta.includes('| 4 | 990005 | Cliente Ficticio Cinco | $ -80.00 |'));
  const summary = JSON.stringify(summarizeOpening(blocked));
  for (const secret of ['Cliente Ficticio', '990005', '990001']) assert.equal(summary.includes(secret), false, secret);
  assert.equal(summarizeOpening(blocked).rejections.negativeBalances, 1);
});

test('plantilla del conteo: todas las filas con cantidad vacía, ordenadas, con BOM y comillas donde hace falta', () => {
  const csv = countTemplateCsv([{ code: '900010', name: 'Té; "verde"', unit: 'KG' }, { code: '900002', name: 'Avena', unit: 'UNIT' }, { code: '900003', name: 'Sin clasificar', unit: 'PENDING' }]);
  // D-145: arriba, el aviso de la coma decimal.
  assert.equal(csv, `\ufeff${COUNT_TEMPLATE_NOTICE}\ncodigo;nombre;unidad;cantidad\n900002;Avena;unidad;\n900003;Sin clasificar;pendiente;\n900010;"Té; ""verde""";kg;\n`);
  assert.equal(COUNT_TEMPLATE_NOTICE, '# Usá coma para los decimales: 1,5');
  assert.deepEqual(parseCsv(csv)[4], ['900010', 'Té; "verde"', 'kg', '']);
});

// ── CLI (revisor, mejora 7): todos los controles antes de abrir la base ──
const checkout = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const sandbox = () => mkdtempSync(join(tmpdir(), 'apertura-ficticia-'));
const noDatabase = () => { throw new Error('NO_DEBERIA_ABRIR_LA_BASE'); };
const deps = (overrides: Partial<OpeningCommandDeps> = {}): OpeningCommandDeps => ({
  databaseUrl: 'mysql://u:p@127.0.0.1/indecia_opening_test_dev', checkout, stdinIsTTY: false,
  ask: async () => { throw new Error('NO_DEBERIA_PREGUNTAR'); }, openDatabase: noDatabase as never, log: () => {}, warn: () => {}, ...overrides,
});
const files = () => {
  const dir = sandbox(), stock = join(dir, 'conteo.csv'), customers = join(dir, 'saldos.csv'), acta = join(dir, 'acta.md');
  writeFileSync(stock, 'codigo;cantidad\n900001;1\n'); writeFileSync(customers, 'loguisoft_id;saldo\n990001;10\n'); writeFileSync(acta, '# Acta ficticia\n');
  return { dir, stock, customers, acta, args: ['--stock', stock, '--customers', customers, '--cutoff', '2026-11-30T20:00', '--actor', 'opening-sa'] };
};
const cliCode = async (argv: string[], overrides: Partial<OpeningCommandDeps> = {}) => {
  try { await runOpeningCommand(argv, deps(overrides)); return 'OK'; } catch (error) { return error instanceof OpeningError ? error.code : (error as Error).message; }
};

test('CA-MIG-07 en el CLI: el guard de base corre antes de abrir la base, en los tres subcomandos', async () => {
  const f = files(), sha = sha256(readFileSync(f.acta));
  const dev = { databaseUrl: 'mysql://u:p@127.0.0.1/indecia_dev' };
  assert.equal(await cliCode(['template', join(f.dir, 'plantilla.csv')], dev), 'LOCAL_TEST_DATABASE_REQUIRED');
  assert.equal(await cliCode(['preview', ...f.args, '--acta', join(f.dir, 'nueva.md')], dev), 'LOCAL_TEST_DATABASE_REQUIRED');
  assert.equal(await cliCode(['apply', ...f.args, '--acta', f.acta, '--acta-sha', sha], dev), 'LOCAL_TEST_DATABASE_REQUIRED');
  assert.equal(await cliCode(['apply', ...f.args, '--acta', f.acta, '--acta-sha', sha, '--real']), 'REAL_DATABASE_REQUIRED');
  assert.equal(await cliCode(['apply', ...f.args, '--acta', f.acta, '--acta-sha', sha, '--real'], { databaseUrl: 'mysql://u:p@100.64.1.2/indecia' }), 'REAL_DATABASE_MUST_BE_LOCAL');
});

test('CLI: archivos fuera del repo, acta sin pisar nada y distinta de los archivos fuente (`seguridad` B2)', async () => {
  const f = files();
  const sample = join(checkout, 'docs', 'changes', '2026-12-f3-7-migracion', 'muestras', 'conteo-ejemplo.csv');
  assert.equal(await cliCode(['preview', '--stock', sample, ...f.args.slice(2), '--acta', join(f.dir, 'nueva.md')]), 'SOURCE_MUST_STAY_OUTSIDE_REPOSITORY');
  assert.equal(await cliCode(['preview', ...f.args, '--acta', join(checkout, 'acta-ficticia.md')]), 'OUTPUT_MUST_STAY_OUTSIDE_REPOSITORY');
  assert.equal(await cliCode(['preview', ...f.args, '--acta', f.acta]), 'OUTPUT_ALREADY_EXISTS');
  assert.equal(await cliCode(['preview', ...f.args, '--acta', f.stock]), 'ACTA_PATH_IS_SOURCE');
  assert.equal(await cliCode(['template', f.stock]), 'OUTPUT_ALREADY_EXISTS');
  let linked = false;
  try { symlinkSync(join(f.dir, 'no-existe.md'), join(f.dir, 'enlace.md')); linked = true; } catch { /* Windows sin permiso para crear enlaces: se saltea */ }
  if (linked) assert.equal(await cliCode(['preview', ...f.args, '--acta', join(f.dir, 'enlace.md')]), 'OUTPUT_IS_SYMLINK');
  assert.equal(await cliCode(['apply', ...f.args, '--acta', f.acta]), 'INVALID_ARGUMENTS'); // sin --acta-sha
});

test('CLI apply: ACTA_FILE_MISMATCH, sin terminal se niega, la frase lleva el SHA y la contraseña se verifica antes de aplicar (`seguridad` M1, B4)', async () => {
  const f = files(), sha = sha256(readFileSync(f.acta)), real = { databaseUrl: 'mysql://u:p@127.0.0.1/indecia' };
  const apply = ['apply', ...f.args, '--acta', f.acta, '--acta-sha', sha, '--real'];
  assert.equal(await cliCode(['apply', ...f.args, '--acta', f.acta, '--acta-sha', 'a'.repeat(64)]), 'ACTA_FILE_MISMATCH');
  assert.equal(await cliCode(apply, real), 'REAL_CONFIRMATION_REQUIRES_TTY');
  const asked: { question: string; hidden: boolean }[] = [];
  const answers = (...values: string[]) => async (question: string, options: { hidden: boolean }) => { asked.push({ question, hidden: options.hidden }); return values.shift() ?? ''; };
  assert.equal(await cliCode(apply, { ...real, stdinIsTTY: true, ask: answers('APLICAR APERTURA EN indecia') }), 'REAL_CONFIRMATION_MISMATCH');
  assert.ok(asked[0]!.question.includes(`APLICAR APERTURA EN indecia ${sha.slice(0, 8)}`));
  // Base falsa: tiene el usuario con su hash, y aplicar (abrir una transacción) la hace fallar.
  const passwordHash = await hashPassword('clave-ficticia-correcta');
  let transactions = 0;
  const fakeDb = () => ({ user: { findUnique: async () => ({ passwordHash, active: true, deletedAt: null }) }, $transaction: async () => { transactions++; throw new Error('APLICAR'); }, $disconnect: async () => {} }) as never;
  const phrase = `APLICAR APERTURA EN indecia ${sha.slice(0, 8)}`;
  asked.length = 0;
  assert.equal(await cliCode(apply, { ...real, stdinIsTTY: true, ask: answers(phrase, 'clave-incorrecta'), openDatabase: fakeDb }), 'ACTOR_AUTH_FAILED');
  assert.deepEqual(asked.map(a => a.hidden), [false, true], 'la contraseña se pide sin eco');
  assert.equal(transactions, 0, 'con la contraseña mal no se intenta aplicar');
  assert.equal(await cliCode(apply, { ...real, stdinIsTTY: true, ask: answers(phrase, 'clave-ficticia-correcta'), openDatabase: fakeDb }), 'APLICAR');
  assert.equal(transactions, 1);
  // Sin --real no se pide ni frase ni contraseña (ensayos con datos ficticios).
  assert.equal(await cliCode(['apply', ...f.args, '--acta', f.acta, '--acta-sha', sha], { openDatabase: fakeDb }), 'APLICAR');
});
