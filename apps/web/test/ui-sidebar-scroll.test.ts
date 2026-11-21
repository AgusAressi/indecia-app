import assert from 'node:assert/strict';
import test from 'node:test';
import { revealScrollTop } from '../src/ui/sidebarScroll.ts';

// C1 (Agus, 21/11/2026): la barra se desplaza sola hasta el ítem activo cuando el menú no entra en la pantalla.
const view = { viewTop: 100, viewHeight: 600 };

test('Si el ítem activo ya se ve entero, la barra no se mueve', () => {
  assert.equal(revealScrollTop({ ...view, scrollTop: 0, itemTop: 300, itemHeight: 40 }), 0);
  assert.equal(revealScrollTop({ ...view, scrollTop: 120, itemTop: 108, itemHeight: 40 }), 120);
});

test('Un ítem debajo del borde inferior sube hasta quedar visible, con el margen', () => {
  // Pérdida por mermas con la dueña en 860 px: el ítem queda por debajo de lo visible.
  assert.equal(revealScrollTop({ ...view, scrollTop: 0, itemTop: 760, itemHeight: 40 }), 108);
  // Apenas cortado abajo también se corrige.
  assert.equal(revealScrollTop({ ...view, scrollTop: 50, itemTop: 670, itemHeight: 40 }), 68);
});

test('Un ítem por encima del borde superior baja hasta quedar visible, sin pasar de 0', () => {
  assert.equal(revealScrollTop({ ...view, scrollTop: 300, itemTop: 40, itemHeight: 40 }), 232);
  assert.equal(revealScrollTop({ ...view, scrollTop: 5, itemTop: 90, itemHeight: 40 }), 0);
});
