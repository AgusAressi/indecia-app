import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { createDatabase } from './database.js';
import { hashPassword } from './auth/routes.js';
import { normalizeLogin, validPassword } from './auth/policy.js';

async function secret(prompt: string): Promise<string> {
  stdout.write(prompt); emitKeypressEvents(stdin); stdin.setRawMode(true); stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = () => { stdin.setRawMode(false); stdin.removeListener('keypress', handler); stdin.pause(); stdout.write('\n'); };
    const handler = (text: string | undefined, key: { name?: string; ctrl?: boolean }) => {
      if (key.ctrl && key.name === 'c') { finish(); reject(new Error('Cancelled')); }
      else if (key.name === 'return' || key.name === 'enter') { finish(); resolve(value); }
      else if (key.name === 'backspace') value = value.slice(0, -1);
      else if (text && !key.ctrl && value.length < 129) value += text;
    };
    stdin.on('keypress', handler);
  });
}
if (!stdin.isTTY || !stdout.isTTY) throw new Error('Bootstrap requires an interactive terminal; never pass passwords in arguments or environment.');
const rl = createInterface({ input: stdin, output: stdout });
const login = normalizeLogin(await rl.question('Usuario del primer superadmin: ')); rl.close();
if (!/^[a-z0-9._@+-]{3,64}$/.test(login)) throw new Error('Login must contain 3–64 letters, digits or ._@+-');
const password = await secret('Contraseña (12–128 caracteres, no se muestra): ');
const confirm = await secret('Repetir contraseña: ');
if (password !== confirm || !validPassword(password)) throw new Error('Passwords must match and contain 12–128 characters.');
const passwordHash = await hashPassword(password);
const db = createDatabase();
try {
  await db.$transaction(async tx => {
    const role = await tx.role.upsert({ where: { code: 'SUPERADMIN' }, create: { code: 'SUPERADMIN' }, update: {} });
    await tx.$queryRaw`SELECT id FROM Role WHERE code = 'SUPERADMIN' FOR UPDATE`;
    if (await tx.user.count()) throw new Error('Bootstrap only works before any user exists. Use authenticated user management.');
    const user = await tx.user.create({ data: { login, passwordHash, roleId: role.id, mustChangePassword: true } });
    await tx.auditEvent.create({ data: { actorId: user.id, action: 'auth.bootstrap', entity: 'User', entityId: String(user.id) } });
  });
  console.log('Superadmin creado. Cambiá la contraseña en el primer inicio de sesión.');
} finally { await db.$disconnect(); }
