import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const rootEnv = resolve(root, '.env');
if (!existsSync(rootEnv)) {
  writeFileSync(rootEnv, `MYSQL_PASSWORD=${randomBytes(24).toString('hex')}\nMYSQL_ROOT_PASSWORD=${randomBytes(24).toString('hex')}\n`, { flag: 'wx', mode: 0o600 });
}
const values = Object.fromEntries(readFileSync(rootEnv, 'utf8').split(/\r?\n/).filter(line => /^[A-Z_]+=/.test(line)).map(line => {
  const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1)];
}));
if (!values.MYSQL_PASSWORD || !values.MYSQL_ROOT_PASSWORD) throw new Error('Configure MYSQL_PASSWORD and MYSQL_ROOT_PASSWORD in root .env; existing file was preserved.');
const apiEnv = resolve(root, 'apps/api/.env');
if (!existsSync(apiEnv)) {
  writeFileSync(apiEnv, `DATABASE_URL=mysql://indecia:${encodeURIComponent(values.MYSQL_PASSWORD)}@127.0.0.1:3306/indecia_dev\nHOST=127.0.0.1\nPORT=3001\nPUBLIC_ORIGIN=http://127.0.0.1:5173\n`, { flag: 'wx', mode: 0o600 });
}
console.log('Local configuration present. Existing files preserved; credentials not displayed.');
