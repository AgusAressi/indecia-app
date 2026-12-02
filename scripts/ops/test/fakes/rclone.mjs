// rclone falso: "Drive" es una carpeta local (`driveDir`). Si falla, su stderr trae el token y la ruta del rclone.conf,
// para comprobar que el log no los copia.
import fs from 'node:fs';
import path from 'node:path';
import { record, scenario } from './common.mjs';

const args = process.argv.slice(2);
const command = args[0];
const toLocal = remote => path.join(scenario.driveDir, remote.slice(remote.indexOf(':') + 1));
const leak = () => process.stderr.write(`ERROR : Failed to copy: couldn't refresh token {"access_token":"${scenario.token}"} config C:\\Users\\agus\\secreto\\rclone.conf\n`);
record({ tool: 'rclone', command, args });
if (command === 'copyto') {
  const [source, target] = args.slice(-2);
  const folder = target.split('/').slice(-2)[0];
  if (scenario.rcloneOffline || (scenario.rcloneFailFolders ?? []).includes(folder)) { leak(); process.exit(1); }
  const destination = toLocal(target);
  if (args.includes('--immutable') && fs.existsSync(destination)) { process.stderr.write('ERROR : immutable file modified\n'); process.exit(1); }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
} else if (command === 'delete') {
  if (scenario.retentionFails) { leak(); process.exit(1); }
} else {
  process.exit(2);
}
