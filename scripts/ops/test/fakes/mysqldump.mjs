// mysqldump falso: un volcado con una cadena marcadora en claro. A mitad del volcado revisa las carpetas vigiladas por
// si el SQL en claro (o un gzip sin cifrar) aparece en disco mientras corre el respaldo.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { record, scenario, sleep, write } from './common.mjs';

const args = process.argv.slice(2);
record({ tool: 'mysqldump', args, runningLock: scenario.runningLock ? fs.existsSync(scenario.runningLock) : null });
const mode = scenario.dump ?? 'ok';
await write('-- MySQL dump 10.13  Distrib 8.4.7\n--\n/*!40101 SET character_set_client = utf8 */;\n');
if (mode === 'fail') {
  process.stderr.write(`mysqldump: Got error: 1045: Access denied for user 'indecia_backup'@'localhost' (using password: YES) password=${scenario.secret} C:\\Users\\agus\\secreto\\mysql.cnf\n`);
  process.exit(2);
}
const tables = scenario.tables ?? ['Sale', 'StockMovement', 'Customer', '_prisma_migrations'];
for (const table of tables) await write(`DROP TABLE IF EXISTS \`${table}\`;\nCREATE TABLE \`${table}\` (\n  \`id\` bigint unsigned NOT NULL AUTO_INCREMENT\n) ENGINE=InnoDB;\n`);
const rows = scenario.rows ?? 3000;
const isGzip = content => content.length >= 2 && content[0] === 0x1f && content[1] === 0x8b;
for (let i = 0; i < rows; i++) {
  await write(`INSERT INTO \`Sale\` VALUES (${i},'${scenario.marker}','Cliente ficticio ${i}',1234.56);\n`);
  if (i === Math.floor(rows / 2)) {
    await sleep(150);
    const leaks = [];
    for (const dir of scenario.watchDirs ?? []) {
      for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
        const file = path.join(dir, name);
        if (!fs.statSync(file).isFile()) continue;
        const content = fs.readFileSync(file);
        let unzipped = Buffer.alloc(0);
        try { unzipped = zlib.gunzipSync(content, { finishFlush: zlib.constants.Z_SYNC_FLUSH }); } catch { /* no es gzip */ }
        if (content.includes(scenario.marker) || unzipped.includes(scenario.marker) || isGzip(content)) leaks.push(name);
      }
    }
    record({ tool: 'mysqldump-scan', leaks });
  }
}
if (mode !== 'incomplete') await write('-- Dump completed on 2026-12-02 23:00:01\n');
