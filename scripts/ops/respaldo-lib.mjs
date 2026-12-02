// Respaldo cifrado (D-146, `08` §7, contrato en `06` §4.9). Lógica del respaldo nocturno, separada del punto de entrada
// (`respaldo.mjs`) para poder probarla con ejecutables falsos (`scripts/ops/test/`).
//
// JavaScript plano, solo con módulos `node:`: en la PC servidor corre `node respaldo.mjs`, sin tsx, Prisma ni
// dependencias del repo.
//
// Principios (no negociables):
// - Nunca se escribe SQL en claro en disco: mysqldump → gzip (zlib) → age, en un solo flujo, y solo se escribe el
//   `.sql.gz.age`.
// - El log y `ScheduledRun.detail` llevan solo números y códigos: nunca contraseñas, el token de Drive, rutas, la salida
//   de mysqldump, nombres ni importes.
// - El SQL de `ScheduledRun` se arma solo con valores que genera y valida este script.
import { spawn as nodeSpawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';

export const JOB = 'BACKUP';
export const TIME_ZONE = 'America/Argentina/Cordoba';
/** Lista cerrada del contrato (`06` §4.9). */
export const ERROR_CODES = Object.freeze(['CONFIG_INVALID', 'INSTALL_IN_PROGRESS', 'DUMP_FAILED', 'DUMP_INCOMPLETE',
  'ENCRYPT_FAILED', 'LOCAL_COPY_FAILED', 'UPLOAD_FAILED', 'RETENTION_FAILED']);
export const RESULTS = Object.freeze(['RUNNING', 'OK', 'FAILED']);
export const LOCAL_COPIES_KEPT = 14;
export const LOG_DAYS_KEPT = 60;
export const DRIVE_DAILY_MIN_AGE = '31d';
export const DRIVE_FOLDERS = Object.freeze({ daily: 'diarios', monthly: 'mensuales', yearly: 'anuales' });
export const DEFAULT_CONFIG_PATH = 'C:\\Indecia-respaldo\\config\\respaldo.json';
export const DEFAULT_LOG_DIR = 'C:\\Indecia-respaldo\\logs';
/**
 * Bloqueo que deja `instalar.ps1` mientras instala una versión. Está en la carpeta del respaldo y no en C:\Indecia, que es
 * solo para Administradores y SYSTEM (`instalacion.md`): la tarea (usuario estándar) no lo vería.
 */
export const DEFAULT_INSTALL_LOCK = 'C:\\Indecia-respaldo\\instalacion-en-curso.lock';
/** Bloqueo propio mientras corre un respaldo, en `workDir` (la única carpeta donde escribe además de los logs). `instalar.ps1` no arranca si existe. */
export const RUNNING_LOCK_NAME = 'respaldo-en-curso.lock';
export const BACKUP_NAME_RE = /^indecia-\d{4}-\d{2}-\d{2}-\d{6}\.sql\.gz\.age$/;
export const COUNTS_PREFIX = '-- indecia-backup-counts: ';
export const COUNT_FIELDS = Object.freeze(['sales', 'stockMovements', 'customers', 'lastSaleId']);
// Clave pública de age: bech32, "age1" + 58 caracteres del alfabeto bech32 (en minúsculas).
const RECIPIENT_RE = /^age1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{58}$/;
export const DB_NAME_RE = /^[A-Za-z0-9_]{1,64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SHA_PREFIX_RE = /^[0-9a-f]{16}$/;
const TAIL_BYTES = 1024;
const STDERR_LIMIT = 16 * 1024;
const STDOUT_LIMIT = 1024 * 1024;
const MYSQL_TIMEOUT_MS = 2 * 60_000;
// La tarea se corta a la hora (plan, decisión 7). Peor caso de rclone: 3 subidas (diarios, mensuales, anuales) + 1
// retención = 4 llamadas × 10 min = 40 min; quedan ~20 min para el volcado, el cifrado, la copia local y las consultas.
const RCLONE_TIMEOUT_MS = 10 * 60_000;

export class BackupError extends Error {
  /** @param {string} code uno de ERROR_CODES. @param {string} [hint] texto ya filtrado para el log. */
  constructor(code, hint = '') {
    super(code);
    if (!ERROR_CODES.includes(code)) throw new TypeError(`código desconocido: ${code}`);
    this.code = code;
    this.hint = hint;
  }
}

// ------------------------------------------------------------------------------------------------ fechas

const localFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

/** Fecha y hora del local (no de la PC) para una instancia UTC. */
export function localParts(date) {
  const p = Object.fromEntries(localFormat.formatToParts(date).map(part => [part.type, part.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, clock: `${p.hour}:${p.minute}:${p.second}`, compact: `${p.hour}${p.minute}${p.second}` };
}

/** Fecha comercial (CLAUDE.md, regla 8): el día en la zona horaria del local. */
export const commercialDate = date => localParts(date).date;

/** `AAAA-MM-DD` menos `days` días, sin depender de la zona de la PC. */
export function minusDays(day, days) {
  if (!DATE_RE.test(day)) throw new TypeError('fecha inválida');
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

export const backupFileName = date => { const p = localParts(date); return `indecia-${p.date}-${p.compact}.sql.gz.age`; };

// ------------------------------------------------------------------------------------------------ texto seguro

/**
 * Primera línea no vacía de un stderr, filtrada para el log: sin claves, contraseñas, tokens, rutas ni cadenas largas
 * que puedan ser un secreto. Como mucho 160 caracteres.
 */
export function sanitizeLine(text) {
  const first = String(text ?? '').split(/\r?\n/).map(line => line.trim()).find(Boolean) ?? '';
  return first
    .replace(/AGE-SECRET-KEY-1[0-9A-Za-z]*/gi, '[clave]')
    .replace(/\b(password|passwd|pwd|token|secret|client_secret|access_token|refresh_token|key|pass)(["']?\s*[:=]\s*)("[^"]*"|'[^']*'|\S+)/gi, '$1$2[oculto]')
    .replace(/\b(?:ya29\.|1\/\/)[\w.\-]+/g, '[oculto]')
    .replace(/\b[A-Za-z]:[\\/][^\s"'<>|]*/g, '[ruta]')
    .replace(/\\\\[^\s"'<>|]+/g, '[ruta]')
    .replace(/(^|[\s"'(=])\/[^\s"'<>|]+/g, '$1[ruta]')
    .replace(/[A-Za-z0-9+/_\-.]{24,}={0,2}/g, '[oculto]')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .slice(0, 160);
}

// ------------------------------------------------------------------------------------------------ log

/**
 * Un archivo por día comercial en `logDir`. Si no se puede escribir, va a stderr (la tarea de Windows lo descarta, pero
 * en una corrida a mano se ve). Los textos los arma este script; lo que viene de un proceso hijo pasa por sanitizeLine.
 */
export function createLogger(logDir, now = () => new Date()) {
  const write = (level, step, message) => {
    const { date, clock } = localParts(now());
    const line = `${clock} ${level.padEnd(5)} [${step}] ${message}\n`;
    try {
      fs.mkdirSync(logDir, { recursive: true });
      fs.appendFileSync(path.join(logDir, `respaldo-${date}.log`), line, 'utf8');
    } catch {
      process.stderr.write(line);
    }
  };
  return { info: (step, message) => write('INFO', step, message), warn: (step, message) => write('AVISO', step, message),
    error: (step, message) => write('ERROR', step, message) };
}

/** Borra los logs de más de LOG_DAYS_KEPT días (solo los suyos, por el nombre). Devuelve cuántos borró. */
export function pruneLogs(logDir, today) {
  const limit = minusDays(today, LOG_DAYS_KEPT);
  let removed = 0;
  let names = [];
  try { names = fs.readdirSync(logDir); } catch { return 0; }
  for (const name of names) {
    const match = /^respaldo-(\d{4}-\d{2}-\d{2})\.log$/.exec(name);
    if (match && match[1] < limit) {
      try { fs.rmSync(path.join(logDir, name), { force: true }); removed++; } catch { /* queda para mañana */ }
    }
  }
  return removed;
}

// ------------------------------------------------------------------------------------------------ configuración

const CONFIG_KEYS = ['mysqldump', 'mysql', 'age', 'rclone', 'mysqlOptionsFile', 'database', 'recipients', 'rcloneConfig',
  'rcloneRemote', 'localCopyDir', 'workDir', 'logDir'];
const FILE_KEYS = ['mysqldump', 'mysql', 'age', 'rclone', 'mysqlOptionsFile', 'rcloneConfig'];
const DIR_KEYS = ['workDir', 'logDir'];
// remoto de rclone y carpeta: "indecia-drive:Indecia-respaldos". Sin comillas, sin "..", sin barra al final.
const REMOTE_RE = /^[A-Za-z0-9_][A-Za-z0-9_\-.]*:[A-Za-z0-9_\-./ ]*$/;

const isFile = file => { try { return fs.statSync(file).isFile(); } catch { return false; } };

/**
 * Valida la configuración. Los problemas nombran el campo, nunca el valor (podría ser un secreto pegado por error,
 * por ejemplo una clave privada en `recipients`).
 * @returns {{ config: object | null, problems: string[], partial: { logDir?: string, mysql?: string, mysqlOptionsFile?: string, database?: string } }}
 */
export function validateConfig(raw) {
  const problems = [];
  const partial = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { config: null, problems: ['el archivo no tiene un objeto JSON'], partial };
  const absolute = value => typeof value === 'string' && value.trim() !== '' && path.isAbsolute(value);

  for (const key of Object.keys(raw)) {
    if (!CONFIG_KEYS.includes(key) && !key.startsWith('_')) problems.push(`campo desconocido "${key.slice(0, 40)}" (¿mal escrito?)`);
  }
  for (const key of FILE_KEYS) {
    if (!absolute(raw[key])) problems.push(`${key}: tiene que ser una ruta completa`);
    else if (!isFile(raw[key])) problems.push(`${key}: no existe el archivo`);
  }
  for (const key of DIR_KEYS) if (!absolute(raw[key])) problems.push(`${key}: tiene que ser una ruta completa`);
  const database = raw.database ?? 'indecia';
  if (typeof database !== 'string' || !DB_NAME_RE.test(database)) problems.push('database: nombre inválido (letras, números y _)');
  if (raw.localCopyDir !== undefined && raw.localCopyDir !== null && !absolute(raw.localCopyDir)) problems.push('localCopyDir: tiene que ser una ruta completa o null');
  if (absolute(raw.localCopyDir) && absolute(raw.workDir) && path.resolve(raw.localCopyDir) === path.resolve(raw.workDir)) problems.push('localCopyDir: no puede ser la misma carpeta que workDir');
  if (typeof raw.rcloneRemote !== 'string' || !REMOTE_RE.test(raw.rcloneRemote) || raw.rcloneRemote.includes('..')) problems.push('rcloneRemote: tiene que ser "remoto:Carpeta"');

  const recipients = raw.recipients;
  if (!Array.isArray(recipients)) problems.push('recipients: tiene que ser una lista de claves públicas age1…');
  else {
    if (recipients.some(r => typeof r === 'string' && /AGE-SECRET-KEY/i.test(r))) problems.push('recipients: hay una clave PRIVADA; acá van solo las públicas (age1…). Sacala y cambiá esa clave');
    else if (recipients.some(r => typeof r !== 'string' || !RECIPIENT_RE.test(r))) problems.push('recipients: alguna no es una clave pública age1… válida');
    if (new Set(recipients).size !== recipients.length) problems.push('recipients: hay claves repetidas');
    if (recipients.length < 2) problems.push('recipients: hacen falta al menos 2 claves públicas (D-146: la de Agus y la de la dueña)');
  }

  // Lo mínimo para anotar CONFIG_INVALID en ScheduledRun aunque el resto esté mal.
  if (absolute(raw.logDir)) partial.logDir = raw.logDir;
  if (absolute(raw.mysql) && isFile(raw.mysql) && absolute(raw.mysqlOptionsFile) && isFile(raw.mysqlOptionsFile)
    && typeof database === 'string' && DB_NAME_RE.test(database)) Object.assign(partial, { mysql: raw.mysql, mysqlOptionsFile: raw.mysqlOptionsFile, database });

  if (problems.length) return { config: null, problems, partial };
  return {
    config: {
      mysqldump: raw.mysqldump, mysql: raw.mysql, age: raw.age, rclone: raw.rclone, mysqlOptionsFile: raw.mysqlOptionsFile,
      database, recipients: [...recipients], rcloneConfig: raw.rcloneConfig, rcloneRemote: raw.rcloneRemote.replace(/\/+$/, ''),
      localCopyDir: raw.localCopyDir ?? null, workDir: raw.workDir, logDir: raw.logDir,
    },
    problems, partial,
  };
}

/** Lee el JSON (tolera el BOM que deja el Bloc de notas). Nunca devuelve el contenido en un error. */
export function readConfigFile(configPath) {
  try {
    return { raw: JSON.parse(fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '')), problem: null };
  } catch (error) {
    return { raw: null, problem: error?.code === 'ENOENT' ? 'no existe el archivo de configuración' : 'el archivo de configuración no se pudo leer o no es JSON válido' };
  }
}

// ------------------------------------------------------------------------------------------------ SQL de ScheduledRun

/** Literal de texto SQL: duplica la comilla simple y escapa la barra invertida (sql_mode por defecto). */
export function sqlString(value) {
  if (typeof value !== 'string') throw new TypeError('sqlString espera texto');
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

const safeInt = value => Number.isSafeInteger(value) && value >= 0;

/** `DATETIME(6)` en UTC, como lo guarda Prisma. */
export function sqlDateTime(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) throw new TypeError('fecha inválida');
  return date.toISOString().replace('T', ' ').replace('Z', '');
}

/** Normaliza `detail` al contrato de `06` §4.9 y rechaza cualquier cosa fuera de él. */
export function buildDetail(input) {
  const counts = input.counts ?? null;
  if (counts !== null && !COUNT_FIELDS.every(field => safeInt(counts[field]))) throw new TypeError('counts inválidos');
  if (input.sizeBytes != null && !safeInt(input.sizeBytes)) throw new TypeError('sizeBytes inválido');
  if (!safeInt(input.durationMs)) throw new TypeError('durationMs inválido');
  if (input.sha256Prefix != null && !SHA_PREFIX_RE.test(input.sha256Prefix)) throw new TypeError('sha256Prefix inválido');
  if (input.errorCode != null && !ERROR_CODES.includes(input.errorCode)) throw new TypeError('errorCode inválido');
  if (typeof input.uploaded !== 'boolean') throw new TypeError('uploaded inválido');
  if (input.localCopy !== null && typeof input.localCopy !== 'boolean') throw new TypeError('localCopy inválido');
  return {
    sizeBytes: input.sizeBytes ?? null, durationMs: input.durationMs, sha256Prefix: input.sha256Prefix ?? null,
    uploaded: input.uploaded, localCopy: input.localCopy, errorCode: input.errorCode ?? null,
    counts: counts && Object.fromEntries(COUNT_FIELDS.map(field => [field, counts[field]])),
  };
}

/**
 * La fila del día (`job` + `runDate` es única). Upsert en los dos momentos: si al empezar MySQL no respondió, el final
 * igual crea la fila. `startedAt`/`finishedAt` son instantes UTC del reloj del script.
 */
export function buildRunSql({ runDate, result, startedAt, finishedAt = null, detail = null }) {
  if (typeof runDate !== 'string' || !DATE_RE.test(runDate)) throw new TypeError('runDate inválida');
  if (!RESULTS.includes(result)) throw new TypeError('result inválido');
  const started = `'${sqlDateTime(startedAt)}'`;
  const finished = finishedAt ? `'${sqlDateTime(finishedAt)}'` : 'NULL';
  const detailSql = detail ? `CAST(${sqlString(JSON.stringify(buildDetail(detail)))} AS JSON)` : 'NULL';
  return `/* indecia-backup:run */ INSERT INTO \`ScheduledRun\` (\`job\`, \`runDate\`, \`startedAt\`, \`finishedAt\`, \`result\`, \`detail\`) `
    + `VALUES ('${JOB}', '${runDate}', ${started}, ${finished}, '${result}', ${detailSql}) `
    + `ON DUPLICATE KEY UPDATE \`startedAt\` = ${started}, \`finishedAt\` = ${finished}, \`result\` = '${result}', \`detail\` = ${detailSql};\n`;
}

/**
 * ¿Ya hubo un respaldo OK que llegó a Drive este mes / este año (antes de hoy)? Con `uploaded` = true: si el primero
 * del mes no llegó a Drive, el siguiente es el que va a `mensuales/`.
 */
export function buildPriorSql(runDate) {
  if (!DATE_RE.test(runDate)) throw new TypeError('runDate inválida');
  const month = `${runDate.slice(0, 7)}-01`, year = `${runDate.slice(0, 4)}-01-01`;
  return `/* indecia-backup:prior */ SELECT COALESCE(SUM(\`runDate\` >= '${month}'), 0), COUNT(*) FROM \`ScheduledRun\` `
    + `WHERE \`job\` = '${JOB}' AND \`result\` = 'OK' AND \`detail\`->>'$.uploaded' = 'true' `
    + `AND \`runDate\` >= '${year}' AND \`runDate\` < '${runDate}';\n`;
}

/** Los conteos que se comparan al restaurar (tablas del schema.prisma, sin @@map) y la cantidad de tablas. */
export const COUNTS_SQL = '/* indecia-backup:counts */ SELECT (SELECT COUNT(*) FROM `Sale`), (SELECT COUNT(*) FROM `StockMovement`), '
  + '(SELECT COUNT(*) FROM `Customer`), (SELECT COALESCE(MAX(`id`), 0) FROM `Sale`), '
  + "(SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE');\n";

const parseRow = (stdout, columns) => {
  const cells = String(stdout).trim().split(/\r?\n/)[0]?.split('\t') ?? [];
  if (cells.length !== columns || !cells.every(cell => /^\d{1,15}$/.test(cell))) return null;
  return cells.map(Number);
};

export function parseCounts(stdout) {
  const row = parseRow(stdout, 5);
  return row && { sales: row[0], stockMovements: row[1], customers: row[2], lastSaleId: row[3], tables: row[4] };
}

export function parsePrior(stdout) {
  const row = parseRow(stdout, 2);
  return row && { okThisMonth: row[0], okThisYear: row[1] };
}

// ------------------------------------------------------------------------------------------------ controles puntuales
//
// Plan, decisión 6 (CP-SEG-21): al restaurar tienen que coincidir las ventas del último día comercial, el stock de 5
// productos, el saldo de 3 clientes y el último turno. Son importes: van SOLO en la línea de conteos, dentro del archivo
// cifrado; nunca en `detail` ni en el log. Todo como texto (los DECIMAL de MySQL pasan por CAST AS CHAR, sin float).
//
// Elección determinista: el último día con ventas confirmadas no anuladas; los 5 SKU de id más alto con movimientos; los
// 3 clientes de id más alto con algún cobrable vigente (la misma cuenta que `customer-balance.ts`: cobrables de ventas no
// anuladas o saldos iniciales, en pesos, menos lo aplicado por cobros no revertidos); el turno de id más alto. Después del
// volcado y al restaurar se consultan las MISMAS claves, así un SKU o un cliente nuevo no cambia qué se compara.

const ID_RE = /^\d{1,20}$/;
const DECIMAL_RE = /^-?\d{1,30}(\.\d{1,15})?$/;
const SALES_OF_DAY = "`status` = 'CONFIRMED' AND `cancelledAt` IS NULL";
const APPLIED = 'COALESCE((SELECT SUM(a.`amount`) FROM `PaymentAllocation` a JOIN `PaymentReceipt` r ON r.`id` = a.`receiptId` '
  + 'WHERE a.`collectibleId` = c.`id` AND r.`reversedAt` IS NULL), 0)';
const PENDING = "c.`customerId` IS NOT NULL AND c.`currency` = 'ARS' AND (c.`saleId` IS NULL OR EXISTS (SELECT 1 FROM `Sale` s WHERE s.`id` = c.`saleId` AND s.`cancelledAt` IS NULL))";

/**
 * SQL de los controles puntuales. Sin `keys`, elige qué comparar; con `keys` (las de una corrida anterior), consulta
 * exactamente esas. Las claves se validan acá: solo dígitos y una fecha AAAA-MM-DD.
 */
export function buildChecksSql(keys = null) {
  if (keys) {
    if (keys.day !== null && !DATE_RE.test(keys.day)) throw new TypeError('día inválido');
    if (![...keys.skuIds, ...keys.customerIds].every(id => ID_RE.test(id)) || (keys.shiftId !== null && !ID_RE.test(keys.shiftId))) throw new TypeError('id inválido');
  }
  const day = keys ? (keys.day === null ? null : `'${keys.day}'`) : `(SELECT MAX(\`businessDate\`) FROM \`Sale\` WHERE ${SALES_OF_DAY})`;
  const statements = ['/* indecia-backup:checks */'];
  if (day) statements.push(`SELECT 'day', DATE_FORMAT(\`businessDate\`, '%Y-%m-%d'), COUNT(*), CAST(SUM(\`total\`) AS CHAR) FROM \`Sale\` WHERE ${SALES_OF_DAY} AND \`businessDate\` = ${day} GROUP BY \`businessDate\`;`);
  if (!keys) statements.push('SELECT \'sku\', `skuId`, CAST(SUM(`quantity`) AS CHAR) FROM `StockMovement` GROUP BY `skuId` ORDER BY `skuId` DESC LIMIT 5;');
  else if (keys.skuIds.length) statements.push(`SELECT 'sku', \`skuId\`, CAST(SUM(\`quantity\`) AS CHAR) FROM \`StockMovement\` WHERE \`skuId\` IN (${keys.skuIds.join(', ')}) GROUP BY \`skuId\` ORDER BY \`skuId\` DESC;`);
  if (!keys || keys.customerIds.length) {
    const only = keys ? ` AND c.\`customerId\` IN (${keys.customerIds.join(', ')})` : '';
    statements.push(`SELECT 'customer', c.\`customerId\`, CAST(SUM(c.\`amount\` - ${APPLIED}) AS CHAR) FROM \`Collectible\` c WHERE ${PENDING}${only} GROUP BY c.\`customerId\` ORDER BY c.\`customerId\` DESC${keys ? '' : ' LIMIT 3'};`);
  }
  if (!keys || keys.shiftId !== null) {
    statements.push(`SELECT 'shift', \`id\`, \`status\`, CAST(\`openingCash\` AS CHAR), COALESCE(CAST(\`expectedCash\` AS CHAR), '-'), COALESCE(CAST(\`countedCash\` AS CHAR), '-') FROM \`Shift\` ${keys ? `WHERE \`id\` = ${keys.shiftId}` : 'ORDER BY `id` DESC LIMIT 1'};`);
  }
  return `${statements.join('\n')}\n`;
}

const money = value => DECIMAL_RE.test(value);
const moneyOrNone = value => value === '-' || DECIMAL_RE.test(value);

/** Lee la salida de buildChecksSql. null si alguna línea no tiene el formato esperado. */
export function parseChecks(stdout) {
  const checks = { lastDay: null, stock: [], balances: [], lastShift: null };
  for (const line of String(stdout).split(/\r?\n/).filter(Boolean)) {
    const cells = line.split('\t');
    const [tag] = cells;
    if (tag === 'day' && cells.length === 4 && DATE_RE.test(cells[1]) && ID_RE.test(cells[2]) && money(cells[3])) checks.lastDay = { date: cells[1], sales: cells[2], total: cells[3] };
    else if (tag === 'sku' && cells.length === 3 && ID_RE.test(cells[1]) && money(cells[2])) checks.stock.push({ skuId: cells[1], quantity: cells[2] });
    else if (tag === 'customer' && cells.length === 3 && ID_RE.test(cells[1]) && money(cells[2])) checks.balances.push({ customerId: cells[1], balance: cells[2] });
    else if (tag === 'shift' && cells.length === 6 && ID_RE.test(cells[1]) && /^[A-Z_]{1,20}$/.test(cells[2]) && money(cells[3]) && moneyOrNone(cells[4]) && moneyOrNone(cells[5])) {
      checks.lastShift = { id: cells[1], status: cells[2], openingCash: cells[3], expectedCash: cells[4], countedCash: cells[5] };
    } else return null;
  }
  return checks;
}

/** Las claves de unos controles, para volver a consultar exactamente lo mismo. */
export const checksKeys = checks => ({ day: checks.lastDay?.date ?? null, skuIds: checks.stock.map(item => item.skuId),
  customerIds: checks.balances.map(item => item.customerId), shiftId: checks.lastShift?.id ?? null });

/**
 * La línea que va al final del SQL en claro, dentro del cifrado. Los conteos y los controles se toman antes del volcado
 * y otra vez después: el volcado es una foto de un instante entre los dos. Si cambiaron (alguien vendió mientras tanto),
 * se anota también `upTo` / `checksUpTo` y `restaurar.mjs` acepta el rango (conteos) o cualquiera de los dos valores
 * (controles). Ventas, movimientos y clientes nunca se borran (RNF-05), así que los conteos solo crecen.
 */
export function countsTrailer(before, after, checksBefore = null, checksAfter = null) {
  const pick = counts => ({ ...Object.fromEntries(COUNT_FIELDS.map(field => [field, counts[field]])), tables: counts.tables });
  const line = pick(before);
  if (after && Object.keys(line).some(key => after[key] !== line[key])) line.upTo = pick(after);
  if (checksBefore) {
    line.checks = checksBefore;
    if (checksAfter && JSON.stringify(checksAfter) !== JSON.stringify(checksBefore)) line.checksUpTo = checksAfter;
  }
  return `\n${COUNTS_PREFIX}${JSON.stringify(line)}\n`;
}

/** ¿La última línea del volcado es la de fin de mysqldump? */
export function dumpCompleted(tail) {
  const text = Buffer.isBuffer(tail) ? tail.toString('latin1') : String(tail);
  const trimmed = text.replace(/\s+$/, '');
  return /^-- Dump completed\b/.test(trimmed.slice(trimmed.lastIndexOf('\n') + 1));
}

// ------------------------------------------------------------------------------------------------ procesos

/** Espera a que termine un proceso hijo, junta como mucho 16 KB de stderr. Nunca rechaza. */
export function waitChild(child) {
  return new Promise(resolve => {
    const chunks = [];
    let length = 0, settled = false;
    child.stderr?.on('data', chunk => { if (length < STDERR_LIMIT) { chunks.push(chunk); length += chunk.length; } });
    const done = (code, error) => {
      if (settled) return;
      settled = true;
      resolve({ code, error, stderr: Buffer.concat(chunks).toString('utf8') });
    };
    child.on('error', error => done(null, error));
    child.on('close', code => done(code, null));
  });
}

/** Corre un proceso con una entrada opcional por stdin. Nunca rechaza. */
export function runProcess(spawnFn, command, args, { input = null, timeoutMs = 0 } = {}) {
  let child;
  try {
    child = spawnFn(command, args, { stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'pipe'], windowsHide: true });
  } catch (error) {
    return Promise.resolve({ code: null, error, stdout: '', stderr: '', timedOut: false });
  }
  const out = [];
  let outLength = 0, timedOut = false;
  child.stdout.on('data', chunk => { if (outLength < STDOUT_LIMIT) { out.push(chunk); outLength += chunk.length; } });
  const timer = timeoutMs ? setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs) : null;
  if (input !== null) { child.stdin.on('error', () => { /* el proceso terminó antes de leer todo; lo dice su código */ }); child.stdin.end(input); }
  return waitChild(child).then(({ code, error, stderr }) => {
    if (timer) clearTimeout(timer);
    return { code, error, stdout: Buffer.concat(out).toString('utf8'), stderr, timedOut };
  });
}

/** Resumen apto para el log: código de salida y, como mucho, la primera línea filtrada de stderr. */
export function describeFailure(res) {
  if (res.timedOut) return 'se cortó por tiempo';
  if (res.error) return `no se pudo ejecutar (${String(res.error.code ?? 'error').replace(/[^A-Z0-9_]/gi, '').slice(0, 20)})`;
  const line = sanitizeLine(res.stderr);
  return `código ${res.code}${line ? `: ${line}` : ''}`;
}

export const mysqlArgs = (optionsFile, database) => [`--defaults-file=${optionsFile}`, '--batch', '--skip-column-names',
  '--default-character-set=utf8mb4', '--connect-timeout=10', ...(database ? [database] : [])];

export const dumpArgs = config => [`--defaults-file=${config.mysqlOptionsFile}`, '--single-transaction', '--quick',
  '--no-tablespaces', '--hex-blob', '--set-gtid-purged=OFF', '--default-character-set=utf8mb4', '--triggers', config.database];

export const ageEncryptArgs = recipients => recipients.flatMap(recipient => ['-r', recipient]);

const rcloneBase = config => ['--config', config.rcloneConfig, '--ask-password=false', '--retries', '3'];
export const rcloneCopyArgs = (config, file, folder) => ['copyto', ...rcloneBase(config), '--immutable', file,
  `${config.rcloneRemote}/${folder}/${path.basename(file)}`];
// Solo `diarios/`, solo los archivos del respaldo y a la papelera (CP-SEG-22): nunca `mensuales/` ni `anuales/`.
export const rcloneRetentionArgs = config => ['delete', ...rcloneBase(config), '--min-age', DRIVE_DAILY_MIN_AGE,
  '--include', 'indecia-*.sql.gz.age', '--drive-use-trash=true', `${config.rcloneRemote}/${DRIVE_FOLDERS.daily}`];

// ------------------------------------------------------------------------------------------------ volcado y cifrado

/**
 * mysqldump → control del final → línea de conteos → gzip → age → archivo, en un solo flujo. Lo único que toca el
 * disco es la salida de age. Calcula tamaño y sha256 del `.age` al pasar.
 */
export async function dumpAndEncrypt({ config, spawnFn, workFile, trailer }) {
  const kill = child => { try { child.kill(); } catch { /* ya terminó */ } };
  const dump = spawnFn(config.mysqldump, dumpArgs(config), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const age = spawnFn(config.age, ageEncryptArgs(config.recipients), { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const dumpDone = waitChild(dump), ageDone = waitChild(age);

  let tail = Buffer.alloc(0);
  const checker = new Transform({
    transform(chunk, _encoding, callback) {
      tail = Buffer.concat([tail, chunk.subarray(-TAIL_BYTES)]).subarray(-TAIL_BYTES);
      callback(null, chunk);
    },
    // Al terminar el volcado, antes de cerrar el gzip: código 0, la línea de fin y recién ahí los conteos.
    flush(callback) {
      (async () => {
        const result = await dumpDone;
        if (result.code !== 0) throw new BackupError('DUMP_FAILED', describeFailure(result));
        if (!dumpCompleted(tail)) throw new BackupError('DUMP_INCOMPLETE', 'el volcado no termina con "-- Dump completed"');
        return Buffer.from(await trailer(), 'utf8');
      })().then(buffer => callback(null, buffer), callback);
    },
  });

  const hash = createHash('sha256');
  let size = 0;
  const meter = new Transform({ transform(chunk, _encoding, callback) { hash.update(chunk); size += chunk.length; callback(null, chunk); } });
  const abort = error => { kill(dump); kill(age); throw error; };
  const [input, output] = await Promise.allSettled([
    pipeline(dump.stdout, checker, zlib.createGzip(), age.stdin).catch(abort),
    pipeline(age.stdout, meter, fs.createWriteStream(workFile, { flags: 'wx', mode: 0o600 })).catch(abort),
  ]);
  const [dumpResult, ageResult] = await Promise.all([dumpDone, ageDone]);

  if (input.status === 'rejected' && input.reason instanceof BackupError) throw input.reason;
  if (ageResult.code !== 0) throw new BackupError('ENCRYPT_FAILED', describeFailure(ageResult));
  if (dumpResult.code !== 0) throw new BackupError('DUMP_FAILED', describeFailure(dumpResult));
  if (input.status === 'rejected' || output.status === 'rejected') throw new BackupError('ENCRYPT_FAILED', 'se cortó el flujo del cifrado');
  if (size === 0) throw new BackupError('ENCRYPT_FAILED', 'age no devolvió nada');
  return { sizeBytes: size, sha256Prefix: hash.digest('hex').slice(0, 16) };
}

// ------------------------------------------------------------------------------------------------ copia local

/** Copia al lado (`.part` y después renombra: una copia a medias nunca parece completa) y deja las últimas 14. */
export async function copyLocal(workFile, localCopyDir) {
  await fsp.mkdir(localCopyDir, { recursive: true });
  const target = path.join(localCopyDir, path.basename(workFile));
  const partial = `${target}.part`;
  try {
    await fsp.copyFile(workFile, partial, fs.constants.COPYFILE_EXCL);
    await fsp.rename(partial, target);
  } catch (error) {
    await fsp.rm(partial, { force: true }).catch(() => {});
    throw error;
  }
}

export async function pruneLocalCopies(localCopyDir, keep = LOCAL_COPIES_KEPT) {
  const names = (await fsp.readdir(localCopyDir)).filter(name => BACKUP_NAME_RE.test(name)).sort().reverse();
  for (const name of names.slice(keep)) await fsp.rm(path.join(localCopyDir, name), { force: true });
  return Math.max(0, names.length - keep);
}

// ------------------------------------------------------------------------------------------------ corrida completa

/**
 * ¿Hay una instalación en curso? Solo "no existe" (ENOENT) es que no. Cualquier otro error (sin permiso para mirar, la
 * carpeta no es una carpeta, el disco no responde) se trata como que sí: ante la duda, no se vuelca.
 */
export function installInProgress(lockFile) {
  if (!lockFile) return false;
  try {
    fs.statSync(lockFile);
    return true;
  } catch (error) {
    return error?.code !== 'ENOENT';
  }
}

// Si hay más de un problema, `errorCode` lleva el más grave (el contrato tiene un solo código).
const SEVERITY = ['UPLOAD_FAILED', 'LOCAL_COPY_FAILED', 'RETENTION_FAILED'];
const worst = (current, next) => (current === null || SEVERITY.indexOf(next) < SEVERITY.indexOf(current) ? next : current);

/**
 * El respaldo nocturno completo. Nunca lanza: devuelve el resultado y el código de salida.
 * @param {{ configPath: string, spawnFn?: Function, now?: () => Date, installLockFile?: string | null }} options
 */
export async function runBackup({ configPath, spawnFn = nodeSpawn, now = () => new Date(), installLockFile = null }) {
  const startedAt = now();
  const runDate = commercialDate(startedAt);
  const { raw, problem } = readConfigFile(configPath);
  const { config, problems, partial } = problem ? { config: null, problems: [problem], partial: {} } : validateConfig(raw);
  const log = createLogger(config?.logDir ?? partial.logDir ?? DEFAULT_LOG_DIR, now);
  log.info('inicio', `respaldo del ${runDate}`);
  const pruned = pruneLogs(config?.logDir ?? partial.logDir ?? DEFAULT_LOG_DIR, runDate);
  if (pruned) log.info('logs', `borrados ${pruned} logs de más de ${LOG_DAYS_KEPT} días`);

  const mysqlConn = config ?? (partial.mysql ? partial : null);
  const query = sql => runProcess(spawnFn, mysqlConn.mysql, mysqlArgs(mysqlConn.mysqlOptionsFile, mysqlConn.database), { input: sql, timeoutMs: MYSQL_TIMEOUT_MS });
  const record = async (result, detail, finishedAt) => {
    if (!mysqlConn) { log.warn('ScheduledRun', `no se anota (${result}): la configuración no alcanza para conectarse`); return; }
    const res = await query(buildRunSql({ runDate, result, startedAt, finishedAt, detail }));
    if (res.code === 0) log.info('ScheduledRun', `anotado ${result}`);
    else log.warn('ScheduledRun', `no se pudo anotar ${result} (${describeFailure(res)}); la app avisa si no hay un OK en 26 h`);
  };

  const state = { sizeBytes: null, sha256Prefix: null, uploaded: false, localCopy: config?.localCopyDir ? false : null, errorCode: null, counts: null };
  let result = 'FAILED';
  let workFile = null;
  let dailyUploaded = false;

  if (!config) {
    for (const item of problems) log.error('config', item);
    state.errorCode = 'CONFIG_INVALID';
    await record('RUNNING', null, null);
  } else {
    log.info('config', `ok: ${config.recipients.length} destinatarios, copia local ${config.localCopyDir ? 'sí' : 'no'}`);
    await record('RUNNING', null, null);
    let runningLock = null;
    try {
      // 2. Instalación en curso: un ALTER en medio del volcado rompe la foto. Primero se deja el bloqueo propio y después
      // se mira el de instalar.ps1, que hace lo mismo al revés: así, si arrancan a la vez, al menos uno ve al otro.
      fs.mkdirSync(config.workDir, { recursive: true });
      const lockPath = path.join(config.workDir, RUNNING_LOCK_NAME);
      try {
        fs.writeFileSync(lockPath, `respaldo ${runDate}\n`);
        runningLock = lockPath;
      } catch {
        // Sin el bloqueo propio, instalar.ps1 no puede ver que hay un respaldo corriendo: no se vuelca. De la lista cerrada,
        // INSTALL_IN_PROGRESS es lo más cercano (no se puede asegurar que no haya una instalación en curso).
        throw new BackupError('INSTALL_IN_PROGRESS', 'no se pudo dejar el bloqueo del respaldo en workDir (¿permisos?); no se vuelca');
      }
      if (installInProgress(installLockFile)) throw new BackupError('INSTALL_IN_PROGRESS', 'hay una instalación en curso (instalar.ps1); se reintenta mañana o a mano');

      // Restos de una corrida cortada (cifrados; nunca hay nada en claro): solo los archivos del respaldo.
      for (const name of fs.readdirSync(config.workDir)) {
        if (BACKUP_NAME_RE.test(name)) { fs.rmSync(path.join(config.workDir, name), { force: true }); log.warn('trabajo', 'borrado un archivo de una corrida anterior cortada'); }
      }

      // 3. Conteos antes del volcado.
      const beforeRes = await query(COUNTS_SQL);
      const before = beforeRes.code === 0 ? parseCounts(beforeRes.stdout) : null;
      if (!before) throw new BackupError('DUMP_FAILED', `no se pudieron contar las filas (${describeFailure(beforeRes)})`);
      state.counts = before;
      log.info('conteos', `ventas ${before.sales}, movimientos ${before.stockMovements}, clientes ${before.customers}, última venta ${before.lastSaleId}, tablas ${before.tables}`);
      // Controles puntuales (importes): solo a la línea cifrada, nunca al log. Si fallan, el respaldo sigue igual y
      // restaurar.mjs lo marca en rojo.
      const checksRes = await query(buildChecksSql());
      const checksBefore = checksRes.code === 0 ? parseChecks(checksRes.stdout) : null;
      if (!checksBefore) log.warn('controles', `no se pudieron tomar los controles puntuales (${describeFailure(checksRes)}); el respaldo sigue sin ellos`);

      // 4. Volcado → gzip → age.
      workFile = path.join(config.workDir, backupFileName(startedAt));
      log.info('volcado', 'empieza (mysqldump → gzip → age)');
      const trailer = async () => {
        const afterRes = await query(COUNTS_SQL);
        const after = afterRes.code === 0 ? parseCounts(afterRes.stdout) : null;
        if (!after) log.warn('conteos', 'no se pudieron repetir después del volcado; queda solo el de antes');
        else if (COUNT_FIELDS.some(field => after[field] !== before[field])) log.warn('conteos', 'cambiaron durante el volcado; se anota el rango');
        let checksAfter = null;
        if (checksBefore) {
          const res = await query(buildChecksSql(checksKeys(checksBefore)));
          checksAfter = res.code === 0 ? parseChecks(res.stdout) : null;
          if (!checksAfter) log.warn('controles', 'no se pudieron repetir después del volcado; quedan solo los de antes');
          else if (JSON.stringify(checksAfter) !== JSON.stringify(checksBefore)) log.warn('controles', 'cambiaron durante el volcado; se anotan los dos');
        }
        return countsTrailer(before, after, checksBefore, checksAfter);
      };
      Object.assign(state, await dumpAndEncrypt({ config, spawnFn, workFile, trailer }));
      log.info('cifrado', `ok: ${state.sizeBytes} bytes, sha256 ${state.sha256Prefix}…`);

      // 5. Copia local.
      if (config.localCopyDir) {
        try {
          await copyLocal(workFile, config.localCopyDir);
          state.localCopy = true;
          log.info('copia local', 'ok');
        } catch (error) {
          state.errorCode = worst(state.errorCode, 'LOCAL_COPY_FAILED');
          log.error('copia local', `falló (${String(error?.code ?? 'error').replace(/[^A-Z0-9_]/gi, '').slice(0, 20)})`);
        }
        if (state.localCopy) {
          try {
            const removed = await pruneLocalCopies(config.localCopyDir);
            if (removed) log.info('copia local', `borradas ${removed} copias viejas (quedan ${LOCAL_COPIES_KEPT})`);
          } catch (error) {
            // La copia de hoy está; si no se pueden borrar las viejas, el disco se llena con el tiempo: se avisa.
            state.errorCode = worst(state.errorCode, 'LOCAL_COPY_FAILED');
            log.error('copia local', `no se pudieron borrar las viejas (${String(error?.code ?? 'error').replace(/[^A-Z0-9_]/gi, '').slice(0, 20)})`);
          }
        }
      }

      // 6. Subida a Drive: diarios/ siempre; mensuales/ y anuales/ si es el primer OK subido del mes o del año.
      const priorRes = await query(buildPriorSql(runDate));
      const prior = priorRes.code === 0 ? parsePrior(priorRes.stdout) : null;
      // Si no se pudo consultar, se sube de más (un archivo repetido en mensuales/ cuesta poco; uno que falta, no).
      if (!prior) log.warn('subida', `no se pudo consultar ScheduledRun (${describeFailure(priorRes)}); se sube también a mensuales/ y anuales/`);
      const folders = [DRIVE_FOLDERS.daily];
      if (!prior || prior.okThisMonth === 0) folders.push(DRIVE_FOLDERS.monthly);
      if (!prior || prior.okThisYear === 0) folders.push(DRIVE_FOLDERS.yearly);
      let allUploaded = true;
      for (const folder of folders) {
        const res = await runProcess(spawnFn, config.rclone, rcloneCopyArgs(config, workFile, folder), { timeoutMs: RCLONE_TIMEOUT_MS });
        if (res.code === 0) {
          log.info('subida', `${folder}/: ok`);
          if (folder === DRIVE_FOLDERS.daily) dailyUploaded = true;
        } else {
          allUploaded = false;
          log.error('subida', `${folder}/: falló (${describeFailure(res)})`);
          if (folder === DRIVE_FOLDERS.daily) break; // sin red: no tiene sentido intentar las otras
        }
      }
      // `uploaded` = llegó todo lo que tenía que llegar. Si faltó mensuales/ o anuales/, queda en false y mañana, como
      // este OK no cuenta como "subido", se vuelve a intentar mensuales/ y anuales/.
      state.uploaded = allUploaded;
      if (!allUploaded) state.errorCode = worst(state.errorCode, 'UPLOAD_FAILED');

      // 7. Retención en Drive, solo si la diaria de hoy llegó: nunca se borran diarias viejas el día que la nueva no
      // subió (sin red tampoco funcionaría). Si falla, el respaldo de hoy igual está a salvo: no tumba un OK ni cambia
      // `uploaded`; queda en `errorCode` solo si no hay un problema más grave, y se reintenta mañana.
      if (dailyUploaded) {
        const res = await runProcess(spawnFn, config.rclone, rcloneRetentionArgs(config), { timeoutMs: RCLONE_TIMEOUT_MS });
        if (res.code === 0) log.info('retención', `diarios/: ok (más de ${DRIVE_DAILY_MIN_AGE}, a la papelera)`);
        else { state.errorCode = worst(state.errorCode, 'RETENTION_FAILED'); log.error('retención', `falló (${describeFailure(res)})`); }
      }

      // OK si el archivo de hoy quedó en algún lado: la diaria en Drive o la copia local. Si faltó la mensual o la anual,
      // igual es OK (la diaria está), con uploaded false (aviso leve en la app, y mañana se reintentan).
      result = dailyUploaded || state.localCopy === true ? 'OK' : 'FAILED';
    } catch (error) {
      state.errorCode = error instanceof BackupError ? error.code : (state.sizeBytes === null ? 'ENCRYPT_FAILED' : 'UPLOAD_FAILED');
      const hint = error instanceof BackupError ? error.hint : `error inesperado (${String(error?.code ?? error?.name ?? 'error').replace(/[^A-Za-z0-9_]/g, '').slice(0, 30)})`;
      log.error('respaldo', `${state.errorCode}${hint ? `: ${hint}` : ''}`);
      result = 'FAILED';
    } finally {
      // 8. El archivo de trabajo se borra siempre (completo o a medias; nunca está en claro).
      if (workFile) {
        try { fs.rmSync(workFile, { force: true }); } catch { log.warn('trabajo', 'no se pudo borrar el archivo de trabajo'); }
      }
      if (runningLock) {
        try { fs.rmSync(runningLock, { force: true }); } catch { log.warn('trabajo', 'no se pudo borrar el bloqueo del respaldo'); }
      }
    }
  }

  // 9. Resultado.
  const finishedAt = now();
  const detail = { ...state, durationMs: Math.max(0, finishedAt.getTime() - startedAt.getTime()) };
  await record(result, detail, finishedAt);
  log.info('fin', `${result} en ${Math.round(detail.durationMs / 1000)} s; subido ${detail.uploaded ? 'sí' : 'no'}; copia local ${detail.localCopy === null ? 'no configurada' : detail.localCopy ? 'sí' : 'no'}; código ${detail.errorCode ?? 'ninguno'}`);
  return { result, detail: buildDetail(detail), exitCode: result === 'OK' ? 0 : 1 };
}
