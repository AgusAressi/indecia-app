import test from 'node:test';
import assert from 'node:assert/strict';
import { changeWarningChange, createRuleChange, decimalInput, percentInput, ruleFields, sameDecimal, sellerCapChange, updateRuleChange } from '../src/features/settings/discountSettings.ts';
import type { DiscountRule } from '../src/features/settings/discountSettingsApi.ts';

const wednesday: DiscountRule = { id: '7', weekdays: [3], percent: '10', minGross: '30000.00', active: true, updatedAt: '2026-11-08T12:00:00.000Z' };

test('formato de los números escritos con coma o punto', () => {
  // "30.000" con punto de miles es ambiguo: se rechaza en lugar de guardar $ 30.
  assert.equal(decimalInput('30.000', 12, 2), null);
  assert.equal(decimalInput('30000,5', 12, 2), '30000.5');
  assert.equal(decimalInput('-1', 12, 2), null);
  assert.equal(percentInput('7,5', true), '7.5');
  assert.equal(percentInput('0', true), null);
  assert.equal(percentInput('0', false), '0');
  assert.equal(percentInput('100', true), '100');
  assert.equal(percentInput('100.5', true), null);
  assert.equal(percentInput('101', false), null);
  assert.equal(sameDecimal('5', '5.000000'), true);
  assert.equal(sameDecimal('30000', '30000.00'), true);
  assert.equal(sameDecimal('5.5', '5.05'), false);
});

test('alta de regla: manda días ordenados, porcentaje y mínimo (vacío = sin mínimo)', () => {
  const result = ruleFields({ weekdays: [5, 4], percent: '5', minGross: '' });
  assert.deepEqual(result, { ok: true, fields: { weekdays: [4, 5], percent: '5', minGross: '0' } });
  assert.deepEqual(ruleFields({ weekdays: [], percent: '5', minGross: '' }), { ok: false, error: 'Elegí al menos un día de la semana.' });
  assert.equal(ruleFields({ weekdays: [1], percent: '0', minGross: '' }).ok, false);
  assert.equal(ruleFields({ weekdays: [1], percent: '5', minGross: '1,234' }).ok, false);
});

test('edición de regla: solo los campos que cambiaron; sin cambios no se manda nada', () => {
  assert.deepEqual(ruleFields({ weekdays: [3], percent: '10', minGross: '30000' }, wednesday), { ok: false, error: 'No hay cambios para guardar en la regla.' });
  assert.deepEqual(ruleFields({ weekdays: [3], percent: '12', minGross: '30000,00' }, wednesday), { ok: true, fields: { percent: '12' } });
  assert.deepEqual(ruleFields({ weekdays: [3, 2], percent: '10', minGross: '' }, wednesday), { ok: true, fields: { weekdays: [2, 3], minGross: '0' } });
});

test('cada cambio lleva motivo y, salvo el umbral de vuelto, su clave de idempotencia', () => {
  assert.deepEqual(createRuleChange({ weekdays: [4], percent: '5', minGross: '0' }, '  Promo jueves ', 'k1'), { method: 'POST', path: '/commerce/discount-rules', body: { weekdays: [4], percent: '5', minGross: '0', reason: 'Promo jueves', idempotencyKey: 'k1' } });
  assert.deepEqual(updateRuleChange('7', { active: false }, 'Fin de la promo', 'k2'), { method: 'PATCH', path: '/commerce/discount-rules/7', body: { active: false, reason: 'Fin de la promo', idempotencyKey: 'k2' } });
  assert.deepEqual(sellerCapChange('20', 'Temporada alta', 'k3'), { method: 'PATCH', path: '/admin/parameters/sale.manualDiscount.sellerMaxPercent', body: { value: '20', reason: 'Temporada alta', idempotencyKey: 'k3' } });
  assert.deepEqual(changeWarningChange('4', 'Ajuste'), { method: 'PATCH', path: '/commerce/policy/change-warning', body: { changeWarningMultiple: '4', reason: 'Ajuste' } });
});
