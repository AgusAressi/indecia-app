import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePersonBlocks, prepareApprovedPersons, selectApprovedPersonRows } from '../src/imports/personas.js';
const person = (id: number, name = 'Synthetic person') => ({ PersonaID: id, NombreCompleto: name, TipoPersonaID: 2 });

test('decodes adjacent arrays while respecting escaped strings and nested JSON', () => {
  const text = JSON.stringify([{ ...person(1), Observacion: 'brackets ][ and quote "', nested: [{ a: true }] }]) + '\n' + JSON.stringify([person(2)]) + '\n' + JSON.stringify([person(3)]);
  const rows = parsePersonBlocks(text);
  assert.equal(rows.length, 3); assert.deepEqual(rows.map(r => r.blockNumber), [1,2,3]); assert.deepEqual(rows.map(r => r.rowNumber), [1,2,3]);
  assert.equal(rows[0]!.source.Observacion, 'brackets ][ and quote "');
});
test('rejects trailing text, malformed arrays, scalar rows, duplicate IDs and unsafe IDs', () => {
  for (const text of ['[] false', '[', '[{}]', '[1]', JSON.stringify([person(1),person(1)]), JSON.stringify([person(0)]), JSON.stringify([person(Number.MAX_SAFE_INTEGER+1)])]) assert.throws(() => parsePersonBlocks(text));
  assert.throws(() => parsePersonBlocks('x'.repeat(10*1024*1024+1)), /10 MiB/);
  assert.throws(() => prepareApprovedPersons(JSON.stringify([person(1)])), /reviewed and approved/);
});
test('explicit survivor wins even when it appears before the excluded duplicate', () => {
  const keep = [180976,191224,187400,174244,171187];
  const rows = keep.flatMap((id,index) => index === 4 ? [person(id,`Group ${index}`),person(index+1,`Group ${index}`)] : [person(index+1,`Group ${index}`),person(id,`Group ${index}`)]);
  const parsed = parsePersonBlocks(JSON.stringify(rows));
  const selected = selectApprovedPersonRows(parsed);
  assert.equal(selected.filter(r => !r.excluded).length,5);
  assert.equal(selected[8]!.excluded,false); assert.equal(selected[9]!.selectedSourceId,171187); assert.equal(selected[9]!.excluded,true);
  assert.throws(() => selectApprovedPersonRows(parsed.slice(1)), /Duplicate selection|survivors/);
});

test('F3.1 (M2): repeatedDocumentGroups cuenta los grupos repetidos después de normalizar, sin el "0" ni los vacíos', async () => {
  const { repeatedDocumentGroups } = await import('../src/imports/personas.ts');
  assert.equal(repeatedDocumentGroups(['20.123.456', '20123456', ' 20-123-456 ', '0', '0', '', '-', null, '30-11111111-2', '30111111112', '27999888']), 2);
  assert.equal(repeatedDocumentGroups(['1', '2', '0', '0']), 0);
});
