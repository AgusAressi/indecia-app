/** Sentido del ordenamiento controlado. */
export type SortDirection = 'asc' | 'desc';
/** Columna y dirección activas, o null para conservar el orden original. */
export type SortState<K extends string> = { key: K; direction: SortDirection } | null;

/** Parte de la definición de columna que necesita el ordenamiento puro. */
export type SortColumn<Row, K extends string> = {
  /** Clave estable de la columna. */
  key: K;
  /** Habilita el ordenamiento de la columna. */
  sortable?: boolean;
  /** Extrae el valor comparable; null siempre queda al final. */
  sortValue?: (row: Row) => string | number | null;
};

/** Ciclo de una columna: ascendente, descendente, sin orden. */
export function nextSort<K extends string>(current: SortState<K>, key: K): SortState<K> {
  if (current?.key !== key) return { key, direction: 'asc' };
  return current.direction === 'asc' ? { key, direction: 'desc' } : null;
}

/** Ordena una copia estable de datos completos; nunca muta las filas recibidas. */
export function sortRows<Row, K extends string>(rows: readonly Row[], columns: readonly SortColumn<Row, K>[], sort: SortState<K>): Row[] {
  if (sort === null) return [...rows];
  const column = columns.find(candidate => candidate.key === sort.key);
  if (!column?.sortable) return [...rows];
  const value = column.sortValue;
  if (!value) throw new Error('La columna ordenable necesita sortValue para ordenar en cliente.');
  const direction = sort.direction === 'asc' ? 1 : -1;
  return rows.map((row, index) => ({ row, index, value: value(row) })).sort((a, b) => {
    if (a.value === null && b.value === null) return a.index - b.index;
    if (a.value === null) return 1;
    if (b.value === null) return -1;
    const comparison = typeof a.value === 'number' && typeof b.value === 'number'
      ? a.value - b.value : String(a.value).localeCompare(String(b.value), 'es-AR');
    return comparison * direction || a.index - b.index;
  }).map(entry => entry.row);
}

/** Filtra una copia sin modificar el conjunto original. */
export function filterRows<Row>(rows: readonly Row[], predicate: (row: Row) => boolean): Row[] {
  return rows.filter(predicate);
}
