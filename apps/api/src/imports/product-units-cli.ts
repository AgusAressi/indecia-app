import { readFileSync, realpathSync, statSync } from 'node:fs';
import { relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from '../database.js';
import { applyUnitClassification, previewUnitClassification, UnitClassificationError } from './product-units.js';

async function main() {
  const args = process.argv.slice(2);
  const modes = args.filter(arg => arg === '--apply' || arg === '--dry-run');
  const files = args.filter(arg => arg !== '--apply' && arg !== '--dry-run');
  if (files.length !== 1 || files[0]!.startsWith('--') || modes.length > 1) throw new UnitClassificationError('INVALID_ARGUMENTS');
  const source = realpathSync(files[0]!);
  const checkout = realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)));
  const location = relative(checkout, source);
  if (location !== '..' && !location.startsWith('..' + sep) && !isAbsolute(location)) throw new UnitClassificationError('SOURCE_MUST_STAY_OUTSIDE_REPOSITORY');
  if (!statSync(source).isFile() || statSync(source).size > 2 * 1024 * 1024) throw new UnitClassificationError('INVALID_SOURCE_FILE');
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !url.pathname.endsWith('_dev')) throw new UnitClassificationError('LOCAL_DEVELOPMENT_DATABASE_REQUIRED');
  const text = readFileSync(source, 'utf8');
  const db = createDatabase();
  try {
    if (modes[0] === '--apply') {
      const result = await applyUnitClassification(db, text);
      console.log(JSON.stringify({ mode: result.applied ? 'applied' : 'already-applied', ...result.summary }, null, 2));
    } else {
      const result = await previewUnitClassification(db, text);
      console.log(JSON.stringify({ mode: 'dry-run', alreadyApplied: result.alreadyApplied, ...result.summary }, null, 2));
    }
  } finally { await db.$disconnect(); }
}
main().catch((error: unknown) => {
  const code = error instanceof UnitClassificationError ? error.code : 'CLASSIFICATION_FAILED';
  console.error(`Product classification did not complete (${code}). No prices, quantities or barcode data were logged.`);
  process.exitCode = 1;
});
