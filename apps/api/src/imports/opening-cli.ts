import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { createDatabase } from '../database.js';
import { OpeningError } from './opening.js';
import { runOpeningCommand } from './opening-command.js';

// F3.7 PR A · CLI de la apertura de la convivencia (reemplaza a `POST /migraciones/*` de `06` §4.2, decisión 1). La
// lógica y sus controles están en `opening-command.ts`; acá solo la terminal. La corrida real (`--real`) la hace Agus,
// nunca un agente (decisión 2).

/** Lee una línea de la terminal. Con `hidden`, sin eco: la contraseña no queda en pantalla ni en el historial. */
async function ask(question: string, { hidden }: { hidden: boolean }): Promise<string> {
  if (!hidden) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    // Ctrl+C en la frase: sin esto, `question` no se resuelve nunca y el proceso podría salir con código 0 (`seguridad`).
    const cancelled = new Promise<never>((_, rejectPromise) => { rl.once('SIGINT', () => rejectPromise(new OpeningError('CANCELLED'))); rl.once('close', () => rejectPromise(new OpeningError('CANCELLED'))); });
    try { return await Promise.race([rl.question(question), cancelled]); } finally { rl.close(); }
  }
  process.stdout.write(question);
  const stdin = process.stdin;
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  return new Promise<string>((resolvePromise, rejectPromise) => {
    let value = '';
    const done = (error?: OpeningError) => {
      stdin.setRawMode(false); stdin.pause(); stdin.removeListener('data', onData); process.stdout.write('\n');
      if (error) rejectPromise(error); else resolvePromise(value);
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done();
        if (ch === '\u0003' || ch === '\u0004') return done(new OpeningError('CANCELLED'));
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else if (ch >= ' ') value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

runOpeningCommand(process.argv.slice(2), {
  databaseUrl: process.env.DATABASE_URL,
  checkout: realpathSync(fileURLToPath(new URL('../../../../', import.meta.url))),
  stdinIsTTY: !!process.stdin.isTTY,
  ask,
  openDatabase: createDatabase,
  log: text => console.log(text),
  warn: text => console.error(text),
}).then(code => { process.exitCode = code; }).catch((error: unknown) => {
  const code = error instanceof OpeningError ? error.code : 'OPENING_FAILED';
  console.error(`La apertura no se completó (${code}). No se registraron nombres, saldos, contraseñas ni credenciales.`);
  process.exitCode = 1;
});
