// Arma un respaldo de prueba en una carpeta temporal, con mysqldump, mysql, age y rclone falsos (`fakes/`), lanzados con
// el mismo Node de los tests. Todo es ficticio: no hay MySQL, age ni rclone reales.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBackup } from '../respaldo-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const fake = name => path.join(here, 'fakes', `${name}.mjs`);
export const MARKER = 'MARCADOR-EN-CLARO-7f3a9c';
export const SECRET = 'SECRETO-MYSQL-no-va-al-log-123';
export const TOKEN = 'ya29.TOKEN-FALSO-no-va-al-log-456';
export const RECIPIENTS = [`age1${'q'.repeat(58)}`, `age1${'p'.repeat(58)}`];
export const IDENTITY = `AGE-SECRET-KEY-1${'Q'.repeat(58)}`;
export const COUNTS = [120, 450, 30, 118, 4]; // ventas, movimientos, clientes, última venta, tablas (4 en el volcado falso)
// Controles puntuales ficticios, como los devuelve mysql --batch (con importes que nunca tienen que ir al log).
export const CHECKS = ['day 2026-12-02 12 34567.89', 'sku 45 12.500', 'sku 44 3.000', 'sku 40 -1.250', 'sku 33 0.000', 'sku 21 7.000',
  'customer 9 1500.00', 'customer 7 0.00', 'customer 3 250.50', 'shift 88 CONFIRMED 10000.00 25000.00 24990.00'].map(line => line.replaceAll(' ', '\t'));
// 23:00 del 02/12/2026 en Córdoba (UTC-3).
export const START = Date.parse('2026-12-03T02:00:00.000Z');

export function setupBackup(t, { scenario = {}, config = {}, localCopy = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'indecia-respaldo-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dirs = Object.fromEntries(['work', 'logs', 'drive', 'local', 'secret'].map(name => [name, path.join(root, name)]));
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true });
  const mysqlOptionsFile = path.join(dirs.secret, 'mysql.cnf');
  const rcloneConfig = path.join(dirs.secret, 'rclone.conf');
  fs.writeFileSync(mysqlOptionsFile, `[client]\nuser=indecia_backup\npassword=${SECRET}\n`);
  fs.writeFileSync(rcloneConfig, `[indecia-drive]\ntype = drive\nscope = drive.file\ntoken = {"access_token":"${TOKEN}"}\n`);
  const configPath = path.join(root, 'respaldo.json');
  const scenarioPath = path.join(root, 'scenario.json');
  const recordFile = path.join(root, 'records.jsonl');
  const fullConfig = { mysqldump: fake('mysqldump'), mysql: fake('mysql'), age: fake('age'), rclone: fake('rclone'), mysqlOptionsFile,
    database: 'indecia', recipients: RECIPIENTS, rcloneConfig, rcloneRemote: 'indecia-drive:Indecia-respaldos',
    localCopyDir: localCopy ? dirs.local : null, workDir: dirs.work, logDir: dirs.logs, ...config };
  const fullScenario = { recordFile, marker: MARKER, secret: SECRET, token: TOKEN, driveDir: dirs.drive, identity: IDENTITY,
    watchDirs: [dirs.work, dirs.logs, dirs.local], counts: COUNTS, checks: CHECKS,
    runningLock: path.join(dirs.work, 'respaldo-en-curso.lock'), restoreDb: 'indecia_restore_prueba', ...scenario };
  fs.writeFileSync(configPath, JSON.stringify(fullConfig));
  fs.writeFileSync(scenarioPath, JSON.stringify(fullScenario));
  const spawnFn = (command, args, options) => spawn(process.execPath, [command, ...args], { ...options, env: { ...process.env, FAKE_SCENARIO: scenarioPath } });
  const t0 = Date.now();
  const now = () => new Date(START + (Date.now() - t0));
  const lockFile = path.join(root, 'instalacion-en-curso.lock');
  return {
    root, dirs, configPath, spawnFn, lockFile, mysqlOptionsFile,
    records: () => (fs.existsSync(recordFile) ? fs.readFileSync(recordFile, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) : []),
    run: (options = {}) => runBackup({ configPath, spawnFn, now, installLockFile: lockFile, ...options }),
    logText: () => fs.readdirSync(dirs.logs).map(name => fs.readFileSync(path.join(dirs.logs, name), 'utf8')).join(''),
    filesIn: dir => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(name => path.join(dir, name)).filter(file => fs.statSync(file).isFile()) : []),
  };
}

/** Las sentencias de ScheduledRun que recibió el mysql falso, en orden, con su `detail` ya leído. */
export function runStatements(records) {
  return records.filter(entry => entry.tool === 'mysql' && entry.tag === 'indecia-backup:run').map(entry => {
    const result = /VALUES \('BACKUP', '[\d-]+', '[^']+', (?:NULL|'[^']+'), '([A-Z]+)'/.exec(entry.sql)?.[1];
    const detailMatch = /, CAST\('((?:[^']|'')*)' AS JSON\)\) ON DUPLICATE/.exec(entry.sql);
    return { sql: entry.sql, result, detail: detailMatch ? JSON.parse(detailMatch[1].replace(/''/g, "'")) : null };
  });
}
