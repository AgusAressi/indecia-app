// Respaldo cifrado (D-146, `06` §4.9, `08` §7, CP-SEG-19/22): tests con mysqldump, mysql, age y rclone falsos.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it as test } from 'node:test';
import zlib from 'node:zlib';
import { buildChecksSql, buildDetail, buildPriorSql, buildRunSql, checksKeys, commercialDate, countsTrailer, dumpCompleted, ERROR_CODES, installInProgress, parseChecks, sanitizeLine, sqlString, validateConfig } from '../respaldo-lib.mjs';
import { CHECKS, COUNTS, MARKER, RECIPIENTS, SECRET, TOKEN, IDENTITY, runStatements, setupBackup } from './helpers.mjs';
import { FAKE_AGE_HEADER, xor } from './fakes/codec.mjs';

const decrypt = file => zlib.gunzipSync(xor(fs.readFileSync(file).subarray(FAKE_AGE_HEADER.length))).toString('utf8');
const rcloneCalls = (records, command) => records.filter(entry => entry.tool === 'rclone' && entry.command === command);
const uploadedFolders = records => rcloneCalls(records, 'copyto').map(entry => entry.args.at(-1).split('/').slice(-2)[0]);

/** Ningún archivo de estas carpetas tiene el SQL en claro, ni es un gzip sin cifrar. */
function assertNoCleartext(env, dirs) {
  for (const dir of dirs) {
    for (const file of env.filesIn(dir)) {
      const content = fs.readFileSync(file);
      assert.ok(!content.includes(MARKER), `SQL en claro en ${path.basename(file)}`);
      assert.ok(!(content[0] === 0x1f && content[1] === 0x8b), `gzip sin cifrar en ${path.basename(file)}`);
      let unzipped = Buffer.alloc(0);
      try { unzipped = zlib.gunzipSync(content); } catch { /* no es gzip */ }
      assert.ok(!unzipped.includes(MARKER));
    }
  }
}

function assertLogClean(env) {
  const log = env.logText();
  // Además de secretos y datos del volcado, ningún importe de los controles puntuales (van solo dentro del cifrado).
  for (const forbidden of [SECRET, TOKEN, MARKER, 'Cliente ficticio', '1234.56', '34567.89', '1500.00', '24990.00', '12.500', 'C:\\Users\\agus', 'rclone.conf', 'mysql.cnf', 'AGE-SECRET-KEY', env.root]) {
    assert.ok(!log.includes(forbidden), `el log tiene "${forbidden}"`);
  }
}

// Cada prueba arma su carpeta temporal y sus procesos falsos: se pueden correr en paralelo.
describe('respaldo.mjs', { concurrency: 6 }, () => {
  test('camino OK: vuelca, cifra para los dos destinatarios, sube a diarios/mensuales/anuales y anota OK', async t => {
    const env = setupBackup(t);
    const outcome = await env.run();
    const records = env.records();
    assert.equal(outcome.result, 'OK');
    assert.equal(outcome.exitCode, 0);
    assert.deepEqual(outcome.detail.counts, { sales: COUNTS[0], stockMovements: COUNTS[1], customers: COUNTS[2], lastSaleId: COUNTS[3] });
    assert.equal(outcome.detail.uploaded, true);
    assert.equal(outcome.detail.localCopy, null);
    assert.equal(outcome.detail.errorCode, null);

    // mysqldump con las opciones del plan, sin --databases.
    const dump = records.find(entry => entry.tool === 'mysqldump');
    assert.deepEqual(dump.args, [`--defaults-file=${env.mysqlOptionsFile}`, '--single-transaction', '--quick', '--no-tablespaces',
      '--hex-blob', '--set-gtid-purged=OFF', '--default-character-set=utf8mb4', '--triggers', 'indecia']);
    assert.equal(dump.runningLock, true, 'mientras vuelca existe respaldo-en-curso.lock');
    assert.ok(records.filter(entry => entry.tool === 'mysql').every(entry => entry.args[0] === `--defaults-file=${env.mysqlOptionsFile}`));
    assert.ok(!fs.existsSync(path.join(env.dirs.work, 'respaldo-en-curso.lock')), 'y al terminar se borra');
    assert.deepEqual(records.find(entry => entry.tool === 'age-encrypt').recipients, RECIPIENTS);

    // Primer OK del mes y del año: va a las tres carpetas, con --immutable.
    assert.deepEqual(uploadedFolders(records), ['diarios', 'mensuales', 'anuales']);
    for (const call of rcloneCalls(records, 'copyto')) {
      assert.ok(call.args.includes('--immutable'));
      assert.deepEqual(call.args.slice(call.args.indexOf('--retries'), call.args.indexOf('--retries') + 2), ['--retries', '3']);
    }
    const daily = env.filesIn(path.join(env.dirs.drive, 'Indecia-respaldos', 'diarios'));
    assert.equal(daily.length, 1);
    assert.match(path.basename(daily[0]), /^indecia-2026-12-02-23\d{4}\.sql\.gz\.age$/);
    const bytes = fs.readFileSync(daily[0]);
    assert.equal(outcome.detail.sizeBytes, bytes.length);
    assert.equal(outcome.detail.sha256Prefix, createHash('sha256').update(bytes).digest('hex').slice(0, 16));

    // Lo cifrado tiene el volcado completo y, al final, la línea de conteos.
    const sql = decrypt(daily[0]);
    assert.ok(sql.includes(MARKER));
    assert.match(sql, /-- Dump completed on [^\n]+\n\n-- indecia-backup-counts: \{"sales":120,"stockMovements":450,"customers":30,"lastSaleId":118,"tables":4,"checks":\{[^\n]+\}\}\n$/);
    // Controles puntuales: dentro del cifrado, con importes como texto; nunca en detail.
    const trailer = JSON.parse(sql.trim().split('\n').at(-1).slice('-- indecia-backup-counts: '.length));
    assert.deepEqual(trailer.checks, {
      lastDay: { date: '2026-12-02', sales: '12', total: '34567.89' },
      stock: [{ skuId: '45', quantity: '12.500' }, { skuId: '44', quantity: '3.000' }, { skuId: '40', quantity: '-1.250' }, { skuId: '33', quantity: '0.000' }, { skuId: '21', quantity: '7.000' }],
      balances: [{ customerId: '9', balance: '1500.00' }, { customerId: '7', balance: '0.00' }, { customerId: '3', balance: '250.50' }],
      lastShift: { id: '88', status: 'CONFIRMED', openingCash: '10000.00', expectedCash: '25000.00', countedCash: '24990.00' },
    });
    assert.equal(trailer.checksUpTo, undefined);
    assert.ok(!JSON.stringify(outcome.detail).includes('34567'));
    // Antes del volcado elige; después repite exactamente las mismas claves.
    const checkQueries = records.filter(entry => entry.tag === 'indecia-backup:checks');
    assert.equal(checkQueries.length, 2);
    assert.match(checkQueries[0].sql, /ORDER BY `skuId` DESC LIMIT 5/);
    assert.match(checkQueries[1].sql, /`businessDate` = '2026-12-02'/);
    assert.match(checkQueries[1].sql, /`skuId` IN \(45, 44, 40, 33, 21\)/);
    assert.match(checkQueries[1].sql, /c\.`customerId` IN \(9, 7, 3\)/);
    assert.match(checkQueries[1].sql, /WHERE `id` = 88/);

    // Retención: una sola, solo sobre diarios/, a la papelera.
    const deletes = rcloneCalls(records, 'delete');
    assert.equal(deletes.length, 1);
    assert.equal(deletes[0].args.at(-1), 'indecia-drive:Indecia-respaldos/diarios');
    assert.ok(deletes[0].args.includes('--drive-use-trash=true'));
    assert.deepEqual(deletes[0].args.slice(deletes[0].args.indexOf('--min-age'), deletes[0].args.indexOf('--min-age') + 2), ['--min-age', '31d']);

    // ScheduledRun: RUNNING al empezar, OK al terminar, con el detail del contrato.
    const statements = runStatements(records);
    assert.deepEqual(statements.map(statement => statement.result), ['RUNNING', 'OK']);
    assert.match(statements[0].sql, /VALUES \('BACKUP', '2026-12-02', '2026-12-03 02:00:00\.\d{3}', NULL, 'RUNNING', NULL\)/);
    assert.deepEqual(statements[1].detail, outcome.detail);
    assert.deepEqual(Object.keys(statements[1].detail), ['sizeBytes', 'durationMs', 'sha256Prefix', 'uploaded', 'localCopy', 'errorCode', 'counts']);

    // Paso 8: el archivo de trabajo se borra.
    assert.deepEqual(fs.readdirSync(env.dirs.work), []);
    assertLogClean(env);
    assert.match(env.logText(), /\[fin\] OK/);
  });

  test('nunca queda SQL en claro en disco: ni durante el volcado ni después (trabajo, logs, copia local, Drive)', async t => {
    const env = setupBackup(t, { localCopy: true });
    const outcome = await env.run();
    assert.equal(outcome.result, 'OK');
    const scans = env.records().filter(entry => entry.tool === 'mysqldump-scan');
    assert.equal(scans.length, 1, 'el mysqldump falso revisó las carpetas a mitad del volcado');
    assert.deepEqual(scans[0].leaks, []);
    assertNoCleartext(env, [env.dirs.work, env.dirs.logs, env.dirs.local, env.dirs.drive]);
  });

  test('mysqldump con código distinto de 0: FAILED con DUMP_FAILED, sin subir nada y sin archivo de trabajo', async t => {
    const env = setupBackup(t, { scenario: { dump: 'fail' }, localCopy: true });
    const outcome = await env.run();
    assert.equal(outcome.result, 'FAILED');
    assert.equal(outcome.exitCode, 1);
    assert.equal(outcome.detail.errorCode, 'DUMP_FAILED');
    assert.equal(outcome.detail.localCopy, false);
    assert.equal(outcome.detail.sizeBytes, null);
    assert.deepEqual(rcloneCalls(env.records(), 'copyto'), []);
    assert.deepEqual(fs.readdirSync(env.dirs.work), []);
    assert.deepEqual(fs.readdirSync(env.dirs.local), []);
    assert.equal(runStatements(env.records()).at(-1).detail.errorCode, 'DUMP_FAILED');
    assertLogClean(env);
  });

  test('volcado sin "-- Dump completed": FAILED con DUMP_INCOMPLETE aunque age haya cifrado bien', async t => {
    const env = setupBackup(t, { scenario: { dump: 'incomplete' } });
    const outcome = await env.run();
    assert.equal(outcome.result, 'FAILED');
    assert.equal(outcome.detail.errorCode, 'DUMP_INCOMPLETE');
    assert.deepEqual(rcloneCalls(env.records(), 'copyto'), []);
    assert.deepEqual(fs.readdirSync(env.dirs.work), []);
  });

  test('age que falla: FAILED con ENCRYPT_FAILED, borra el parcial y el log no copia lo que dijo age', async t => {
    const env = setupBackup(t, { scenario: { age: 'fail' }, localCopy: true });
    const outcome = await env.run();
    assert.equal(outcome.result, 'FAILED');
    assert.equal(outcome.detail.errorCode, 'ENCRYPT_FAILED');
    assert.deepEqual(fs.readdirSync(env.dirs.work), []);
    assert.deepEqual(fs.readdirSync(env.dirs.local), []);
    assert.deepEqual(rcloneCalls(env.records(), 'copyto'), []);
    assertLogClean(env);
    assert.ok(!env.logText().includes('token=abc'));
  });

  test('sin red con copia local: OK con uploaded false y UPLOAD_FAILED; no corre la retención', async t => {
    const env = setupBackup(t, { scenario: { rcloneOffline: true }, localCopy: true });
    const outcome = await env.run();
    assert.equal(outcome.result, 'OK');
    assert.equal(outcome.exitCode, 0);
    assert.equal(outcome.detail.uploaded, false);
    assert.equal(outcome.detail.localCopy, true);
    assert.equal(outcome.detail.errorCode, 'UPLOAD_FAILED');
    assert.equal(env.filesIn(env.dirs.local).length, 1);
    assert.deepEqual(uploadedFolders(env.records()), ['diarios'], 'si diarios/ no sube, no intenta las otras');
    assert.deepEqual(rcloneCalls(env.records(), 'delete'), [], 'sin la diaria de hoy en Drive no se borran las viejas');
    assertLogClean(env);
  });

  test('sin red y sin copia local: FAILED con UPLOAD_FAILED', async t => {
    const env = setupBackup(t, { scenario: { rcloneOffline: true } });
    const outcome = await env.run();
    assert.equal(outcome.result, 'FAILED');
    assert.equal(outcome.exitCode, 1);
    assert.equal(outcome.detail.uploaded, false);
    assert.equal(outcome.detail.localCopy, null);
    assert.equal(outcome.detail.errorCode, 'UPLOAD_FAILED');
    assert.ok(outcome.detail.sizeBytes > 0);
    assert.deepEqual(fs.readdirSync(env.dirs.work), []);
    assertLogClean(env);
  });

  test('mensuales/ y anuales/: solo el primer OK subido del mes y del año', async t => {
    await t.test('ya hubo un OK este año pero no este mes: diarios y mensuales', async t => {
      const env = setupBackup(t, { scenario: { prior: '0\t3' } });
      await env.run();
      assert.deepEqual(uploadedFolders(env.records()), ['diarios', 'mensuales']);
      const prior = env.records().find(entry => entry.tag === 'indecia-backup:prior');
      assert.equal(prior.sql, buildPriorSql('2026-12-02'));
    });
    await t.test('ya hubo un OK este mes: solo diarios', async t => {
      const env = setupBackup(t, { scenario: { prior: '2\t5' } });
      await env.run();
      assert.deepEqual(uploadedFolders(env.records()), ['diarios']);
    });
    await t.test('la consulta cuenta solo OK subidos, del año, antes de hoy', () => {
      assert.equal(buildPriorSql('2026-12-02'), "/* indecia-backup:prior */ SELECT COALESCE(SUM(`runDate` >= '2026-12-01'), 0), COUNT(*) FROM `ScheduledRun` "
        + "WHERE `job` = 'BACKUP' AND `result` = 'OK' AND `detail`->>'$.uploaded' = 'true' AND `runDate` >= '2026-01-01' AND `runDate` < '2026-12-02';\n");
    });
    await t.test('si falla mensuales/, uploaded queda en false (mañana se reintenta) y la diaria igual está', async t => {
      const env = setupBackup(t, { scenario: { rcloneFailFolders: ['mensuales'] }, localCopy: true });
      const outcome = await env.run();
      assert.equal(outcome.result, 'OK');
      assert.equal(outcome.detail.uploaded, false);
      assert.equal(outcome.detail.errorCode, 'UPLOAD_FAILED');
      assert.deepEqual(uploadedFolders(env.records()), ['diarios', 'mensuales', 'anuales']);
      assert.equal(rcloneCalls(env.records(), 'delete').length, 1);
    });
    await t.test('si falla mensuales/ sin copia local, igual es OK (la diaria llegó) con uploaded false', async t => {
      const env = setupBackup(t, { scenario: { rcloneFailFolders: ['mensuales'] } });
      const outcome = await env.run();
      assert.equal(outcome.result, 'OK');
      assert.equal(outcome.exitCode, 0);
      assert.equal(outcome.detail.uploaded, false);
      assert.equal(outcome.detail.localCopy, null);
      assert.equal(outcome.detail.errorCode, 'UPLOAD_FAILED');
    });
  });

  test('retención que falla: no tumba el OK ni cambia uploaded; queda RETENTION_FAILED', async t => {
    const env = setupBackup(t, { scenario: { retentionFails: true } });
    const outcome = await env.run();
    assert.equal(outcome.result, 'OK');
    assert.equal(outcome.detail.uploaded, true);
    assert.equal(outcome.detail.errorCode, 'RETENTION_FAILED');
    assertLogClean(env);
  });

  test('copia local: conserva las últimas 14 (solo los archivos del respaldo)', async t => {
    const env = setupBackup(t, { localCopy: true });
    for (let day = 1; day <= 16; day++) fs.writeFileSync(path.join(env.dirs.local, `indecia-2026-11-${String(day).padStart(2, '0')}-230000.sql.gz.age`), 'viejo');
    fs.writeFileSync(path.join(env.dirs.local, 'otra-cosa.txt'), 'no se toca');
    const outcome = await env.run();
    assert.equal(outcome.detail.localCopy, true);
    const names = fs.readdirSync(env.dirs.local).sort();
    assert.equal(names.filter(name => name.endsWith('.age')).length, 14);
    assert.ok(names.includes('otra-cosa.txt'));
    assert.ok(names.some(name => name.startsWith('indecia-2026-12-02-')));
    assert.ok(!names.includes('indecia-2026-11-01-230000.sql.gz.age'));
  });

  test('copia local que falla con Drive bien: OK con LOCAL_COPY_FAILED y localCopy false', async t => {
    const env = setupBackup(t, { localCopy: true });
    // Un archivo donde iría la carpeta: no se puede crear la copia.
    const blocked = path.join(env.root, 'bloqueado');
    fs.writeFileSync(blocked, 'x');
    fs.writeFileSync(path.join(env.root, 'respaldo.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(env.root, 'respaldo.json'), 'utf8')), localCopyDir: path.join(blocked, 'copias') }));
    const outcome = await env.run();
    assert.equal(outcome.result, 'OK');
    assert.equal(outcome.detail.localCopy, false);
    assert.equal(outcome.detail.uploaded, true);
    assert.equal(outcome.detail.errorCode, 'LOCAL_COPY_FAILED');
    assertLogClean(env);
  });

  test('configuración inválida: CONFIG_INVALID, sin volcado, y anota FAILED si puede llegar a MySQL', async t => {
    await t.test('un solo destinatario', async t => {
      const env = setupBackup(t, { config: { recipients: [RECIPIENTS[0]] } });
      const outcome = await env.run();
      assert.equal(outcome.result, 'FAILED');
      assert.equal(outcome.exitCode, 1);
      assert.equal(outcome.detail.errorCode, 'CONFIG_INVALID');
      assert.equal(env.records().filter(entry => entry.tool === 'mysqldump').length, 0);
      assert.deepEqual(runStatements(env.records()).map(statement => statement.result), ['RUNNING', 'FAILED']);
      assert.match(env.logText(), /al menos 2 claves/);
    });
    await t.test('una clave privada pegada en recipients: no se copia al log', async t => {
      const env = setupBackup(t, { config: { recipients: [RECIPIENTS[0], IDENTITY] } });
      const outcome = await env.run();
      assert.equal(outcome.detail.errorCode, 'CONFIG_INVALID');
      assert.ok(!env.logText().includes(IDENTITY));
      assert.match(env.logText(), /clave PRIVADA/);
    });
    await t.test('validateConfig: formatos, repetidos, rutas y campos desconocidos', t => {
      const env = setupBackup(t);
      const good = JSON.parse(fs.readFileSync(env.configPath, 'utf8'));
      assert.deepEqual(validateConfig(good).problems, []);
      assert.equal(validateConfig(good).config.database, 'indecia');
      const bad = patch => validateConfig({ ...good, ...patch }).problems.join(' | ');
      assert.match(bad({ recipients: [RECIPIENTS[0], RECIPIENTS[0]] }), /repetidas/);
      assert.match(bad({ recipients: [RECIPIENTS[0], 'age1REEMPLAZAR-CON-LA-PUBLICA'] }), /no es una clave pública/);
      assert.match(bad({ recipients: 'age1x' }), /lista/);
      assert.match(bad({ age: path.join(env.root, 'no-existe.exe') }), /age: no existe/);
      assert.match(bad({ workDir: 'relativa' }), /workDir/);
      assert.match(bad({ database: "indecia'; DROP" }), /database/);
      assert.match(bad({ rcloneRemote: 'sin-dos-puntos' }), /rcloneRemote/);
      assert.match(bad({ rcloneRemote: 'r:../afuera' }), /rcloneRemote/);
      assert.match(bad({ localCopyDir: env.dirs.work }), /misma carpeta/);
      assert.match(bad({ locaCopyDir: null }), /desconocido/);
      assert.deepEqual(validateConfig({ ...good, _comentario: 'se ignora' }).problems, []);
    });
    await t.test('el ejemplo del repo no pasa sin reemplazar las claves', () => {
      const example = JSON.parse(fs.readFileSync(new URL('../respaldo.ejemplo.json', import.meta.url), 'utf8'));
      assert.match(validateConfig(example).problems.join(' | '), /recipients/);
    });
    await t.test('JSON roto: CONFIG_INVALID sin MySQL', async t => {
      const env = setupBackup(t);
      fs.writeFileSync(env.configPath, '{ esto no es json');
      const outcome = await env.run();
      assert.equal(outcome.detail.errorCode, 'CONFIG_INVALID');
      assert.deepEqual(env.records(), []);
    });
  });

  test('instalación en curso: INSTALL_IN_PROGRESS sin volcar', async t => {
    const env = setupBackup(t);
    fs.writeFileSync(env.lockFile, 'instalando');
    const outcome = await env.run();
    assert.equal(outcome.result, 'FAILED');
    assert.equal(outcome.detail.errorCode, 'INSTALL_IN_PROGRESS');
    assert.equal(env.records().filter(entry => entry.tool === 'mysqldump').length, 0);
    assert.deepEqual(runStatements(env.records()).map(statement => statement.result), ['RUNNING', 'FAILED']);
    assert.ok(!fs.existsSync(path.join(env.dirs.work, 'respaldo-en-curso.lock')), 'el bloqueo propio se borra igual');
  });

  test('bloqueo de instalación que no se puede mirar (no es ENOENT): INSTALL_IN_PROGRESS, ante la duda no vuelca', async t => {
    const env = setupBackup(t);
    // Una ruta que statSync no puede mirar: da ERR_INVALID_ARG_VALUE (en cualquier sistema), no ENOENT. En la PC servidor
    // sería, por ejemplo, un EPERM por permisos.
    const outcome = await env.run({ installLockFile: path.join(env.root, 'instalacion\0en-curso.lock') });
    assert.equal(outcome.detail.errorCode, 'INSTALL_IN_PROGRESS');
    assert.equal(env.records().filter(entry => entry.tool === 'mysqldump').length, 0);
    assert.equal(installInProgress(path.join(env.root, 'no-existe.lock')), false);
    assert.equal(installInProgress(null), false);
  });

  test('si no se puede dejar el bloqueo propio: INSTALL_IN_PROGRESS (no ENCRYPT_FAILED) y no vuelca', async t => {
    const env = setupBackup(t);
    // Una carpeta con el nombre del bloqueo: escribirlo da EISDIR.
    fs.mkdirSync(path.join(env.dirs.work, 'respaldo-en-curso.lock'));
    const outcome = await env.run();
    assert.equal(outcome.result, 'FAILED');
    assert.equal(outcome.detail.errorCode, 'INSTALL_IN_PROGRESS');
    assert.equal(env.records().filter(entry => entry.tool === 'mysqldump').length, 0);
    assert.match(env.logText(), /no se pudo dejar el bloqueo del respaldo/);
  });

  test('si los controles puntuales fallan, el respaldo sigue y la línea va sin ellos', async t => {
    const env = setupBackup(t, { scenario: { checksFail: true } });
    const outcome = await env.run();
    assert.equal(outcome.result, 'OK');
    const sql = decrypt(env.filesIn(path.join(env.dirs.drive, 'Indecia-respaldos', 'diarios'))[0]);
    assert.ok(!sql.includes('"checks"'));
    assert.match(env.logText(), /no se pudieron tomar los controles puntuales/);
  });

  test('si los controles cambian durante el volcado, se anotan los dos', async t => {
    const after = CHECKS.map(line => (line.startsWith('sku\t45\t') ? 'sku\t45\t11.500' : line));
    const env = setupBackup(t, { scenario: { checksAfter: after } });
    await env.run();
    const sql = decrypt(env.filesIn(path.join(env.dirs.drive, 'Indecia-respaldos', 'diarios'))[0]);
    const trailer = JSON.parse(sql.trim().split('\n').at(-1).slice('-- indecia-backup-counts: '.length));
    assert.equal(trailer.checks.stock[0].quantity, '12.500');
    assert.equal(trailer.checksUpTo.stock[0].quantity, '11.500');
    assertLogClean(env);
  });

  test('controles puntuales: SQL con claves validadas y lectura estricta', () => {
    assert.throws(() => buildChecksSql({ day: "2026-12-02'", skuIds: [], customerIds: [], shiftId: null }));
    assert.throws(() => buildChecksSql({ day: null, skuIds: ['1 OR 1=1'], customerIds: [], shiftId: null }));
    assert.throws(() => buildChecksSql({ day: null, skuIds: [], customerIds: [], shiftId: '1;' }));
    const empty = buildChecksSql({ day: null, skuIds: [], customerIds: [], shiftId: null });
    assert.equal(empty, '/* indecia-backup:checks */\n', 'sin claves no consulta nada (y nunca un IN () vacío)');
    assert.deepEqual(parseChecks(''), { lastDay: null, stock: [], balances: [], lastShift: null });
    assert.equal(parseChecks('sku\t45\t1.5e3'), null, 'sin notación de float');
    assert.equal(parseChecks('sku\t45\tNULL'), null);
    assert.equal(parseChecks('otra\t1'), null);
    assert.deepEqual(checksKeys(parseChecks(CHECKS.join('\n'))), { day: '2026-12-02', skuIds: ['45', '44', '40', '33', '21'], customerIds: ['9', '7', '3'], shiftId: '88' });
  });

  test('MySQL caído: FAILED, y el log lo dice aunque no se pueda anotar en ScheduledRun', async t => {
    const env = setupBackup(t, { scenario: { mysqlDown: true } });
    const outcome = await env.run();
    assert.equal(outcome.result, 'FAILED');
    assert.equal(outcome.detail.errorCode, 'DUMP_FAILED');
    assert.match(env.logText(), /no se pudo anotar FAILED/);
    assert.match(env.logText(), /\[fin\] FAILED/);
  });

  test('si las cuentas cambian durante el volcado, la línea de conteos lleva el rango', async t => {
    const after = [121, 452, 30, 119, 4];
    const env = setupBackup(t, { scenario: { countsAfter: after } });
    const outcome = await env.run();
    assert.equal(outcome.detail.counts.sales, 120);
    const daily = env.filesIn(path.join(env.dirs.drive, 'Indecia-respaldos', 'diarios'));
    assert.match(decrypt(daily[0]), /"upTo":\{"sales":121,"stockMovements":452,"customers":30,"lastSaleId":119,"tables":4\}/);
  });

  test('logs: uno por día y se borran los de más de 60 días', async t => {
    const env = setupBackup(t);
    fs.writeFileSync(path.join(env.dirs.logs, 'respaldo-2026-10-02.log'), 'viejo');
    fs.writeFileSync(path.join(env.dirs.logs, 'respaldo-2026-10-03.log'), 'queda');
    fs.writeFileSync(path.join(env.dirs.logs, 'otra-cosa.log'), 'no se toca');
    await env.run();
    assert.deepEqual(fs.readdirSync(env.dirs.logs).sort(), ['otra-cosa.log', 'respaldo-2026-10-03.log', 'respaldo-2026-12-02.log']);
  });

  test('SQL de ScheduledRun: valores generados por el script y JSON escapado', async t => {
    const startedAt = new Date('2026-12-03T02:00:00.123Z'), finishedAt = new Date('2026-12-03T02:03:20.456Z');
    const detail = { sizeBytes: 1048576, durationMs: 200333, sha256Prefix: '0123456789abcdef', uploaded: true, localCopy: null, errorCode: null,
      counts: { sales: 1, stockMovements: 2, customers: 3, lastSaleId: 4 } };
    await t.test('sentencia completa', () => {
      assert.equal(buildRunSql({ runDate: '2026-12-02', result: 'OK', startedAt, finishedAt, detail }),
        "/* indecia-backup:run */ INSERT INTO `ScheduledRun` (`job`, `runDate`, `startedAt`, `finishedAt`, `result`, `detail`) "
        + "VALUES ('BACKUP', '2026-12-02', '2026-12-03 02:00:00.123', '2026-12-03 02:03:20.456', 'OK', "
        + "CAST('{\"sizeBytes\":1048576,\"durationMs\":200333,\"sha256Prefix\":\"0123456789abcdef\",\"uploaded\":true,\"localCopy\":null,\"errorCode\":null,\"counts\":{\"sales\":1,\"stockMovements\":2,\"customers\":3,\"lastSaleId\":4}}' AS JSON)) "
        + "ON DUPLICATE KEY UPDATE `startedAt` = '2026-12-03 02:00:00.123', `finishedAt` = '2026-12-03 02:03:20.456', `result` = 'OK', "
        + "`detail` = CAST('{\"sizeBytes\":1048576,\"durationMs\":200333,\"sha256Prefix\":\"0123456789abcdef\",\"uploaded\":true,\"localCopy\":null,\"errorCode\":null,\"counts\":{\"sales\":1,\"stockMovements\":2,\"customers\":3,\"lastSaleId\":4}}' AS JSON);\n");
      assert.equal(buildRunSql({ runDate: '2026-12-02', result: 'RUNNING', startedAt }),
        "/* indecia-backup:run */ INSERT INTO `ScheduledRun` (`job`, `runDate`, `startedAt`, `finishedAt`, `result`, `detail`) "
        + "VALUES ('BACKUP', '2026-12-02', '2026-12-03 02:00:00.123', NULL, 'RUNNING', NULL) "
        + "ON DUPLICATE KEY UPDATE `startedAt` = '2026-12-03 02:00:00.123', `finishedAt` = NULL, `result` = 'RUNNING', `detail` = NULL;\n");
    });
    await t.test('escapado de comillas y barras', () => {
      assert.equal(sqlString("a'b\\c"), "'a''b\\\\c'");
      assert.equal(sqlString("'); DROP TABLE x; --"), "'''); DROP TABLE x; --'");
    });
    await t.test('rechaza lo que no sea del contrato', () => {
      assert.throws(() => buildRunSql({ runDate: "2026-12-02'; DROP TABLE x; --", result: 'OK', startedAt }));
      assert.throws(() => buildRunSql({ runDate: '2026-12-02', result: "OK'", startedAt }));
      assert.throws(() => buildRunSql({ runDate: '2026-12-02', result: 'OK', startedAt, finishedAt, detail: { ...detail, errorCode: "X'" } }));
      assert.throws(() => buildDetail({ ...detail, sha256Prefix: "abc'" }));
      assert.throws(() => buildDetail({ ...detail, sizeBytes: 1.5 }));
      assert.throws(() => buildDetail({ ...detail, counts: { ...detail.counts, sales: '1' } }));
      assert.throws(() => buildDetail({ ...detail, uploaded: 'true' }));
      // Campos de más no pasan al JSON.
      assert.deepEqual(Object.keys(buildDetail({ ...detail, path: 'C:\\x', counts: { ...detail.counts, tables: 9 } })), Object.keys(detail));
      assert.deepEqual(Object.keys(buildDetail(detail).counts), ['sales', 'stockMovements', 'customers', 'lastSaleId']);
    });
    await t.test('los códigos son los del contrato', () => {
      assert.deepEqual([...ERROR_CODES], ['CONFIG_INVALID', 'INSTALL_IN_PROGRESS', 'DUMP_FAILED', 'DUMP_INCOMPLETE', 'ENCRYPT_FAILED', 'LOCAL_COPY_FAILED', 'UPLOAD_FAILED', 'RETENTION_FAILED']);
    });
  });

  test('fecha comercial en America/Argentina/Cordoba', () => {
    assert.equal(commercialDate(new Date('2026-12-03T02:59:59Z')), '2026-12-02');
    assert.equal(commercialDate(new Date('2026-12-03T03:00:00Z')), '2026-12-03');
    assert.equal(commercialDate(new Date('2027-01-01T02:00:00Z')), '2026-12-31');
  });

  test('fin del volcado y línea de conteos', () => {
    assert.equal(dumpCompleted('INSERT ...;\n-- Dump completed on 2026-12-02 23:00:01\n'), true);
    assert.equal(dumpCompleted('INSERT ...;\n-- Dump completed\r\n\r\n'), true);
    assert.equal(dumpCompleted("INSERT INTO x VALUES ('-- Dump completed');\nINSERT ..."), false);
    assert.equal(dumpCompleted('-- Dump completed on 2026\nINSERT ...;\n'), false);
    const counts = { sales: 1, stockMovements: 2, customers: 3, lastSaleId: 4, tables: 5 };
    assert.equal(countsTrailer(counts, counts), '\n-- indecia-backup-counts: {"sales":1,"stockMovements":2,"customers":3,"lastSaleId":4,"tables":5}\n');
  });

  test('sanitizeLine: sin contraseñas, tokens, claves ni rutas', () => {
    const line = sanitizeLine(`ERROR : couldn't refresh token {"access_token":"${TOKEN}"} config C:\\Users\\agus\\secreto\\rclone.conf password=${SECRET}\nsegunda línea`);
    for (const forbidden of [TOKEN, SECRET, 'agus', 'rclone.conf', 'segunda']) assert.ok(!line.includes(forbidden), forbidden);
    assert.ok(!sanitizeLine(`clave ${IDENTITY}`).includes('AGE-SECRET'));
    assert.ok(!sanitizeLine('falló /home/agus/.config/rclone/rclone.conf').includes('agus'));
    assert.ok(!sanitizeLine('error: pass=otra-clave-secreta').includes('otra-clave'));
    assert.ok(sanitizeLine('x'.repeat(500)).length <= 160);
    assert.equal(sanitizeLine(''), '');
  });
});
