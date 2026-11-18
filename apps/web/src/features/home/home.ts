/** P1 · Inicio: fecha comercial en la zona horaria del local (CLAUDE.md, regla 8), por ejemplo "Miércoles 18 de noviembre". */
export function homeDateText(now: Date): string {
  const text = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Cordoba', weekday: 'long', day: 'numeric', month: 'long' }).format(now).replace(',', '');
  return text.charAt(0).toLocaleUpperCase('es-AR') + text.slice(1);
}

/** Píldora de "Qué pide atención" en Inicio: cuenta tareas, no renglones. */
export function homePendingLabel(pending: number | null): string | undefined {
  if (pending === null) return undefined;
  if (pending === 0) return 'todo al día';
  return pending === 1 ? '1 pendiente' : `${pending} pendientes`;
}
