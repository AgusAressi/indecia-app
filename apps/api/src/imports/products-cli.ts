import { readFileSync, realpathSync } from 'node:fs';
import { relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from '../database.js';
import { importApprovedProducts, prepareApprovedProducts } from './products.js';

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const files = args.filter(arg => arg !== '--apply' && arg !== '--dry-run');
  if (files.length !== 1 || files[0]!.startsWith('--') || (args.includes('--apply') && args.includes('--dry-run'))) throw new Error('Usage: products-cli <private-file-path> [--dry-run | --apply]');
  const sourcePath = realpathSync(files[0]!);
  const checkout = realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)));
  const location = relative(checkout, sourcePath);
  if (location !== '..' && !location.startsWith('..' + sep) && !isAbsolute(location)) throw new Error('Keep the private source file outside the repository checkout.');
  const text = readFileSync(sourcePath, 'utf8');
  const plan = prepareApprovedProducts(text);
  if (!apply) { console.log(JSON.stringify({ mode: 'dry-run', ...plan.summary }, null, 2)); return; }
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (!['127.0.0.1','localhost'].includes(url.hostname) || !url.pathname.endsWith('_dev')) throw new Error('Import is restricted to a local *_dev database.');
  const db = createDatabase();
  try { const result = await importApprovedProducts(db, text); console.log(JSON.stringify({ mode: result.applied ? 'applied' : 'already-applied', ...result.summary }, null, 2)); }
  finally { await db.$disconnect(); }
}
main().catch(() => { console.error('Product import did not complete. Check reviewed source, migration status and local database; no source data or credentials were logged.'); process.exitCode = 1; });
