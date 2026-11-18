import assert from 'node:assert/strict';
import test from 'node:test';
import { segmentKeyTarget, type SegmentOption } from '../src/ui/segmented.ts';

// G7: teclado del selector segmentado (DESIGN.md §8: todo se opera con teclado). Patrón de grupo de radios de WAI-ARIA.
const options: SegmentOption<'opening' | 'closing' | 'transfer'>[] = [
  { value: 'opening', label: 'Apertura' }, { value: 'closing', label: 'Cierre' }, { value: 'transfer', label: 'Traslado' },
];

test('flechas: siguiente y anterior, y vuelven al principio o al final', () => {
  assert.equal(segmentKeyTarget(options, 'opening', 'ArrowRight'), 'closing');
  assert.equal(segmentKeyTarget(options, 'opening', 'ArrowDown'), 'closing');
  assert.equal(segmentKeyTarget(options, 'transfer', 'ArrowRight'), 'opening');
  assert.equal(segmentKeyTarget(options, 'closing', 'ArrowLeft'), 'opening');
  assert.equal(segmentKeyTarget(options, 'opening', 'ArrowUp'), 'transfer');
});

test('Inicio y Fin van a la primera y a la última; si ya está ahí, no hay cambio', () => {
  assert.equal(segmentKeyTarget(options, 'closing', 'Home'), 'opening');
  assert.equal(segmentKeyTarget(options, 'closing', 'End'), 'transfer');
  assert.equal(segmentKeyTarget(options, 'opening', 'Home'), null);
});

test('saltea las opciones deshabilitadas', () => {
  const someDisabled = options.map(option => option.value === 'closing' ? { ...option, disabled: true } : option);
  assert.equal(segmentKeyTarget(someDisabled, 'opening', 'ArrowRight'), 'transfer');
  assert.equal(segmentKeyTarget(someDisabled, 'transfer', 'ArrowLeft'), 'opening');
  assert.equal(segmentKeyTarget(options.map(option => ({ ...option, disabled: true })), 'opening', 'ArrowRight'), null);
});

test('otras teclas no son del selector', () => {
  assert.equal(segmentKeyTarget(options, 'opening', 'Enter'), null);
  assert.equal(segmentKeyTarget(options, 'opening', 'a'), null);
});
