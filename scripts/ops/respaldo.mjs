// Respaldo cifrado nocturno de Indecia (D-146). Lo corre la tarea de Windows "Indecia respaldo"
// (`instalar-respaldo.ps1`) con el usuario `indecia-respaldo`. Guía: docs/operacion/respaldo.md.
// La tarea corre la copia que `instalar-respaldo.ps1` deja en C:\Indecia-respaldo\bin (junto con respaldo-lib.mjs),
// porque C:\Indecia es solo para Administradores y SYSTEM. Sin dependencias: solo módulos `node:`.
//
// Uso:
//   node C:\Indecia-respaldo\bin\respaldo.mjs [--config C:\Indecia-respaldo\config\respaldo.json]
//
// Código de salida: 0 si el respaldo quedó OK (también si no subió a Drive pero sí quedó la copia local), 1 si falló.
// El detalle queda en el log del día (`logDir`) y en ScheduledRun (job BACKUP), que es lo que mira la app.
import { DEFAULT_CONFIG_PATH, DEFAULT_INSTALL_LOCK, runBackup } from './respaldo-lib.mjs';

const args = process.argv.slice(2);
let configPath = DEFAULT_CONFIG_PATH;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--config' && args[i + 1]) configPath = args[++i];
  else {
    console.error('Uso: node respaldo.mjs [--config <ruta de respaldo.json>]');
    process.exit(1);
  }
}

// El bloqueo de instalación lo deja instalar.ps1 en C:\Indecia-respaldo (C:\Indecia es solo para Administradores y SYSTEM).
try {
  const { exitCode } = await runBackup({ configPath, installLockFile: DEFAULT_INSTALL_LOCK });
  process.exitCode = exitCode;
} catch (error) {
  // No debería pasar (runBackup no lanza); sin el mensaje, que podría traer una ruta.
  console.error(`Error inesperado del respaldo (${error?.name ?? 'error'}).`);
  process.exitCode = 1;
}
