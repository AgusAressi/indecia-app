import { readFileSync } from 'node:fs';

// OPS-04b: el script de instalación deja `apps/api/version.json` con la versión aprobada que instaló. Si no está (en
// desarrollo) o está mal, no se informa versión: nunca impide arrancar.
export function readInstalledVersion(path = new URL('../version.json', import.meta.url)): { commit: string; ref: string; installedAt: string } | undefined {
  try {
    const value = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    const commit = typeof value.commit === 'string' && /^[0-9a-f]{40}$/.test(value.commit) ? value.commit : null;
    const ref = typeof value.ref === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_./-]{0,99}$/.test(value.ref) ? value.ref : null;
    const installedAt = typeof value.installedAt === 'string' && !Number.isNaN(Date.parse(value.installedAt)) ? value.installedAt : null;
    return commit && ref && installedAt ? { commit, ref, installedAt } : undefined;
  } catch { return undefined; }
}
