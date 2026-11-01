import { spawn } from 'node:child_process';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const children = ['@indecia/api', '@indecia/web'].map(workspace =>
  spawn(npm, ['run', 'dev', '-w', workspace], { stdio: 'inherit', detached: process.platform !== 'win32', shell: process.platform === 'win32' }));
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (!child.pid) continue;
    try {
      if (process.platform === 'win32') child.kill('SIGTERM');
      else process.kill(-child.pid, 'SIGTERM');
    } catch (error) { if (error.code !== 'ESRCH') throw error; }
  }
}
for (const child of children) {
  child.on('error', () => stop(1));
  child.on('exit', (code, signal) => stop(signal ? 0 : (code ?? 1)));
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
