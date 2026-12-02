// Restauración de prueba (D-146, CP-SEG-21): se niega con las bases reales y compara conteos y controles puntuales.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, it as test } from 'node:test';
import { parseChecks } from '../respaldo-lib.mjs';
import { checkTargetDatabase, compareChecks, compareCounts, installSecretCleanup, loadFailure, MIGRATION_NAME_RE, parseCountsLine, parseRestoreArgs, promptHidden, runRestore } from '../restaurar-lib.mjs';
import { CHECKS, COUNTS, fake, IDENTITY, MARKER, setupBackup } from './helpers.mjs';

const recorded = { sales: 120, stockMovements: 450, customers: 30, lastSaleId: 118, tables: 4 };
const AGE = path.resolve(fake('age')), MYSQL = path.resolve(fake('mysql'));
const baseArgs = ['--archivo', 'a.sql.gz.age', '--mysql-opciones', 'o.cnf', '--age', AGE, '--mysql', MYSQL];

describe('restaurar.mjs', { concurrency: 6 }, () => {
  test('se niega con indecia o indecia_dev (en cualquier combinación de mayúsculas) y con nombres raros', () => {
    for (const name of ['indecia', 'INDECIA', 'Indecia_Dev', 'indecia_dev']) assert.match(checkTargetDatabase(name), /base real/);
    for (const name of ['', 'x;DROP', 'a b', 'indecia`', 'x'.repeat(65)]) assert.match(checkTargetDatabase(name), /letras, números/);
    assert.equal(checkTargetDatabase('indecia_restore_prueba'), null);
    assert.match(parseRestoreArgs([...baseArgs, '--base', 'indecia']).problems.join(), /base real/);
    assert.match(parseRestoreArgs([...baseArgs, '--base', 'indecia_dev']).problems.join(), /base real/);
    assert.deepEqual(parseRestoreArgs(baseArgs).problems, []);
    assert.equal(parseRestoreArgs(baseArgs).options.base, 'indecia_restore_prueba');
    assert.match(parseRestoreArgs([]).problems.join(), /falta --archivo.*falta --mysql-opciones/);
    assert.match(parseRestoreArgs(['--archivo', 'a.sql', '--mysql-opciones', 'o.cnf', '--age', AGE, '--mysql', MYSQL]).problems.join(), /\.sql\.gz\.age/);
  });

  test('--age y --mysql con ruta completa; --sha256-prefijo con 16 hex', () => {
    const problems = argv => parseRestoreArgs(argv).problems.join(' | ');
    assert.match(problems(['--archivo', 'a.sql.gz.age', '--mysql-opciones', 'o.cnf', '--age', 'age.exe', '--mysql', MYSQL]), /--age con la ruta completa/);
    assert.match(problems(['--archivo', 'a.sql.gz.age', '--mysql-opciones', 'o.cnf', '--age', AGE, '--mysql', 'mysql']), /--mysql con la ruta completa/);
    assert.match(problems([...baseArgs, '--sha256-prefijo', 'xyz']), /sha256/);
    assert.equal(parseRestoreArgs([...baseArgs, '--sha256-prefijo', 'ABCDEF0123456789']).options.sha256Prefix, 'abcdef0123456789');
  });

  test('runRestore también se niega con indecia aunque no pase por los argumentos', async () => {
    const lines = [];
    const outcome = await runRestore({ options: { archivo: 'x.age', mysqlOpciones: 'o', base: 'indecia', age: AGE, mysql: MYSQL },
      spawnFn: () => { throw new Error('no tenía que lanzar ningún proceso'); }, readSecret: async () => IDENTITY, out: line => lines.push(line) });
    assert.equal(outcome.ok, false);
    assert.match(lines.join('\n'), /NO SE RESTAURÓ: .*base real/);
  });

  test('comparación de conteos: exacta, o dentro del rango si cambiaron durante el volcado', () => {
    assert.ok(compareCounts(recorded, { ...recorded }).every(row => row.ok));
    const off = compareCounts(recorded, { ...recorded, sales: 119 });
    assert.deepEqual(off.filter(row => !row.ok).map(row => [row.field, row.expected, row.actual]), [['sales', '120', 119]]);
    const ranged = { ...recorded, upTo: { ...recorded, sales: 122, lastSaleId: 120 } };
    assert.ok(compareCounts(ranged, { ...recorded, sales: 121, lastSaleId: 119 }).every(row => row.ok));
    assert.equal(compareCounts(ranged, { ...recorded, sales: 123 }).find(row => row.field === 'sales').ok, false);
    assert.equal(compareCounts(ranged, { ...recorded }).find(row => row.field === 'sales').expected, '120 a 122');
    assert.equal(compareCounts(recorded, null).every(row => !row.ok), true);
  });

  test('controles puntuales: iguales, distintos, y el de antes o el de después si hubo actividad', () => {
    const before = parseChecks(CHECKS.join('\n'));
    const ok = rows => rows.every(row => row.ok);
    assert.ok(ok(compareChecks({ checks: before }, before)));
    const changed = structuredClone(before);
    changed.stock[0].quantity = '11.500';
    changed.balances[2].balance = '0.00';
    changed.lastShift.countedCash = '-';
    const rows = compareChecks({ checks: before }, changed);
    assert.deepEqual(rows.filter(row => !row.ok).map(row => row.text), ['stock del SKU 45', 'saldo del cliente 3', 'último turno (id 88): estado y caja']);
    // Los textos nunca llevan importes ni cantidades.
    assert.ok(!rows.some(row => /12\.500|11\.500|250\.50|24990|34567/.test(row.text)));
    // Con actividad durante el volcado: vale cualquiera de los dos.
    const after = structuredClone(before);
    after.stock[0].quantity = '11.500';
    after.lastDay.sales = '13';
    after.lastDay.total = '35000.00';
    const both = { checks: before, checksUpTo: after };
    assert.ok(ok(compareChecks(both, before)));
    assert.ok(ok(compareChecks(both, after)));
    const mixedDay = structuredClone(before);
    mixedDay.lastDay.sales = '13'; // cantidad de después con total de antes: no es ninguna de las dos fotos
    assert.equal(compareChecks(both, mixedDay)[0].ok, false);
    // Un cliente que no aparece en lo restaurado no coincide.
    const missing = structuredClone(before);
    missing.balances.pop();
    assert.equal(compareChecks({ checks: before }, missing).find(row => row.text === 'saldo del cliente 3').ok, false);
    // Respaldo sin ventas ni turnos.
    const empty = { lastDay: null, stock: [], balances: [], lastShift: null };
    assert.ok(ok(compareChecks({ checks: empty }, empty)));
  });

  test('línea de conteos: la última del respaldo, y nada si falta o está mal', () => {
    const checks = parseChecks(CHECKS.join('\n'));
    const line = `-- indecia-backup-counts: ${JSON.stringify({ ...recorded, checks })}`;
    assert.deepEqual(parseCountsLine(`INSERT ...;\n-- Dump completed\n\n${line}\n`), { ...recorded, checks });
    assert.equal(parseCountsLine('-- Dump completed\n'), null);
    assert.equal(parseCountsLine('-- indecia-backup-counts: {"sales":"1"}\n'), null);
    assert.equal(parseCountsLine('-- indecia-backup-counts: {roto\n'), null);
    // Claves que terminarían en un SQL: se validan igual que en el respaldo.
    const evil = structuredClone(checks);
    evil.stock[0].skuId = '45) OR (1=1';
    assert.equal(parseCountsLine(`-- indecia-backup-counts: ${JSON.stringify({ ...recorded, checks: evil })}\n`), null);
    const float = structuredClone(checks);
    float.balances[0].balance = 1500;
    assert.equal(parseCountsLine(`-- indecia-backup-counts: ${JSON.stringify({ ...recorded, checks: float })}\n`), null);
  });

  test('nombre de la migración: el formato de Prisma, sin recortes', () => {
    assert.ok(MIGRATION_NAME_RE.test('202612010001_f3_1_anonymization'));
    assert.ok(MIGRATION_NAME_RE.test('20261116000200_tasks'));
    for (const bad of ['202612010001', 'x_tasks', '202612010001_Tasks', "202612010001_a'; DROP", `202612010001_${'a'.repeat(201)}`]) assert.ok(!MIGRATION_NAME_RE.test(bad), bad);
  });

  test('la clave se lee sin eco de la terminal', async () => {
    const input = new PassThrough(), output = new PassThrough();
    let echoed = '';
    output.on('data', chunk => { echoed += chunk; });
    const pending = promptHidden('Clave: ', { input, output });
    input.write(`${IDENTITY}X\u007f\r`);
    assert.equal(await pending, IDENTITY);
    assert.ok(!echoed.includes('AGE-SECRET'));
  });

  test('Ctrl+C (o cerrar la ventana) borra la carpeta de la clave antes de salir', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indecia-restaurar-test-'));
    fs.writeFileSync(path.join(dir, 'identidad.txt'), IDENTITY);
    const exits = [];
    // Una señal inventada para no disparar los manejadores reales del proceso de tests.
    const remove = installSecretCleanup(dir, { exit: code => exits.push(code), signals: ['INDECIA_TEST_SIGNAL'] });
    process.emit('INDECIA_TEST_SIGNAL');
    remove();
    assert.ok(!fs.existsSync(dir));
    assert.deepEqual(exits, [130]);
    assert.equal(process.listenerCount('INDECIA_TEST_SIGNAL'), 0);
  });

  test('falla de la carga: solo el número de error y el código, nunca el resto de la línea', () => {
    const text = loadFailure({ code: 1, stderr: "ERROR 1366 (HY000) at line 812: Incorrect string value: 'Juana Pérez' ... 1500.00\n" });
    assert.equal(text, 'ERROR 1366, código 1');
    assert.equal(loadFailure({ code: 1, stderr: 'algo raro con Juana Pérez' }), 'código 1');
    assert.equal(loadFailure({ code: null, timedOut: true, stderr: '' }), 'se cortó por tiempo');
  });

  test('las señales por defecto incluyen SIGHUP (cerrar la consola en Windows)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indecia-restaurar-test-'));
    const before = process.listenerCount('SIGHUP');
    const remove = installSecretCleanup(dir, { exit: () => {} });
    assert.equal(process.listenerCount('SIGHUP'), before + 1);
    remove();
    assert.equal(process.listenerCount('SIGHUP'), before);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  async function backupFile(t, scenario = {}) {
    const env = setupBackup(t, { scenario });
    const outcome = await env.run();
    assert.equal(outcome.result, 'OK');
    return { env, archivo: env.filesIn(path.join(env.dirs.drive, 'Indecia-respaldos', 'diarios'))[0], outcome };
  }
  const restoreOptions = (env, archivo, extra = {}) => ({ archivo, mysqlOpciones: env.mysqlOptionsFile, base: 'indecia_restore_prueba', age: AGE, mysql: MYSQL, ...extra });
  // Sin manejadores de señales reales dentro del proceso de tests.
  const noSignals = { signals: [] };

  test('de punta a punta: descifra, descomprime y carga en streaming; controles en verde; borra la identidad', async t => {
    const { env, archivo, outcome: backup } = await backupFile(t, { restoredCounts: COUNTS, lastMigration: '202612010001_f3_1_anonymization' });
    const lines = [];
    const outcome = await runRestore({ options: restoreOptions(env, archivo, { sha256Prefix: backup.detail.sha256Prefix }), spawnFn: env.spawnFn,
      readSecret: async () => IDENTITY.toLowerCase(), out: line => lines.push(line), cleanupOptions: noSignals });
    const text = lines.join('\n');
    assert.equal(outcome.ok, true, text);
    const records = env.records();
    const load = records.find(entry => entry.tool === 'mysql' && entry.tag === 'load');
    assert.equal(load.database, 'indecia_restore_prueba');
    assert.deepEqual(load.args, [`--defaults-file=${env.mysqlOptionsFile}`, '--default-character-set=utf8mb4', '--one-database', 'indecia_restore_prueba']);
    assert.equal(load.hasMarker, true);
    assert.equal(load.hasTrailer, true);
    const decrypt = records.find(entry => entry.tool === 'age-decrypt');
    assert.equal(decrypt.identityOk, true);
    assert.equal(records.find(entry => entry.tool === 'age-identity-after-first-chunk').exists, false, 'la identidad se borra apenas age devuelve datos');
    assert.ok(!fs.existsSync(path.dirname(decrypt.identityFile)), 'y la carpeta temporal, al terminar');
    assert.ok(records.some(entry => entry.tag === 'indecia-restore:create' && entry.sql.includes('CREATE DATABASE `indecia_restore_prueba`')));
    // Los controles puntuales se consultan en la base de prueba con las claves del respaldo.
    const restoreChecks = records.find(entry => entry.tag === 'indecia-backup:checks' && entry.database === 'indecia_restore_prueba');
    assert.match(restoreChecks.sql, /`skuId` IN \(45, 44, 40, 33, 21\)/);
    assert.match(text, /sha256: coincide/);
    assert.match(text, /\[OK\] {4}tablas: 4 restauradas, 4 en el respaldo, 4 anotadas/);
    assert.match(text, /\[OK\] {4}ventas: 120 \(respaldo: 120\)/);
    assert.match(text, /\[OK\] {4}ventas del 2026-12-02, último día con ventas/);
    assert.match(text, /\[OK\] {4}stock del SKU 21/);
    assert.match(text, /\[OK\] {4}saldo del cliente 3/);
    assert.match(text, /\[OK\] {4}último turno \(id 88\)/);
    assert.match(text, /última migración aplicada: 202612010001_f3_1_anonymization/);
    assert.match(text, /TODO EN VERDE · tardó \d+ min \d+ s/);
    assert.match(text, /npx prisma migrate status/);
    assert.match(text, /Entrar a la app contra indecia_restore_prueba, escuchando solo en 127\.0\.0\.1 y sin correo/);
    assert.match(text, /DROP DATABASE `indecia_restore_prueba`/);
    for (const forbidden of [MARKER, 'AGE-SECRET', '34567.89', '1500.00', '12.500']) assert.ok(!text.includes(forbidden), forbidden);
  });

  test('si lo restaurado no coincide con lo anotado, el control queda en rojo', async t => {
    const restoredChecks = CHECKS.map(line => (line.startsWith('customer\t9\t') ? 'customer\t9\t1499.99' : line));
    const { env, archivo } = await backupFile(t, { restoredCounts: [119, ...COUNTS.slice(1)], restoredChecks });
    const lines = [];
    const outcome = await runRestore({ options: restoreOptions(env, archivo), spawnFn: env.spawnFn, readSecret: async () => IDENTITY, out: line => lines.push(line), cleanupOptions: noSignals });
    assert.equal(outcome.ok, false);
    assert.match(lines.join('\n'), /\[FALLA\] ventas: 119 \(respaldo: 120\)/);
    assert.match(lines.join('\n'), /\[FALLA\] saldo del cliente 9/);
    assert.match(lines.join('\n'), /HAY CONTROLES EN ROJO/);
  });

  test('un nombre de migración raro se muestra como inválido, sin copiarlo', async t => {
    const { env, archivo } = await backupFile(t, { restoredCounts: COUNTS, lastMigration: "x'; DROP TABLE y" });
    const lines = [];
    const outcome = await runRestore({ options: restoreOptions(env, archivo), spawnFn: env.spawnFn, readSecret: async () => IDENTITY, out: line => lines.push(line), cleanupOptions: noSignals });
    assert.equal(outcome.ok, false);
    assert.match(lines.join('\n'), /\[FALLA\] última migración aplicada: nombre inválido/);
    assert.ok(!lines.join('\n').includes('DROP TABLE y'));
  });

  test('con un sha256 distinto al del log no pide la clave ni toca MySQL', async t => {
    const { env, archivo } = await backupFile(t);
    const digest = createHash('sha256').update(fs.readFileSync(archivo)).digest('hex');
    const wrong = digest.startsWith('0') ? '1'.repeat(16) : '0'.repeat(16);
    const lines = [];
    let asked = false;
    const before = env.records().length;
    const outcome = await runRestore({ options: restoreOptions(env, archivo, { sha256Prefix: wrong }), spawnFn: env.spawnFn, readSecret: async () => { asked = true; return IDENTITY; }, out: line => lines.push(line), cleanupOptions: noSignals });
    assert.equal(outcome.ok, false);
    assert.equal(asked, false);
    assert.equal(env.records().length, before);
    assert.match(lines.join('\n'), /no es el mismo archivo/);
  });

  test('un error inesperado después de crear la base lleva el nombre de la base para el DROP a mano', async t => {
    const { env, archivo } = await backupFile(t);
    const spawnFn = (command, args, options) => {
      if (args[0] === '-d') throw new Error('falla inesperada');
      return env.spawnFn(command, args, options);
    };
    await assert.rejects(runRestore({ options: restoreOptions(env, archivo), spawnFn, readSecret: async () => IDENTITY, out: () => {}, cleanupOptions: noSignals }),
      error => error.restoreDatabase === 'indecia_restore_prueba');
  });

  test('con la clave equivocada no carga nada y borra la identidad temporal', async t => {
    const { env, archivo } = await backupFile(t);
    const lines = [];
    const outcome = await runRestore({ options: restoreOptions(env, archivo), spawnFn: env.spawnFn, readSecret: async () => `AGE-SECRET-KEY-1${'P'.repeat(58)}`, out: line => lines.push(line), cleanupOptions: noSignals });
    assert.equal(outcome.ok, false);
    assert.match(lines.join('\n'), /age no pudo descifrar/);
    const decrypt = env.records().find(entry => entry.tool === 'age-decrypt');
    assert.ok(!fs.existsSync(decrypt.identityFile));
  });

  test('una clave con formato inválido se rechaza antes de crear la base', async t => {
    const { env, archivo } = await backupFile(t);
    const outcome = await runRestore({ options: restoreOptions(env, archivo), spawnFn: env.spawnFn, readSecret: async () => 'AGE-SECRET-KEY-1-mal', out: () => {}, cleanupOptions: noSignals });
    assert.equal(outcome.ok, false);
    assert.ok(!env.records().some(entry => entry.tag === 'indecia-restore:create'));
  });

  test('si la base de prueba ya existe, no la toca', async t => {
    const { env, archivo } = await backupFile(t, { dbExists: true });
    const lines = [];
    const outcome = await runRestore({ options: restoreOptions(env, archivo), spawnFn: env.spawnFn, readSecret: async () => IDENTITY, out: line => lines.push(line), cleanupOptions: noSignals });
    assert.equal(outcome.ok, false);
    assert.match(lines.join('\n'), /ya existe/);
    assert.ok(!env.records().some(entry => entry.tag === 'indecia-restore:create' || entry.tool === 'age-decrypt'));
  });
});
