import test from 'node:test';
import assert from 'node:assert/strict';
import { cancellationResultText, cancellationSummary, manualDiscountUsed, paymentRuleLabel, paymentRuleText, pesosText, previousDay, saleDateAllowed, saleDateRange, saleDateReasonRequired, sumPesos, validReason, weekdaysLabel } from '../src/features/sales/saleRules.ts';
import { salesMoney } from '../src/features/sales/salesPresentation.ts';
import type { Quote } from '../src/features/sales/newSale.ts';

type RuleQuote = Pick<Quote, 'paymentGroup' | 'paymentMethodRule' | 'cashDiscountEligible' | 'lines'>;
const line = (discountSource: string) => ({ discountSource }) as Quote['lines'][number];
const thursday = { ruleId: '1', percent: '5', minGross: '0.00', weekday: 4 };
const wednesday = { ruleId: '2', percent: '10', minGross: '30000.00', weekday: 3 };

test('RF-PRE-04 (D-40): el motivo del descuento se exige con cualquier descuento manual, por renglón o a toda la venta', () => {
  assert.equal(manualDiscountUsed(['0', '0'], '0'), false);
  assert.equal(manualDiscountUsed(['', '0,000'], ''), false);
  assert.equal(manualDiscountUsed(['0', '5'], '0'), true);
  assert.equal(manualDiscountUsed(['0'], '0,5'), true);
  assert.equal(manualDiscountUsed([], '10'), true);
});

test('motivo: entre 3 y 255 caracteres sin contar los espacios de los bordes, igual que el servidor', () => {
  assert.equal(validReason(''), false);
  assert.equal(validReason('  ab  '), false);
  assert.equal(validReason('abc'), true);
  assert.equal(validReason('x'.repeat(255)), true);
  assert.equal(validReason('x'.repeat(256)), false);
});

test('D-30: la vendedora elige hoy o ayer; administración cualquier fecha hasta hoy; nunca futura', () => {
  const today = '2026-03-01';
  assert.equal(previousDay(today), '2026-02-28');
  assert.deepEqual(saleDateRange('SELLER', today), { min: '2026-02-28', max: today });
  assert.deepEqual(saleDateRange('ADMIN', today), { min: '1000-01-01', max: today });
  assert.equal(saleDateAllowed('2026-02-28', 'SELLER', today), true);
  assert.equal(saleDateAllowed('2026-02-27', 'SELLER', today), false);
  assert.equal(saleDateAllowed('2025-12-31', 'ADMIN', today), true);
  assert.equal(saleDateAllowed('2025-12-31', 'SUPERADMIN', today), true);
  assert.equal(saleDateAllowed('2026-03-02', 'ADMIN', today), false);
  assert.equal(saleDateAllowed('', 'ADMIN', today), false);
});

test('D-30: una fecha que no es hoy pide motivo, para los dos roles', () => {
  assert.equal(saleDateReasonRequired('2026-03-01', '2026-03-01'), false);
  assert.equal(saleDateReasonRequired('2026-02-28', '2026-03-01'), true);
  assert.equal(saleDateReasonRequired('', '2026-03-01'), false);
});

test('D-5/D-41: texto del descuento por medio en la revisión, según la regla que cotizó el servidor', () => {
  const applied: RuleQuote = { paymentGroup: 'CASH_OR_TRANSFER', paymentMethodRule: thursday, cashDiscountEligible: true, lines: [line('CASH_POLICY')] };
  assert.equal(paymentRuleText(applied), 'Descuento por medio de pago: jueves 5 %.');
  assert.equal(paymentRuleText({ ...applied, paymentMethodRule: wednesday }), 'Descuento por medio de pago: miércoles 10 % si supera $ 30.000.');
  // Participó, pero ganó un descuento mayor (sin acumular).
  assert.equal(paymentRuleText({ ...applied, lines: [line('MANUAL')] }), 'Descuento por medio de pago: jueves 5 %. Se aplicó otro descuento mayor, sin acumular.');
  assert.equal(paymentRuleText({ ...applied, paymentGroup: 'OTHER', cashDiscountEligible: false, lines: [line('NONE')] }), 'Hoy hay descuento por efectivo o transferencia (jueves 5 %), pero el pago no califica: todo el pago tiene que ser en efectivo o transferencia.');
  assert.match(paymentRuleText({ ...applied, paymentGroup: 'OTHER', cashDiscountEligible: false }, { today: false }), /^Ese día hay descuento/);
  assert.equal(paymentRuleText({ paymentGroup: 'CASH_OR_TRANSFER', paymentMethodRule: null, cashDiscountEligible: false, lines: [] }), 'Sin descuento por medio de pago para esta fecha.');
});

test('vista previa del carrito: sin medios elegidos todavía no hay descuento por medio', () => {
  const quote: RuleQuote = { paymentGroup: 'NONE', paymentMethodRule: thursday, cashDiscountEligible: false, lines: [] };
  assert.equal(paymentRuleText(quote, { live: true }), 'Sin descuento por medio de pago todavía.');
  // En la revisión (sin `live`) la misma cotización explica por qué no califica.
  assert.match(paymentRuleText(quote), /pero el pago no califica: la venta no tiene un pago/);
});

test('etiquetas de días, porcentajes y montos para la tabla de reglas', () => {
  assert.equal(weekdaysLabel([5, 4]), 'Jue, Vie');
  assert.equal(weekdaysLabel([0, 1, 6]), 'Lun, Sáb, Dom');
  assert.equal(pesosText('30000.00'), '$ 30.000');
  assert.equal(pesosText('1234.5'), '$ 1.234,50');
  assert.equal(paymentRuleLabel({ ruleId: '3', percent: '7.500000', minGross: '0', weekday: 5 }), 'viernes 7,5 %');
});

test('F1.5: suma exacta de lo revertido y textos de la anulación (antes y después)', () => {
  assert.equal(sumPesos(['1000.10', '0.20', '5']), '1005.30');
  assert.equal(sumPesos(['1e3']), null);
  assert.match(cancellationSummary('12500.00', salesMoney), /^Se revierten los cobros por \$ 12\.500,00 en la misma operación/);
  assert.equal(cancellationSummary('0.00', salesMoney), 'La venta no tiene cobros vigentes.');
  assert.equal(cancellationSummary(undefined, salesMoney), 'La venta no tiene cobros vigentes.');
  assert.match(cancellationResultText([{ total: '8000.00', cash: '5000.00' }, { total: '4500.00', cash: '0.00' }], salesMoney), /Se revirtieron 2 cobros por \$ 12\.500,00; la caja devuelve \$ 5\.000,00 en efectivo\.$/);
  assert.match(cancellationResultText([{ total: '4500.00', cash: '0.00' }], salesMoney), /Se revirtió 1 cobro por \$ 4\.500,00; no hay efectivo para devolver\.$/);
  assert.equal(cancellationResultText([], salesMoney), 'Venta anulada con motivo y movimientos compensatorios. Se conserva el comprobante original.');
});

// D-44: al dejar saldo a cuenta corriente la pantalla avisa que se pierde el descuento por medio (D-5).
test('D-44: el texto de la regla avisa que dejar saldo pierde el descuento por medio', () => {
  const partial: RuleQuote = { paymentGroup: 'CASH_OR_TRANSFER', paymentMethodRule: thursday, cashDiscountEligible: false, lines: [line('NONE')] };
  const lost = 'Al dejar saldo a cuenta corriente se pierde el descuento por medio de pago (jueves 5 %). Para conservarlo, cobrá todo.';
  assert.equal(paymentRuleText(partial, { live: true, onAccount: true }), lost);
  // Todo a cuenta corriente (sin cobro): el mismo aviso, no "todavía".
  assert.equal(paymentRuleText({ ...partial, paymentGroup: 'NONE' }, { live: true, onAccount: true }), lost);
  // Cobra todo en ese modo: conserva el descuento.
  assert.equal(paymentRuleText({ ...partial, cashDiscountEligible: true, lines: [line('CASH_POLICY')] }, { live: true, onAccount: true }), 'Descuento por medio de pago: jueves 5 %.');
  // Sin regla ese día, nada que perder.
  assert.equal(paymentRuleText({ ...partial, paymentMethodRule: null }, { live: true, onAccount: true }), 'Sin descuento por medio de pago para esta fecha.');
});
