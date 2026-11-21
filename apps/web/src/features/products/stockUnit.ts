/** Unidad del stock de un producto, en singular si la cantidad es 1 o -1 ("1 unidad", "-1 unidad", "10 unidades").
 * Trabaja sobre el texto decimal de la API, sin pasar por números de punto flotante. Granel siempre dice "kg". */
export function stockUnit(unit: 'PENDING' | 'UNIT' | 'KG', value: string | null | undefined): string {
  if (unit === 'KG') return 'kg';
  if (unit !== 'UNIT') return '';
  return value != null && /^-?0*1(?:\.0*)?$/.test(value) ? 'unidad' : 'unidades';
}
