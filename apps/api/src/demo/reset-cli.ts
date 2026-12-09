import { checkDemoGuards, readDemoUsers } from './guards.js';
import { resetDemoDatabase } from './reset.js';

// D-152: `demo:reset`. Lo corre el cron de Railway (servicio `reinicio`, todas las noches) y una vez a mano en el primer
// despliegue. Primero TODOS los frenos y la validación de los usuarios; si algo falla, sale sin tocar la base.
// Códigos de salida: 2 si falla un freno o un usuario de prueba (no se tocó la base); 1 si falla el reinicio.
// Nunca imprime la URL, el host, usuarios ni contraseñas: solo qué control falló, los pasos y los conteos.

const guards = checkDemoGuards(process.env);
const users = readDemoUsers(process.env);
if (!guards.ok || !users.ok) {
  console.error('demo:reset no corre. Controles que fallaron:');
  if (!guards.ok) for (const failure of guards.failures) console.error(`- [${failure.check}] ${failure.message}`);
  if (!users.ok) for (const failure of users.failures) console.error(`- [USUARIOS] ${failure}`);
  process.exit(2);
}

try {
  await resetDemoDatabase({ databaseUrl: guards.databaseUrl, users: users.users });
} catch (error) {
  // Solo el nombre, el código y el mensaje propio (los de `reset.ts` y `seed.ts` no llevan datos). Un error de la base
  // o de Prisma puede traer el host o el usuario en el mensaje: de esos se imprime solo el código.
  const failure = error as { name?: string; code?: unknown; message?: string };
  const own = typeof failure.message === 'string' && /^(Semilla|prisma migrate deploy|DATABASE_URL del proceso|Faltan los tres|Quedaron tablas)/.test(failure.message);
  console.error(`demo:reset falló: ${own ? failure.message : `${failure.name ?? 'Error'}${failure.code !== undefined ? ` (${String(failure.code)})` : ''}`}`);
  process.exitCode = 1;
}
