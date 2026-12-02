// age falso. Cifra con XOR (nunca deja pasar el texto ni el gzip tal cual) y descifra con un archivo de identidad.
import fs from 'node:fs';
import { FAKE_AGE_HEADER, readStdin, record, scenario, sleep, write, xor } from './common.mjs';

const args = process.argv.slice(2);
if (args[0] === '-d') {
  const identityFile = args[args.indexOf('-i') + 1];
  const identity = fs.readFileSync(identityFile, 'utf8').trim();
  record({ tool: 'age-decrypt', args, identityFile, identityOk: identity === scenario.identity });
  if (identity !== scenario.identity) { process.stderr.write('age: error: no identity matched any of the recipients\n'); process.exit(1); }
  const content = fs.readFileSync(args[args.length - 1]);
  if (!content.subarray(0, FAKE_AGE_HEADER.length).equals(Buffer.from(FAKE_AGE_HEADER))) { process.stderr.write('age: error: invalid header\n'); process.exit(1); }
  // Un primer trozo, una pausa y recién ahí el resto: restaurar.mjs tiene que borrar la identidad apenas llega el primero.
  const plain = xor(content.subarray(FAKE_AGE_HEADER.length));
  await write(plain.subarray(0, 16));
  await sleep(300);
  record({ tool: 'age-identity-after-first-chunk', exists: fs.existsSync(identityFile) });
  await write(plain.subarray(16));
} else {
  const recipients = args.filter((_, i) => args[i - 1] === '-r');
  record({ tool: 'age-encrypt', args, recipients });
  if (scenario.age === 'fail') {
    process.stderr.write('age: error: malformed recipient "AGE-SECRET-KEY-1QQQQ" token=abc\n');
    process.exit(1);
  }
  const input = await readStdin();
  await write(Buffer.from(FAKE_AGE_HEADER));
  await write(xor(input));
}
