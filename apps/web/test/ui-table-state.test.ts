import assert from 'node:assert/strict';
import test from 'node:test';
import { filterRows, nextSort, sortRows, type SortColumn } from '../src/ui/tableState.ts';

type Row = { id: number; name: string | null; amount: number | null };
const columns: SortColumn<Row, 'name' | 'amount'>[] = [
  { key: 'name', sortable: true, sortValue: row => row.name },
  { key: 'amount', sortable: true, sortValue: row => row.amount },
];

test('nextSort recorre asc, desc y null y reinicia al cambiar de columna', () => {
  const asc = nextSort<'name' | 'amount'>(null, 'name');
  assert.deepEqual(asc, { key: 'name', direction: 'asc' });
  const desc = nextSort(asc, 'name');
  assert.deepEqual(desc, { key: 'name', direction: 'desc' });
  assert.equal(nextSort(desc, 'name'), null);
  assert.deepEqual(nextSort(desc, 'amount'), { key: 'amount', direction: 'asc' });
});

test('sortRows ordena strings con acentos según es-AR sin mutar la entrada', () => {
  const names = ['Ñandú', 'Ágata', 'Zoe', 'Nora', 'Érica', 'Álvaro'];
  const input: Row[] = names.map((name, id) => ({ id, name, amount: id }));
  const before = structuredClone(input);
  const asc = sortRows(input, columns, { key: 'name', direction: 'asc' });
  assert.deepEqual(asc.map(row => row.name), [...names].sort((a, b) => a.localeCompare(b, 'es-AR')));
  assert.deepEqual(sortRows(input, columns, { key: 'name', direction: 'desc' }).map(row => row.name), [...names].sort((a, b) => b.localeCompare(a, 'es-AR')));
  assert.deepEqual(input, before);
  assert.notEqual(asc, input);
});

test('sortRows deja null al final en ambas direcciones y mantiene igualdad estable', () => {
  const input: Row[] = [
    { id: 1, name: null, amount: null }, { id: 2, name: 'Ana', amount: 0 },
    { id: 3, name: 'Ana', amount: 0 }, { id: 4, name: null, amount: null },
    { id: 5, name: 'Zoe', amount: -2 }, { id: 6, name: '', amount: 10 },
  ];
  assert.deepEqual(sortRows(input, columns, { key: 'name', direction: 'asc' }).map(row => row.id), [6, 2, 3, 5, 1, 4]);
  assert.deepEqual(sortRows(input, columns, { key: 'name', direction: 'desc' }).map(row => row.id), [5, 2, 3, 6, 1, 4]);
  assert.deepEqual(sortRows(input, columns, { key: 'amount', direction: 'asc' }).map(row => row.id), [5, 2, 3, 6, 1, 4]);
  assert.deepEqual(sortRows(input, columns, { key: 'amount', direction: 'desc' }).map(row => row.id), [6, 2, 3, 5, 1, 4]);
});

test('sortRows sin sort o con columna no ordenable devuelve una copia en orden original', () => {
  const input: Row[] = [{ id: 1, name: 'Zoe', amount: 1 }, { id: 2, name: 'Ana', amount: 2 }];
  const output = sortRows(input, columns, null);
  assert.deepEqual(output, input);
  assert.notEqual(output, input);
  assert.deepEqual(sortRows(input, [{ key: 'name', sortable: false }], { key: 'name', direction: 'asc' }), input);
  assert.deepEqual(sortRows(input, [], { key: 'missing', direction: 'asc' }), input);
  assert.throws(() => sortRows(input, [{ key: 'name', sortable: true }], { key: 'name', direction: 'asc' }), /sortValue/);
  assert.deepEqual(sortRows([], columns, { key: 'name', direction: 'asc' }), []);
});

test('filterRows conserva orden y referencias, contempla null y no muta las filas', () => {
  const input: Row[] = [{ id: 1, name: null, amount: 0 }, { id: 2, name: 'Ana', amount: 1 }, { id: 3, name: 'Ágata', amount: 0 }];
  const output = filterRows(input, row => row.amount === 0);
  assert.deepEqual(output.map(row => row.id), [1, 3]);
  assert.equal(output[0], input[0]);
  assert.equal(input.length, 3);
  assert.deepEqual(filterRows(input, row => row.name === null), [input[0]]);
  assert.deepEqual(filterRows(input, () => false), []);
  assert.deepEqual(filterRows([], () => true), []);
});
