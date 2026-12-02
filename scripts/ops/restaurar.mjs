// Restauración de prueba del respaldo cifrado (D-146, CP-SEG-21). Se corre en la segunda PC (la del mostrador), con un
// MySQL de prueba. Nunca en la PC servidor ni sobre `indecia` o `indecia_dev`. Guía: docs/operacion/respaldo.md, paso 9.
//
// Uso:
//   node scripts\ops\restaurar.mjs --archivo <respaldo.sql.gz.age> --mysql-opciones <archivo [client]>
//        --age <ruta completa de age.exe> [--mysql <ruta completa de mysql.exe>]
//        [--base indecia_restore_prueba] [--sha256-prefijo <16 hex del log del respaldo>]
//
// Pide la clave privada (AGE-SECRET-KEY-1…) por la terminal, sin mostrarla. Queda unos segundos en un archivo temporal
// para age y se borra apenas age la lee (y siempre al terminar o con Ctrl+C). Código de salida 0 si todos los controles
// dan bien.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRestoreArgs, promptHidden, runRestore } from './restaurar-lib.mjs';

const { options, problems } = parseRestoreArgs(process.argv.slice(2));
if (problems.length) {
  for (const problem of problems) console.error(`- ${problem}`);
  console.error('\nUso: node restaurar.mjs --archivo <.sql.gz.age> --mysql-opciones <archivo> --age <ruta de age.exe> [--mysql <ruta de mysql.exe>] [--base indecia_restore_prueba] [--sha256-prefijo <16 hex>]');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
try {
  const { ok } = await runRestore({
    options,
    readSecret: () => promptHidden('Clave privada de age (AGE-SECRET-KEY-1…; no se ve al escribir y no se guarda): '),
    migrationsDir: path.join(root, 'apps', 'api', 'prisma', 'migrations'),
  });
  process.exitCode = ok ? 0 : 1;
} catch (error) {
  console.error(`\nNO SE RESTAURÓ: ${error?.message === 'cancelado' ? 'cancelado' : `error inesperado (${error?.name ?? 'error'})`}.`);
  if (error?.restoreDatabase) console.error(`La base de prueba ya se había creado: borrala a mano con DROP DATABASE \`${error.restoreDatabase}\`;`);
  process.exitCode = 1;
}
