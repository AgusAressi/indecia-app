import test from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { calculateQuote, weekdayOf, type PaymentRule, type PricedSku } from '../src/commerce/calculation.js';
import type { SaleInput } from '../src/commerce/types.js';
import { cashTendered, DEMO_SALES, PRODUCTS } from '../src/demo/seed.js';

// D-152: la semilla de la demo vende con las reglas de descuento por medio de pago REALES, porque las siembra la
// migración adentro del mismo reinicio (no se pueden apagar antes con `disablePaymentMethodDiscountRules`). Este test,
// sin base, cotiza las tres ventas de la semilla con `calculateQuote` (la misma función que usa `/sales/quote`) en los
// 7 días de la semana, con las dos reglas que siembra la migración, y comprueba que cada venta se puede confirmar
// cualquier día. Las reglas son las que controla `migrations-db.test.ts` (D-5, D-41).
const SEEDED_RULES: PaymentRule[] = [
  { id: '1', weekdayMask: 16 | 32, percent: '5', minGross: '0' }, // jueves y viernes, 5 %
  { id: '2', weekdayMask: 8, percent: '10', minGross: '30000' }, // miércoles, 10 % desde más de $30.000 brutos
];
// Una semana completa con fechas fijas pasadas (la vista previa no acepta fechas futuras): lunes 02/11 a domingo 08/11/2026.
const WEEK = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'];
const skus: PricedSku[] = PRODUCTS.map(p => ({ id: p.code, name: p.name, unit: p.unit, price: p.price, stock: '1000' }));
const D = (value: string) => new Prisma.Decimal(value);
const quote = (date: string, lines: readonly { code: string; quantity: string }[], payments: SaleInput['payments']) =>
  calculateQuote({ businessDate: date, lines: lines.map(l => ({ skuId: l.code, quantity: l.quantity })), payments }, skus, '0', SEEDED_RULES);

test('demo:reset: la semana cubre los 7 días', () => {
  assert.deepEqual(WEEK.map(weekdayOf).sort(), [0, 1, 2, 3, 4, 5, 6]);
});

test('demo:reset: las tres ventas de la semilla se pueden confirmar cualquier día de la semana con las reglas sembradas', () => {
  for (const date of WEEK) {
    const day = `${date} (día ${weekdayOf(date)})`;

    // Efectivo: entrega el bruto redondeado para arriba + $1.000; el servidor aplica el total, sin saldo ni sobrepago.
    const gross = quote(date, DEMO_SALES.cash, []);
    const tendered = cashTendered(gross.total);
    const cash = quote(date, DEMO_SALES.cash, [{ method: 'CASH', accountId: '1', tendered }]);
    assert.ok(D(tendered).gte(cash.total), `${day}: lo entregado cubre el total`);
    assert.deepEqual([cash.pending, cash.overpaid], ['0.00', '0.00'], `${day}: efectivo`);
    assert.equal(D(cash.change).toFixed(2), D(tendered).minus(cash.total).toFixed(2), `${day}: el vuelto es lo entregado menos el total`);
    assert.ok(D(cash.total).lte(gross.total), `${day}: el descuento por medio solo baja el total`);
    // El jueves y el viernes la regla del 5 % aplica (así el test ejercita el caso con descuento); los demás días, no.
    assert.equal(D(cash.total).lt(gross.total), [4, 5].includes(weekdayOf(date)), `${day}: regla del 5 %`);

    // Débito por Payway: el importe es el total de la vista previa sin pagos; no hay descuento por medio con débito.
    const base = quote(date, DEMO_SALES.debit, []);
    const debit = quote(date, DEMO_SALES.debit, [{ method: 'DEBIT', accountId: '2', amount: base.total }]);
    assert.equal(debit.total, base.total, `${day}: débito = total sin pagos`);
    assert.deepEqual([debit.pending, debit.overpaid, debit.cashDiscountEligible], ['0.00', '0.00', false], `${day}: débito`);

    // A cuenta corriente: todo queda pendiente (el saldo del cliente).
    const credit = quote(date, DEMO_SALES.credit, []);
    assert.ok(D(credit.total).gt(0));
    assert.equal(credit.pending, credit.total, `${day}: a cuenta`);
  }
});

test('demo:reset: lo entregado en efectivo, con Decimal', () => {
  assert.equal(cashTendered('9900.00'), '11000');
  assert.equal(cashTendered('10000.00'), '11000');
  assert.equal(cashTendered('10000.01'), '12000');
  assert.equal(cashTendered('0.10'), '2000');
});
