import { lstatSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { hashPassword, verifyPassword } from '../auth/routes.js';
import { applyOpening, assertOpeningDatabase, OpeningError, parseCutoff, previewOpening, realConfirmation, renderCountTemplate, sha256 } from './opening.js';

// F3.7 PR A · Lógica del CLI de la apertura, separada de `opening-cli.ts` para poder testearla sin terminal ni base
// (revisor, mejora 7). Los controles van en este orden y todos antes de abrir la base: argumentos → guard de base →
// archivos (fuera del repo) → acta → frase y contraseña (solo `apply --real`). Recién después se conecta.
//   template <salida.csv> [--real]
//   preview  --stock <conteo.csv> --customers <saldos.csv> --cutoff <AAAA-MM-DDTHH:MM> --actor <usuario> --acta <acta.md> [--real]
//   apply    (los mismos) --acta-sha <sha256> [--real]
// Nada de lo que se imprime lleva nombres, IDs de clientes, saldos individuales, contraseñas ni credenciales.

export interface OpeningCommandDeps {
  databaseUrl: string | undefined;
  /** Raíz del checkout: los archivos fuente, la plantilla y el acta tienen que quedar fuera. */
  checkout: string;
  stdinIsTTY: boolean;
  /** Pregunta por la terminal; con `hidden`, sin eco (contraseña). */
  ask: (question: string, options: { hidden: boolean }) => Promise<string>;
  openDatabase: () => PrismaClient;
  log: (text: string) => void;
  warn: (text: string) => void;
}

const MAX_BYTES = 5 * 1024 * 1024;
const FLAGS = new Set(['--stock', '--customers', '--cutoff', '--actor', '--acta', '--acta-sha']);

export function parseOpeningArgs(args: string[]) {
  const values = new Map<string, string>(), positional: string[] = [];
  let real = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--real') { if (real) throw new OpeningError('INVALID_ARGUMENTS'); real = true; continue; }
    if (FLAGS.has(arg)) {
      const value = args[++i];
      if (value === undefined || value.startsWith('--') || values.has(arg)) throw new OpeningError('INVALID_ARGUMENTS');
      values.set(arg, value); continue;
    }
    if (arg.startsWith('--')) throw new OpeningError('INVALID_ARGUMENTS');
    positional.push(arg);
  }
  return { values, positional, real };
}

/**
 * `seguridad` M1: la contraseña del `--actor`, con la misma verificación que el ingreso (argon2id, `verifyPassword`).
 * Sin usuario, compara igual contra un hash de relleno, para que tarde lo mismo. Nunca se imprime ni se guarda.
 */
let dummyHash: Promise<string> | undefined;
export async function verifyActorPassword(db: PrismaClient, login: string, password: string): Promise<boolean> {
  // Igual que el ingreso: sin usuario, contra el hash de un valor aleatorio descartado, calculado una sola vez y antes de
  // buscar al usuario, para que exista o no se haga una sola verificación argon2 (`seguridad`, segunda pasada).
  dummyHash ??= hashPassword(randomBytes(32).toString('hex'));
  const fallback = await dummyHash;
  const user = await db.user.findUnique({ where: { login }, select: { passwordHash: true, active: true, deletedAt: true, mustChangePassword: true } });
  const ok = await verifyPassword(user?.passwordHash ?? fallback, password);
  // Con la contraseña temporal no se aplica, como el ingreso no deja operar sin cambiarla (`revisor`, segunda pasada).
  return ok && !!user && user.active && !user.deletedAt && !user.mustChangePassword;
}

export async function runOpeningCommand(argv: string[], deps: OpeningCommandDeps): Promise<number> {
  const outside = (path: string) => { const location = relative(deps.checkout, path); return location === '..' || location.startsWith('..' + sep) || isAbsolute(location); };
  /** Archivo fuente existente, fuera del repo y de tamaño razonable. */
  const sourcePath = (path: string | undefined) => {
    if (!path) throw new OpeningError('INVALID_ARGUMENTS');
    let real: string;
    try { real = realpathSync(path); } catch { throw new OpeningError('SOURCE_NOT_FOUND'); }
    if (!outside(real)) throw new OpeningError('SOURCE_MUST_STAY_OUTSIDE_REPOSITORY');
    if (!statSync(real).isFile() || statSync(real).size > MAX_BYTES) throw new OpeningError('INVALID_SOURCE_FILE');
    return real;
  };
  /**
   * Archivo nuevo (plantilla o acta), fuera del repo, en una carpeta existente. Nunca pisa nada (`seguridad` B2): ni un
   * archivo existente (podría ser la planilla de la dueña o un acta ya firmada) ni un enlace simbólico.
   */
  const newOutputPath = (path: string | undefined, sources: string[] = []) => {
    if (!path) throw new OpeningError('INVALID_ARGUMENTS');
    let folder: string;
    try { folder = realpathSync(dirname(resolve(path))); } catch { throw new OpeningError('OUTPUT_FOLDER_NOT_FOUND'); }
    const target = join(folder, basename(path));
    if (!outside(target)) throw new OpeningError('OUTPUT_MUST_STAY_OUTSIDE_REPOSITORY');
    if (sources.some(source => source.toLowerCase() === target.toLowerCase())) throw new OpeningError('ACTA_PATH_IS_SOURCE');
    let existing: ReturnType<typeof lstatSync> | undefined;
    try { existing = lstatSync(target); } catch { existing = undefined; }
    if (existing?.isSymbolicLink()) throw new OpeningError('OUTPUT_IS_SYMLINK');
    if (existing) throw new OpeningError('OUTPUT_ALREADY_EXISTS');
    return target;
  };
  const write = (target: string, text: string) => {
    try { writeFileSync(target, text, { encoding: 'utf8', flag: 'wx', mode: 0o600 }); }
    catch (error) { throw new OpeningError((error as { code?: string }).code === 'EEXIST' ? 'OUTPUT_ALREADY_EXISTS' : 'OUTPUT_NOT_WRITTEN'); }
  };

  const [command, ...rest] = argv;
  const { values, positional, real } = parseOpeningArgs(rest);
  if (command === 'template') {
    if (positional.length !== 1 || values.size) throw new OpeningError('INVALID_ARGUMENTS');
    const database = assertOpeningDatabase(deps.databaseUrl, real);
    const target = newOutputPath(positional[0]);
    const db = deps.openDatabase();
    try {
      const csv = await db.$transaction(tx => renderCountTemplate(tx), { isolationLevel: 'RepeatableRead', timeout: 60000 });
      write(target, csv);
      deps.log(JSON.stringify({ mode: 'template', database, products: csv.trimEnd().split('\n').length - 1 }, null, 2));
    } finally { await db.$disconnect(); }
    return 0;
  }
  if (command !== 'preview' && command !== 'apply') throw new OpeningError('INVALID_ARGUMENTS');
  if (positional.length) throw new OpeningError('INVALID_ARGUMENTS');
  const required = ['--stock', '--customers', '--cutoff', '--actor', '--acta', ...(command === 'apply' ? ['--acta-sha'] : [])];
  if (required.some(flag => !values.has(flag)) || (command === 'preview' && values.has('--acta-sha'))) throw new OpeningError('INVALID_ARGUMENTS');
  const database = assertOpeningDatabase(deps.databaseUrl, real);
  parseCutoff(values.get('--cutoff')!);
  const stockPath = sourcePath(values.get('--stock')), customersPath = sourcePath(values.get('--customers'));
  const input = { stockCsv: readFileSync(stockPath), customersCsv: readFileSync(customersPath), cutoff: values.get('--cutoff')!, actorLogin: values.get('--actor')!, database };

  if (command === 'preview') {
    const acta = newOutputPath(values.get('--acta'), [stockPath, customersPath]);
    const db = deps.openDatabase();
    try {
      const result = await previewOpening(db, input);
      write(acta, result.acta);
      deps.log(JSON.stringify({ mode: 'preview', database, actaSha: result.actaSha, ...result.summary }, null, 2));
      if (result.summary.blocked) { deps.warn('La apertura tiene rechazos o saldos negativos: revisá el acta. No se puede aplicar así.'); return 1; }
    } finally { await db.$disconnect(); }
    return 0;
  }

  const actaSha = values.get('--acta-sha')!.toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(actaSha)) throw new OpeningError('ACTA_SHA_REQUIRED');
  const actaPath = sourcePath(values.get('--acta'));
  if ([stockPath, customersPath].includes(actaPath)) throw new OpeningError('ACTA_PATH_IS_SOURCE');
  // El acta firmada tiene que ser la que dice el SHA (que nadie la haya editado después de la vista previa).
  if (sha256(readFileSync(actaPath)) !== actaSha) throw new OpeningError('ACTA_FILE_MISMATCH');
  let password: string | null = null;
  if (real) {
    // Sin terminal (CI, tubería, un agente) no hay quien escriba la frase ni la contraseña: se rechaza.
    if (!deps.stdinIsTTY) throw new OpeningError('REAL_CONFIRMATION_REQUIRES_TTY');
    const phrase = realConfirmation(actaSha);
    const answer = await deps.ask(`Esto escribe en la base real. Para seguir, escribí exactamente: ${phrase}\n> `, { hidden: false });
    if (answer.trim() !== phrase) throw new OpeningError('REAL_CONFIRMATION_MISMATCH');
    password = await deps.ask(`Contraseña de ${input.actorLogin}: `, { hidden: true });
  }
  const db = deps.openDatabase();
  try {
    if (password !== null) {
      const ok = await verifyActorPassword(db, input.actorLogin, password);
      password = null;
      if (!ok) throw new OpeningError('ACTOR_AUTH_FAILED');
    }
    const result = await applyOpening(db, input, actaSha);
    deps.log(JSON.stringify({ mode: result.status, database, ...result }, null, 2));
  } finally { await db.$disconnect(); }
  return 0;
}
