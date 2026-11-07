import { readFileSync, realpathSync } from 'node:fs';
import { relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from '../database.js';
import { importSalesHistory, prepareSalesHistory } from './sales-history.js';

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const checksum = args.find(arg => arg.startsWith('--checksum='))?.slice(11);
  const files = args.filter(arg => arg !== '--apply' && arg !== '--dry-run' && !arg.startsWith('--checksum='));
  if (files.length !== 1 || files[0]!.startsWith('--') || (apply && args.includes('--dry-run')) || (apply && !/^[a-f0-9]{64}$/.test(checksum ?? ''))) throw new Error('Usage: sales-history-cli <private-file-path> [--dry-run | --apply --checksum=<reviewed-sha256>]');
  const sourcePath = realpathSync(files[0]!);
  const checkout = realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)));
  const location = relative(checkout, sourcePath);
  if (location !== '..' && !location.startsWith('..' + sep) && !isAbsolute(location)) throw new Error('Keep private source data outside the repository.');
  const input = readFileSync(sourcePath, 'utf8');
  const plan = prepareSalesHistory(input);
  if (!apply) { console.log(JSON.stringify({ mode: 'dry-run', ...plan.summary }, null, 2)); return; }
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !url.pathname.endsWith('_dev')) throw new Error('Import is restricted to a local *_dev database.');
  const db = createDatabase();
  try { console.log(JSON.stringify({ mode: 'applied', ...await importSalesHistory(db, input, checksum!) }, null, 2)); }
  finally { await db.$disconnect(); }
}
main().catch(() => { console.error('Historical import did not complete. Review source checksum, migration and local database. No private rows or credentials were logged.'); process.exitCode = 1; });
