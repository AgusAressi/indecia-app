import { isIP } from 'node:net';
import { normalizeLogin, validPassword } from '../auth/policy.js';

// D-152 (`docs/entrega-2/plan.md`, paso 2): frenos del reinicio de la demo. Son funciones puras sobre el entorno, así se
// prueban sin base. Ningún mensaje incluye la URL, el host, el usuario, el nombre de la base ni contraseñas: solo qué
// control falló.

export type Env = Readonly<Record<string, string | undefined>>;

export type GuardCheck = 'DEMO_MODE' | 'DATABASE_URL' | 'DATABASE_NAME' | 'RAILWAY_PROJECT' | 'DATABASE_HOST' | 'DATABASE_NAME_PREFIX';
export interface GuardFailure { check: GuardCheck; message: string }
export type GuardResult = { ok: true; databaseUrl: string } | { ok: false; failures: GuardFailure[] };

/**
 * Lista blanca: el MySQL de la demo se alcanza solo por la red privada de Railway (`${{mysql.MYSQL_URL}}`). Es el mismo
 * patrón que `allowsPublicKeyRetrieval` de `database.ts`; se repite acá para que el freno no dependa de `DEMO_MODE`.
 */
export const RAILWAY_INTERNAL_HOST = /^[a-z0-9-]+\.railway\.internal$/;

/** Host local: `localhost` (y `*.localhost`), 127.0.0.0/8, `::1`, `0.0.0.0` y `::` (también IPv4 mapeada en IPv6). */
export function isLocalHost(hostname: string): boolean {
  const host = bare(hostname);
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '::1' || host === '::' || host === '0.0.0.0') return true;
  const v4 = ipv4Of(host);
  return v4 !== null && (v4[0] === 127 || v4.every(part => part === 0));
}

/** Host de Tailscale: `*.ts.net` (MagicDNS), IPv4 en 100.64.0.0/10 o IPv6 en fd7a:115c:a1e0::/48. */
export function isTailscaleHost(hostname: string): boolean {
  const host = bare(hostname);
  if (host === 'ts.net' || host.endsWith('.ts.net')) return true;
  const v4 = ipv4Of(host);
  if (v4 !== null) return v4[0] === 100 && v4[1]! >= 64 && v4[1]! <= 127;
  return isIP(host) === 6 && /^fd7a:115c:a1e0(:|$)/.test(host);
}

/**
 * Host canónico: sin corchetes de IPv6, en minúsculas y sin el punto final de un FQDN. Para un esquema no especial
 * (`mysql:`) el parser de URL deja el host tal cual, y el resolvedor del sistema igual entiende `2130706433` o `0x7f.1`
 * como 127.0.0.1: por eso se vuelve a parsear como `http:`, que sí normaliza esas formas de IPv4 (WHATWG).
 */
function bare(hostname: string): string {
  let host = hostname.trim().toLowerCase().replace(/^\[(.*)\]$/, '$1');
  try { host = new URL(`http://${host.includes(':') ? `[${host}]` : host}/`).hostname.replace(/^\[(.*)\]$/, '$1'); } catch { /* se evalúa como vino */ }
  return host.replace(/\.$/, '');
}

/** Los cuatro octetos de una IPv4, o null. También la IPv4 mapeada en IPv6 (`::ffff:127.0.0.1` o `::ffff:7f00:1`). */
function ipv4Of(host: string): number[] | null {
  if (isIP(host) === 4) return host.split('.').map(Number);
  if (isIP(host) !== 6) return null;
  const dotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(host);
  if (dotted && isIP(dotted[1]!) === 4) return dotted[1]!.split('.').map(Number);
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
  if (!hex) return null;
  const high = parseInt(hex[1]!, 16), low = parseInt(hex[2]!, 16);
  return [high >> 8, high & 255, low >> 8, low & 255];
}

/**
 * Todos los controles para borrar la base de la demo. Se evalúan todos (no corta en el primero) para que el mensaje
 * diga de una vez qué falta configurar. Si la URL no se puede leer, los controles que dependen de ella fallan también.
 */
export function checkDemoGuards(env: Env): GuardResult {
  const failures: GuardFailure[] = [];
  const fail = (check: GuardCheck, message: string) => failures.push({ check, message });

  if (env.DEMO_MODE !== 'true') fail('DEMO_MODE', 'DEMO_MODE no es "true".');

  let url: URL | null = null;
  const raw = env.DATABASE_URL;
  if (!raw) fail('DATABASE_URL', 'Falta DATABASE_URL.');
  else {
    try { url = new URL(raw); } catch { url = null; }
    if (!url) fail('DATABASE_URL', 'DATABASE_URL no es una URL válida.');
    else if (url.protocol !== 'mysql:') { fail('DATABASE_URL', 'DATABASE_URL no es de MySQL.'); url = null; }
  }

  let databaseName: string | null = null;
  if (url) {
    try { databaseName = decodeURIComponent(url.pathname.replace(/^\//, '')); } catch { databaseName = null; }
    if (!databaseName || databaseName.includes('/')) { fail('DATABASE_URL', 'DATABASE_URL no indica una base.'); databaseName = null; }
  }

  const expectedName = env.DEMO_DATABASE_NAME ?? '';
  if (!expectedName) fail('DATABASE_NAME', 'Falta DEMO_DATABASE_NAME.');
  else if (databaseName === null || databaseName !== expectedName) fail('DATABASE_NAME', 'La base de DATABASE_URL no es la de DEMO_DATABASE_NAME.');

  const project = env.RAILWAY_PROJECT_ID ?? '', expectedProject = env.DEMO_RAILWAY_PROJECT_ID ?? '';
  if (!project) fail('RAILWAY_PROJECT', 'Falta RAILWAY_PROJECT_ID (no corre en Railway).');
  else if (!expectedProject) fail('RAILWAY_PROJECT', 'Falta DEMO_RAILWAY_PROJECT_ID.');
  else if (project !== expectedProject) fail('RAILWAY_PROJECT', 'RAILWAY_PROJECT_ID no es el proyecto de la demo.');

  if (!url || !url.hostname) fail('DATABASE_HOST', 'No se pudo leer el host de la base.');
  else if (isLocalHost(url.hostname)) fail('DATABASE_HOST', 'El host de la base es local.');
  else if (isTailscaleHost(url.hostname)) fail('DATABASE_HOST', 'El host de la base es de Tailscale.');
  else if (!RAILWAY_INTERNAL_HOST.test(bare(url.hostname))) fail('DATABASE_HOST', 'El host de la base no es de la red privada de Railway (*.railway.internal).');

  if (databaseName === null) fail('DATABASE_NAME_PREFIX', 'No se pudo leer el nombre de la base.');
  else if (databaseName.toLowerCase().startsWith('indecia')) fail('DATABASE_NAME_PREFIX', 'El nombre de la base empieza con "indecia".');

  return failures.length ? { ok: false, failures } : { ok: true, databaseUrl: raw! };
}

// ── Usuarios de prueba ──

export type DemoRole = 'SUPERADMIN' | 'ADMIN' | 'SELLER';
export interface DemoUser { role: DemoRole; login: string; password: string }
export type UsersResult = { ok: true; users: DemoUser[] } | { ok: false; failures: string[] };

/** D-152: las contraseñas de los usuarios publicados son más largas que el mínimo de la app (12). */
export const DEMO_PASSWORD_MIN = 16;
/** El mismo patrón que `bootstrap.ts` para un login (después de `normalizeLogin`). */
export const LOGIN_PATTERN = /^[a-z0-9._@+-]{3,64}$/;
// Nombres de las variables (no valores). Las claves `loginVar`/`passwordVar` evitan que el control de publicación
// (`scripts/publicar/control.py`) las confunda con una contraseña escrita en el código.
const USER_VARIABLES: readonly { role: DemoRole; loginVar: string; passwordVar: string }[] = [
  { role: 'SUPERADMIN', loginVar: 'DEMO_LOGIN_SUPERADMIN', passwordVar: 'DEMO_PASSWORD_SUPERADMIN' },
  { role: 'ADMIN', loginVar: 'DEMO_LOGIN_ADMIN', passwordVar: 'DEMO_PASSWORD_ADMIN' },
  { role: 'SELLER', loginVar: 'DEMO_LOGIN_SELLER', passwordVar: 'DEMO_PASSWORD_SELLER' },
];

/**
 * Lee y valida los tres usuarios de prueba. Los mensajes nombran la variable, nunca su valor. El login se guarda
 * normalizado (como lo busca `/auth/login`); los tres tienen que ser distintos ya normalizados.
 */
export function readDemoUsers(env: Env): UsersResult {
  const failures: string[] = [], users: DemoUser[] = [];
  for (const names of USER_VARIABLES) {
    const login = normalizeLogin(env[names.loginVar] ?? ''), password = env[names.passwordVar] ?? '';
    if (!login) failures.push(`Falta ${names.loginVar}.`);
    else if (!LOGIN_PATTERN.test(login)) failures.push(`${names.loginVar} no es un usuario válido (3 a 64 letras, dígitos o ._@+-).`);
    if (!password) failures.push(`Falta ${names.passwordVar}.`);
    else if (!validPassword(password) || password.length < DEMO_PASSWORD_MIN) failures.push(`${names.passwordVar} tiene que tener entre ${DEMO_PASSWORD_MIN} y 128 caracteres.`);
    users.push({ role: names.role, login, password });
  }
  const logins = users.map(user => user.login).filter(Boolean);
  if (new Set(logins).size !== logins.length) failures.push('Los tres DEMO_LOGIN_* tienen que ser distintos.');
  return failures.length ? { ok: false, failures } : { ok: true, users };
}
