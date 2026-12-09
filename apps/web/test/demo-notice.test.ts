import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_NOTICE, demoNotice } from '../src/features/session/demo.ts';

// D-152: el aviso de la portada aparece solo en la compilación de la demo (VITE_DEMO_MODE=true).
test('El aviso de la demo aparece solo con VITE_DEMO_MODE=true', () => {
  assert.equal(DEMO_NOTICE, 'Esta es una demo con datos ficticios. Se reinicia todas las noches a las 3 (hora de Argentina): lo que cargues se borra.');
  assert.equal(demoNotice({ VITE_DEMO_MODE: 'true' }), DEMO_NOTICE);
  assert.equal(demoNotice({}), null);
  assert.equal(demoNotice({ VITE_DEMO_MODE: 'false' }), null);
  assert.equal(demoNotice({ VITE_DEMO_MODE: 'TRUE' }), null);
  assert.equal(demoNotice({ VITE_DEMO_MODE: '' }), null);
});
