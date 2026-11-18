/** Opción del selector segmentado. */
export type SegmentOption<T extends string = string> = { value: T; label: string; disabled?: boolean };

/**
 * Teclado del selector segmentado (patrón de grupo de radios de WAI-ARIA): flechas para la opción siguiente o anterior
 * (vuelve al principio o al final), Inicio y Fin para la primera y la última. Saltea las deshabilitadas.
 * Devuelve el valor al que hay que moverse, o `null` si la tecla no es del selector o no hay adónde ir.
 */
export function segmentKeyTarget<T extends string>(options: readonly SegmentOption<T>[], current: T, key: string): T | null {
  const enabled = options.filter(option => !option.disabled);
  if (!enabled.length) return null;
  const index = enabled.findIndex(option => option.value === current);
  let next: number;
  if (key === 'ArrowRight' || key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % enabled.length;
  else if (key === 'ArrowLeft' || key === 'ArrowUp') next = index < 0 ? enabled.length - 1 : (index - 1 + enabled.length) % enabled.length;
  else if (key === 'Home') next = 0;
  else if (key === 'End') next = enabled.length - 1;
  else return null;
  const target = enabled[next]!.value;
  return target === current ? null : target;
}
