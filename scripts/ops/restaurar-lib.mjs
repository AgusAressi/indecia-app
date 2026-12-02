// Restauración de prueba del respaldo cifrado (D-146, CP-SEG-21). Lógica de `restaurar.mjs`, separada para probarla
// con ejecutables falsos. Se corre en la segunda PC (la del mostrador), nunca en la PC servidor ni contra `indecia`.
//
// age -d → gunzip → mysql <base nueva>, en un solo flujo: nunca queda SQL en claro en disco. La clave privada se tipea
// sin eco y vive solo unos segundos en un archivo temporal (carpeta de mkdtemp): se borra apenas age empieza a devolver
// datos (ya la leyó), y si no, al terminar, con Ctrl+C o al cerrar la ventana.
import { spawn as nodeSpawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import { buildChecksSql, checksKeys, COUNT_FIELDS, COUNTS_PREFIX, COUNTS_SQL, DB_NAME_RE, describeFailure, mysqlArgs, parseChecks, parseCounts, runProcess, waitChild } from './respaldo-lib.mjs';

export const DEFAULT_RESTORE_DB = 'indecia_restore_prueba';
const FORBIDDEN_DBS = ['indecia', 'indecia_dev'];
// Clave privada de age: "AGE-SECRET-KEY-1" + 58 caracteres bech32 en mayúsculas. La suma de control la controla age.
const IDENTITY_RE = /^AGE-SECRET-KEY-1[QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L]{58}$/;
// Nombre de una carpeta de migración de Prisma: fecha y hora, y un nombre en minúsculas.
export const MIGRATION_NAME_RE = /^\d{12,14}_[a-z0-9_]{1,200}$/;
const SHA_PREFIX_RE = /^[0-9a-f]{16}$/;
const TAIL_BYTES = 16 * 1024;
const CREATE_TABLE = Buffer.from('\nCREATE TABLE `');

/** null si la base sirve para la prueba; si no, el motivo. Nunca `indecia` ni `indecia_dev` (en Windows MySQL no distingue mayúsculas). */
export function checkTargetDatabase(name) {
  if (typeof name !== 'string' || !DB_NAME_RE.test(name)) return 'el nombre de la base solo puede tener letras, números y _';
  if (FORBIDDEN_DBS.includes(name.toLowerCase())) return `no se restaura sobre "${name}": es una base real. Usá una base de prueba nueva (por defecto ${DEFAULT_RESTORE_DB})`;
  return null;
}

export function parseRestoreArgs(argv) {
  const options = { archivo: null, mysqlOpciones: null, base: DEFAULT_RESTORE_DB, age: null, mysql: defaultMysql(), sha256Prefix: null };
  const names = { '--archivo': 'archivo', '--mysql-opciones': 'mysqlOpciones', '--base': 'base', '--age': 'age', '--mysql': 'mysql', '--sha256-prefijo': 'sha256Prefix' };
  const problems = [];
  for (let i = 0; i < argv.length; i++) {
    const key = names[argv[i]];
    if (key && argv[i + 1] !== undefined) options[key] = argv[++i];
    else problems.push(`argumento desconocido o sin valor: ${String(argv[i]).slice(0, 40)}`);
  }
  if (!options.archivo) problems.push('falta --archivo <respaldo .sql.gz.age>');
  else if (!options.archivo.endsWith('.age')) problems.push('--archivo tiene que ser un .sql.gz.age');
  if (!options.mysqlOpciones) problems.push('falta --mysql-opciones <archivo [client] con un usuario de esta PC de prueba>');
  // Rutas completas: un age.exe o mysql.exe "del PATH" podría ser otro (por ejemplo, uno dejado en la carpeta actual).
  if (!options.age || !path.isAbsolute(options.age)) problems.push('falta --age con la ruta completa de age.exe');
  if (!options.mysql || !path.isAbsolute(options.mysql)) problems.push('falta --mysql con la ruta completa de mysql.exe');
  if (options.sha256Prefix !== null) {
    options.sha256Prefix = String(options.sha256Prefix).toLowerCase();
    if (!SHA_PREFIX_RE.test(options.sha256Prefix)) problems.push('--sha256-prefijo son los 16 caracteres hexadecimales que anotó el log del respaldo');
  }
  const dbProblem = checkTargetDatabase(options.base);
  if (dbProblem) problems.push(dbProblem);
  return { options, problems };
}

function defaultMysql() {
  const installed = 'C:\\Program Files\\MySQL\\MySQL Server 8.4\\bin\\mysql.exe';
  return process.platform === 'win32' && fs.existsSync(installed) ? installed : null;
}

/** Lee la línea de conteos que dejó respaldo.mjs al final del SQL. null si no está o está mal formada. */
export function parseCountsLine(text) {
  const lines = String(text).split(/\r?\n/).filter(line => line.startsWith(COUNTS_PREFIX));
  if (!lines.length) return null;
  try {
    const data = JSON.parse(lines[lines.length - 1].slice(COUNTS_PREFIX.length));
    const valid = counts => counts && [...COUNT_FIELDS, 'tables'].every(field => Number.isSafeInteger(counts[field]) && counts[field] >= 0);
    if (!valid(data) || (data.upTo !== undefined && !valid(data.upTo))) return null;
    // Los controles puntuales se validan con el mismo lector que el respaldo: sus claves terminan en un SQL.
    for (const key of ['checks', 'checksUpTo']) {
      if (data[key] === undefined) continue;
      if (!validChecks(data[key])) return null;
    }
    return data;
  } catch {
    return null;
  }
}

function validChecks(checks) {
  if (!checks || typeof checks !== 'object') return false;
  const lines = [];
  if (checks.lastDay) lines.push(['day', checks.lastDay.date, checks.lastDay.sales, checks.lastDay.total]);
  for (const item of checks.stock ?? [null]) lines.push(item ? ['sku', item.skuId, item.quantity] : ['x']);
  for (const item of checks.balances ?? [null]) lines.push(item ? ['customer', item.customerId, item.balance] : ['x']);
  const shift = checks.lastShift;
  if (shift) lines.push(['shift', shift.id, shift.status, shift.openingCash, shift.expectedCash, shift.countedCash]);
  if (!lines.every(cells => cells.every(cell => typeof cell === 'string'))) return false;
  const parsed = parseChecks(lines.map(cells => cells.join('\t')).join('\n'));
  return parsed !== null && JSON.stringify(parsed) === JSON.stringify({ lastDay: checks.lastDay ?? null, stock: checks.stock, balances: checks.balances, lastShift: shift ?? null });
}

const FIELD_LABELS = { sales: 'ventas', stockMovements: 'movimientos de stock', customers: 'clientes', lastSaleId: 'última venta (id)', tables: 'tablas' };

/**
 * Compara lo restaurado con lo que anotó el respaldo. Si el respaldo anotó un rango (`upTo`: alguien vendió durante el
 * volcado), vale cualquier valor dentro del rango.
 */
export function compareCounts(recorded, restored, fields = COUNT_FIELDS) {
  return fields.map(field => {
    const min = recorded[field], max = recorded.upTo ? recorded.upTo[field] : recorded[field];
    const low = Math.min(min, max), high = Math.max(min, max);
    const actual = restored?.[field];
    return { field, label: FIELD_LABELS[field], expected: low === high ? String(low) : `${low} a ${high}`, actual: actual ?? null,
      ok: Number.isSafeInteger(actual) && actual >= low && actual <= high };
  });
}

/**
 * Compara los controles puntuales (plan, decisión 6). Cada valor restaurado tiene que ser el de antes o el de después del
 * volcado (`checksUpTo`, si hubo actividad mientras tanto). Los textos llevan solo fechas e ids: nunca importes ni
 * cantidades, que se ven en la pantalla.
 */
export function compareChecks(recorded, restored) {
  const before = recorded.checks, after = recorded.checksUpTo ?? recorded.checks;
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const accept = (value, x, y) => same(value, x) || same(value, y);
  const day = checks => (checks?.lastDay ? { sales: checks.lastDay.sales, total: checks.lastDay.total } : null);
  const shift = checks => (checks?.lastShift ? { status: checks.lastShift.status, openingCash: checks.lastShift.openingCash, expectedCash: checks.lastShift.expectedCash, countedCash: checks.lastShift.countedCash } : null);
  const find = (list, key, id, field) => list?.find(item => item[key] === id)?.[field] ?? null;
  const rows = [];
  rows.push(before.lastDay
    ? { ok: accept(day(restored), day(before), day(after)), text: `ventas del ${before.lastDay.date}, último día con ventas (cantidad y total)` }
    : { ok: !restored?.lastDay, text: 'ventas del último día: el respaldo no tenía ventas confirmadas' });
  for (const item of before.stock) {
    rows.push({ ok: accept(find(restored?.stock, 'skuId', item.skuId, 'quantity'), item.quantity, find(after.stock, 'skuId', item.skuId, 'quantity')), text: `stock del SKU ${item.skuId}` });
  }
  if (!before.stock.length) rows.push({ ok: true, text: 'stock: el respaldo no tenía movimientos' });
  for (const item of before.balances) {
    rows.push({ ok: accept(find(restored?.balances, 'customerId', item.customerId, 'balance'), item.balance, find(after.balances, 'customerId', item.customerId, 'balance')), text: `saldo del cliente ${item.customerId}` });
  }
  if (!before.balances.length) rows.push({ ok: true, text: 'saldos: el respaldo no tenía clientes con cuenta corriente' });
  rows.push(before.lastShift
    ? { ok: accept(shift(restored), shift(before), shift(after)), text: `último turno (id ${before.lastShift.id}): estado y caja` }
    : { ok: !restored?.lastShift, text: 'último turno: el respaldo no tenía turnos' });
  return rows;
}

/** Lee una línea sin eco (Enter termina, Retroceso borra, Ctrl+C cancela). Sin terminal (tests, pipes), lee una línea. */
export function promptHidden(question, { input = process.stdin, output = process.stderr } = {}) {
  return new Promise((resolve, reject) => {
    output.write(question);
    let value = '';
    const finish = (error) => {
      input.removeListener('data', onData);
      input.removeListener('end', onEnd);
      if (input.isTTY) input.setRawMode(false);
      input.pause();
      output.write('\n');
      if (error) reject(error); else resolve(value);
    };
    const onEnd = () => finish(null);
    const onData = chunk => {
      for (const char of String(chunk)) {
        if (char === '\r' || char === '\n') return finish(null);
        if (char === '\u0003') return finish(new Error('cancelado'));
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else if (char >= ' ') value += char;
      }
    };
    if (input.isTTY) input.setRawMode(true);
    input.setEncoding('utf8');
    input.on('data', onData);
    input.on('end', onEnd);
    input.resume();
  });
}

/**
 * Borra la carpeta de la clave temporal si el proceso se corta (Ctrl+C, Ctrl+Break, kill, o cierre de la ventana, que en
 * Windows llega como SIGHUP), antes
 * de salir. Devuelve la función que saca los manejadores.
 */
export function installSecretCleanup(dir, { exit = code => process.exit(code), signals = ['SIGINT', 'SIGBREAK', 'SIGTERM', 'SIGHUP'] } = {}) {
  const handler = () => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* se intenta igual salir */ }
    exit(130);
  };
  for (const signal of signals) process.on(signal, handler);
  return () => { for (const signal of signals) process.removeListener(signal, handler); };
}

/** sha256 completo de un archivo, leído en streaming. */
export async function sha256File(file) {
  const hash = createHash('sha256');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('hex');
}

/** Cuenta los CREATE TABLE y guarda el final del SQL (donde está la línea de conteos), sin guardar nada en disco. */
function scanner() {
  let tail = Buffer.alloc(0), carry = Buffer.alloc(0), tables = 0;
  const stream = new Transform({
    transform(chunk, _encoding, callback) {
      const window = Buffer.concat([carry, chunk]);
      // `carry` es más corto que el patrón: toda coincidencia termina en este trozo y no se cuenta dos veces.
      for (let at = window.indexOf(CREATE_TABLE); at !== -1; at = window.indexOf(CREATE_TABLE, at + 1)) tables++;
      carry = window.subarray(-(CREATE_TABLE.length - 1));
      tail = Buffer.concat([tail, chunk.subarray(-TAIL_BYTES)]).subarray(-TAIL_BYTES);
      callback(null, chunk);
    },
  });
  return { stream, result: () => ({ tables, tail: tail.toString('utf8') }) };
}

/** Deja pasar todo; con el primer trozo llama a `onFirst` (age ya leyó la identidad: se puede borrar). */
function onFirstChunk(onFirst) {
  let seen = false;
  return new Transform({
    transform(chunk, _encoding, callback) {
      if (!seen) { seen = true; onFirst(); }
      callback(null, chunk);
    },
  });
}

/**
 * Restauración de prueba completa. Escribe en `out` (una función de línea). Devuelve { ok, checks }.
 * @param {{ options: object, spawnFn?: Function, readSecret?: () => Promise<string>, out?: (line: string) => void,
 *   now?: () => number, migrationsDir?: string | null, cleanupOptions?: object }} params
 */
export async function runRestore(params) {
  const state = { createdDb: null };
  try {
    return await restore(params, state);
  } catch (error) {
    // Un error inesperado después de crear la base: restaurar.mjs muestra el DROP para hacerlo a mano.
    if (state.createdDb && error && typeof error === 'object') error.restoreDatabase = state.createdDb;
    throw error;
  }
}

/**
 * Si falla la carga, solo el número de error de MySQL y el código de salida: el resto de la línea de stderr puede traer
 * un pedazo del INSERT, con nombres o importes.
 */
export function loadFailure(res) {
  if (res.timedOut) return 'se cortó por tiempo';
  if (res.error) return 'no se pudo ejecutar mysql';
  const number = /\bERROR (\d{1,5})\b/.exec(String(res.stderr ?? ''))?.[1];
  return `${number ? `ERROR ${number}, ` : ''}código ${res.code}`;
}

async function restore({ options, spawnFn = nodeSpawn, readSecret, out = line => console.log(line), now = () => Date.now(), migrationsDir = null, cleanupOptions = {} }, state) {
  const started = now();
  const checks = [];
  const add = (ok, text) => { checks.push({ ok, text }); out(`  ${ok ? '[OK]   ' : '[FALLA]'} ${text}`); };
  const fail = text => { out(`\nNO SE RESTAURÓ: ${text}`); return { ok: false, checks }; };
  const { archivo, mysqlOpciones, base } = options;

  // Doble control: también acá, por si runRestore se llama sin parseRestoreArgs.
  const dbProblem = checkTargetDatabase(base);
  if (dbProblem) return fail(dbProblem);
  for (const [key, label] of [['age', 'age.exe'], ['mysql', 'mysql.exe']]) {
    if (!options[key] || !path.isAbsolute(options[key]) || !fs.existsSync(options[key])) return fail(`no existe ${label} en la ruta indicada (tiene que ser la ruta completa)`);
  }
  if (!fs.existsSync(archivo)) return fail('no existe el archivo del respaldo');
  if (!fs.existsSync(mysqlOpciones)) return fail('no existe el archivo de opciones de MySQL');

  // El archivo es el que anotó el log del respaldo (no uno cambiado en Drive ni dañado al bajarlo).
  if (options.sha256Prefix) {
    const digest = await sha256File(archivo);
    if (!digest.startsWith(options.sha256Prefix)) return fail(`el sha256 del archivo empieza con ${digest.slice(0, 16)} y el log del respaldo dice ${options.sha256Prefix}: no es el mismo archivo`);
    out('sha256: coincide con el del log del respaldo.');
  }

  const query = (sql, database = null) => runProcess(spawnFn, options.mysql, mysqlArgs(mysqlOpciones, database), { input: sql, timeoutMs: 120_000 });
  const exists = await query(`/* indecia-restore:exists */ SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '${base}';\n`);
  if (exists.code !== 0) return fail(`no se pudo consultar MySQL (${describeFailure(exists)})`);
  if (exists.stdout.trim() !== '0') return fail(`la base "${base}" ya existe. Borrala (DROP DATABASE \`${base}\`;) o elegí otra con --base`);

  const identity = String(await readSecret()).trim().toUpperCase();
  if (!IDENTITY_RE.test(identity)) return fail('eso no parece una clave privada de age (empieza con AGE-SECRET-KEY-1 y tiene 74 caracteres). Revisá el tipeo');

  const created = await query(`/* indecia-restore:create */ CREATE DATABASE \`${base}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n`);
  if (created.code !== 0) return fail(`no se pudo crear la base (${describeFailure(created)})`);
  state.createdDb = base;
  out(`Base ${base} creada. Descifrando y cargando (puede tardar)…`);

  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'indecia-restaurar-'));
  const removeCleanup = installSecretCleanup(tempDir, cleanupOptions);
  let scan;
  try {
    const identityFile = path.join(tempDir, 'identidad.txt');
    await fsp.writeFile(identityFile, `${identity}\n`, { mode: 0o600, flag: 'wx' });
    const age = spawnFn(options.age, ['-d', '-i', identityFile, archivo], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    // --one-database: si el volcado trajera un USE de otra base, mysql no ejecuta nada fuera de la de prueba.
    const mysql = spawnFn(options.mysql, [`--defaults-file=${mysqlOpciones}`, '--default-character-set=utf8mb4', '--one-database', base], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    const ageDone = waitChild(age), mysqlDone = waitChild(mysql);
    scan = scanner();
    let gunzipFailed = false;
    const gunzip = zlib.createGunzip();
    gunzip.on('error', () => { gunzipFailed = true; });
    const dropIdentity = onFirstChunk(() => { try { fs.rmSync(identityFile, { force: true }); } catch { /* se borra en el finally */ } });
    const flow = await pipeline(age.stdout, dropIdentity, gunzip, scan.stream, mysql.stdin).then(() => null, error => error);
    if (flow) { try { age.kill(); } catch { /* ya terminó */ } try { mysql.kill(); } catch { /* ya terminó */ } }
    const [ageResult, mysqlResult] = await Promise.all([ageDone, mysqlDone]);
    if (ageResult.code !== 0) return fail(`age no pudo descifrar (¿clave equivocada o archivo dañado?): ${describeFailure(ageResult)}. Borrá la base: DROP DATABASE \`${base}\`;`);
    if (gunzipFailed) return fail(`el archivo descifrado no es un gzip válido (archivo dañado). Borrá la base: DROP DATABASE \`${base}\`;`);
    if (mysqlResult.code !== 0) return fail(`MySQL rechazó la carga (${loadFailure(mysqlResult)}). Borrá la base: DROP DATABASE \`${base}\`;`);
    if (flow) return fail(`se cortó la carga. Borrá la base: DROP DATABASE \`${base}\`;`);
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true });
    removeCleanup();
  }

  out('\nControles:');
  const { tables: dumpTables, tail } = scan.result();
  const recorded = parseCountsLine(tail);
  if (!recorded) add(false, 'el respaldo no trae la línea de conteos (¿lo hizo otro script o está cortado?)');

  const countsRes = await query(COUNTS_SQL, base);
  const restored = countsRes.code === 0 ? parseCounts(countsRes.stdout) : null;
  if (!restored) add(false, `no se pudieron contar las filas restauradas (${describeFailure(countsRes)})`);
  else {
    add(restored.tables === dumpTables && (!recorded || compareCounts(recorded, restored, ['tables'])[0].ok),
      `tablas: ${restored.tables} restauradas, ${dumpTables} en el respaldo${recorded ? `, ${compareCounts(recorded, restored, ['tables'])[0].expected} anotadas` : ''}`);
    if (recorded) for (const row of compareCounts(recorded, restored)) add(row.ok, `${row.label}: ${row.actual} (respaldo: ${row.expected})`);
  }

  if (recorded && !recorded.checks) add(false, 'el respaldo no trae los controles puntuales (ventas del día, stock, saldos, turno)');
  else if (recorded) {
    const checksRes = await query(buildChecksSql(checksKeys(recorded.checks)), base);
    const restoredChecks = checksRes.code === 0 ? parseChecks(checksRes.stdout) : null;
    if (!restoredChecks) add(false, `no se pudieron leer los controles puntuales restaurados (${describeFailure(checksRes)})`);
    else for (const row of compareChecks(recorded, restoredChecks)) add(row.ok, row.text);
  }

  const hasMigrations = await query("/* indecia-restore:migrations-table */ SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '_prisma_migrations';\n", base);
  if (hasMigrations.code !== 0 || hasMigrations.stdout.trim() !== '1') add(false, 'no está la tabla _prisma_migrations');
  else {
    const last = await query('/* indecia-restore:last-migration */ SELECT `migration_name` FROM `_prisma_migrations` WHERE `finished_at` IS NOT NULL AND `rolled_back_at` IS NULL ORDER BY `migration_name` DESC LIMIT 1;\n', base);
    const raw = last.code === 0 ? last.stdout.trim() : '';
    if (!raw) add(false, 'no hay ninguna migración aplicada en _prisma_migrations');
    else if (!MIGRATION_NAME_RE.test(raw)) add(false, 'última migración aplicada: nombre inválido');
    else {
      add(true, `última migración aplicada: ${raw}`);
      const repoLast = latestRepoMigration(migrationsDir);
      if (repoLast) out(`          (la última del código de esta PC es ${repoLast}${repoLast === raw ? ', la misma' : '; distinta: revisá con prisma migrate status'})`);
    }
  }

  const ok = checks.every(check => check.ok);
  const seconds = Math.round((now() - started) / 1000);
  out(`\n${ok ? 'TODO EN VERDE' : 'HAY CONTROLES EN ROJO'} · tardó ${Math.floor(seconds / 60)} min ${seconds % 60} s.`);
  out('\nFalta, a mano:');
  out(`  1. En apps\\api, con DATABASE_URL apuntando a ${base} (solo en la línea de comandos): npx prisma migrate status`);
  out('     tiene que decir que la base está al día.');
  out(`  2. Entrar a la app contra ${base}, escuchando solo en 127.0.0.1 y sin correo, y ver la última venta del día del respaldo.`);
  out(`  3. Al terminar la prueba, borrar la base: DROP DATABASE \`${base}\`;`);
  out('  4. Anotar en el registro de mantenimiento la fecha, quién, cuánto tardó y el resultado.');
  return { ok, checks };
}

function latestRepoMigration(migrationsDir) {
  if (!migrationsDir) return null;
  try {
    const names = fs.readdirSync(migrationsDir, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).filter(name => MIGRATION_NAME_RE.test(name));
    return names.sort().pop() ?? null;
  } catch {
    return null;
  }
}
