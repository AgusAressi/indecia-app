// mysql falso: responde según la etiqueta del SQL y anota lo que recibe (del volcado, solo un resumen).
import { readStdin, record, records, scenario } from './common.mjs';

const args = process.argv.slice(2);
const database = args.find(arg => !arg.startsWith('--')) ?? null;
const sql = (await readStdin()).toString('utf8');
const tag = /^\/\* (indecia-[a-z-]+:[a-z-]+) \*\//.exec(sql)?.[1] ?? 'load';
if (scenario.mysqlDown) {
  process.stderr.write("ERROR 2003 (HY000): Can't connect to MySQL server on 'localhost:3306' (10061)\n");
  record({ tool: 'mysql', tag, failed: true });
  process.exit(1);
}
if (tag === 'load') {
  record({ tool: 'mysql', tag, database, args, bytes: sql.length, hasMarker: sql.includes(scenario.marker), hasTrailer: sql.includes('-- indecia-backup-counts: ') });
  process.exit(scenario.loadFails ? 1 : 0);
}
const previous = name => records().filter(entry => entry.tool === 'mysql' && entry.tag === name && entry.database === database).length;
const previousCounts = previous('indecia-backup:counts'), previousChecks = previous('indecia-backup:checks');
record({ tool: 'mysql', tag, database, args, sql });
const restoring = database === scenario.restoreDb;
const counts = restoring ? scenario.restoredCounts
  : previousCounts > 0 && scenario.countsAfter ? scenario.countsAfter : scenario.counts;
// Controles puntuales: el primero elige (antes del volcado), el segundo repite las claves (después), y en la base de
// prueba, lo restaurado.
const checks = restoring ? scenario.restoredChecks ?? scenario.checks
  : previousChecks > 0 && scenario.checksAfter ? scenario.checksAfter : scenario.checks;
if (tag === 'indecia-backup:checks' && scenario.checksFail) { process.stderr.write('ERROR 1142 (42000): SELECT command denied\n'); process.exit(1); }
const answers = {
  'indecia-backup:counts': counts?.join('\t'),
  'indecia-backup:checks': (checks ?? []).join('\n'),
  'indecia-backup:prior': scenario.prior ?? '0\t0',
  'indecia-restore:exists': scenario.dbExists ? '1' : '0',
  'indecia-restore:migrations-table': '1',
  'indecia-restore:last-migration': scenario.lastMigration ?? '202612010001_ejemplo',
};
if (answers[tag]) process.stdout.write(`${answers[tag]}\n`);
