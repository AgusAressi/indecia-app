/**
 * Entrega 2 (D-152): la demo pública se compila con `VITE_DEMO_MODE=true` y la portada avisa que los datos son
 * ficticios y se borran cada noche. Sin la variable (o con otro valor), no hay aviso: el local no cambia.
 */
export const DEMO_NOTICE = 'Esta es una demo con datos ficticios. Se reinicia todas las noches a las 3 (hora de Argentina): lo que cargues se borra.';

export function demoNotice(env: { VITE_DEMO_MODE?: string }): string | null {
  return env.VITE_DEMO_MODE === 'true' ? DEMO_NOTICE : null;
}
