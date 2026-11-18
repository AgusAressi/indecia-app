import assert from 'node:assert/strict';
import test from 'node:test';
import { homeDateText, homePendingLabel } from '../src/features/home/home.ts';

// P1 · Inicio: la fecha es la del local (America/Argentina/Cordoba, UTC−3), no la del navegador ni la UTC.
test('fecha del local en el encabezado de Inicio', () => {
  assert.equal(homeDateText(new Date('2026-11-18T15:00:00Z')), 'Miércoles 18 de noviembre');
  // 01:30 UTC del jueves 19 todavía es miércoles 18 en el local (22:30).
  assert.equal(homeDateText(new Date('2026-11-19T01:30:00Z')), 'Miércoles 18 de noviembre');
  assert.equal(homeDateText(new Date('2026-11-19T03:00:00Z')), 'Jueves 19 de noviembre');
});

test('píldora de pendientes: cuenta tareas y no inventa un número mientras carga', () => {
  assert.equal(homePendingLabel(null), undefined);
  assert.equal(homePendingLabel(0), 'todo al día');
  assert.equal(homePendingLabel(1), '1 pendiente');
  assert.equal(homePendingLabel(3), '3 pendientes');
});
