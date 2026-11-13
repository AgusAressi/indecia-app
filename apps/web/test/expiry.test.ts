import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageExpiry, categoryDaysView, categoryExpiryChange, categoryRows, categoryTypeView, daysApply, EXPIRY_PERMISSION, expiryFields, formFrom, productDaysView, productExpiryChange, productTypeView, shownText, type CategoryExpiry, type ProductExpiry } from '../src/features/expiry/expiry.ts';
import { nearDaysChange, nearDaysInput } from '../src/features/settings/discountSettings.ts';

// Datos ficticios. El `effective` es el que calcula la API (RN-VTO-02); la web solo lo muestra.
const panificados: CategoryExpiry = { id: '1', name: 'Panificados', parentId: null, expiryType: 'SHORT', nearExpiryDays: 7, effective: { type: 'SHORT', nearDays: 7, typeSource: 'CATEGORY', daysSource: 'CATEGORY' } };
const almacen: CategoryExpiry = { id: '2', name: 'Almacén', parentId: null, expiryType: 'NORMAL', nearExpiryDays: null, effective: { type: 'NORMAL', nearDays: 30, typeSource: 'CATEGORY', daysSource: 'DEFAULT' } };
const sal: CategoryExpiry = { id: '3', name: 'Sal y especias', parentId: '2', expiryType: 'NONE', nearExpiryDays: null, effective: { type: 'NONE', nearDays: null, typeSource: 'SUBCATEGORY', daysSource: null } };
const harinas: CategoryExpiry = { id: '4', name: 'Harinas', parentId: '2', expiryType: null, nearExpiryDays: 20, effective: { type: 'NORMAL', nearDays: 20, typeSource: 'CATEGORY', daysSource: 'SUBCATEGORY' } };
const panes: CategoryExpiry = { id: '5', name: 'Panes', parentId: '1', expiryType: null, nearExpiryDays: null, effective: { type: 'SHORT', nearDays: 7, typeSource: 'CATEGORY', daysSource: 'CATEGORY' } };

test('rubros en orden alfabético con sus subrubros debajo', () => {
  const rows = categoryRows([panes, sal, panificados, harinas, almacen]);
  assert.deepEqual(rows.map(row => `${row.level === 'CATEGORY' ? '' : '  '}${row.name}`), ['Almacén', '  Harinas', '  Sal y especias', 'Panificados', '  Panes']);
  const harinasRow = rows.find(row => row.id === '4')!;
  assert.equal(harinasRow.parentName, 'Almacén');
  assert.equal(harinasRow.parentType, 'NORMAL');
  // El aviso propio del rubro: Almacén no tiene, usa el general.
  assert.equal(harinasRow.parentDays, null);
});

test('la tabla muestra lo propio como valor y lo heredado con su origen (rubro o aviso general)', () => {
  const rows = categoryRows([panificados, panes, almacen, harinas]);
  const byId = (id: string) => rows.find(row => row.id === id)!;
  // Propio del rubro.
  assert.deepEqual(categoryTypeView(byId('1')), { text: 'Vencimiento corto', inherited: false });
  assert.deepEqual(categoryDaysView(byId('1')), { text: '7 días', inherited: false });
  // Subrubro que hereda todo del rubro.
  assert.equal(shownText(categoryTypeView(byId('5'))), '(hereda del rubro Panificados: Vencimiento corto)');
  assert.equal(shownText(categoryDaysView(byId('5'))), '(hereda del rubro Panificados: 7 días)');
  // Rubro sin aviso propio: hereda del general.
  assert.equal(shownText(categoryDaysView(byId('2'))), '(hereda del aviso general: 30 días)');
  // Subrubro con días propios y tipo heredado.
  assert.equal(shownText(categoryTypeView(byId('4'))), '(hereda del rubro Almacén: Normal)');
  assert.deepEqual(categoryDaysView(byId('4')), { text: '20 días', inherited: false });
});

test('con tipo efectivo "No vence" los días dicen "no aplica" (D-87)', () => {
  const rows = categoryRows([almacen, sal]);
  const salRow = rows.find(row => row.id === '3')!;
  assert.deepEqual(categoryDaysView(salRow), { text: 'no aplica', inherited: false, notApplicable: true });
  // También en un producto que hereda "No vence", aunque tenga días propios cargados.
  const product: ProductExpiry = { type: 'NONE', nearDays: null, typeSource: 'SUBCATEGORY', daysSource: null, productType: null, productNearDays: 10 };
  assert.equal(productDaysView(product).notApplicable, true);
  // Y el campo de días no se edita: con "No vence" elegido, o con "Hereda" de un rubro que no vence.
  assert.equal(daysApply({ type: 'NONE', days: '' }, null), false);
  assert.equal(daysApply({ type: 'INHERIT', days: '' }, 'NONE'), false);
  assert.equal(daysApply({ type: 'INHERIT', days: '' }, 'SHORT'), true);
  assert.equal(daysApply({ type: 'INHERIT', days: '' }, null), true);
});

test('el PATCH manda null al volver a heredar y no manda los campos sin cambio', () => {
  const own = { expiryType: 'SHORT' as const, nearExpiryDays: 7 };
  // Solo cambia el tipo a "Hereda": manda expiryType null y no manda los días.
  assert.deepEqual(expiryFields({ type: 'INHERIT', days: '7' }, own, { typeRequired: false, daysApply: true }), { ok: true, fields: { expiryType: null } });
  // Vaciar los días = volver a heredar el aviso.
  assert.deepEqual(expiryFields({ type: 'SHORT', days: ' ' }, own, { typeRequired: false, daysApply: true }), { ok: true, fields: { nearExpiryDays: null } });
  // Los dos a la vez (quitar la excepción del producto).
  assert.deepEqual(expiryFields({ type: 'INHERIT', days: '' }, own, { typeRequired: false, daysApply: true }), { ok: true, fields: { expiryType: null, nearExpiryDays: null } });
  // Con "No vence" los días no se mandan aunque el campo tenga algo.
  assert.deepEqual(expiryFields({ type: 'NONE', days: '7' }, own, { typeRequired: false, daysApply: false }), { ok: true, fields: { expiryType: 'NONE' } });
  // Sin cambios no se manda nada.
  assert.deepEqual(expiryFields(formFrom(own), own, { typeRequired: false, daysApply: true }), { ok: false, error: 'No hay cambios para guardar.' });
  // El rubro no puede quedar sin tipo (D-85).
  assert.equal(expiryFields({ type: 'INHERIT', days: '' }, { expiryType: 'NORMAL', nearExpiryDays: null }, { typeRequired: true, daysApply: true }).ok, false);
  // Días: enteros de 1 a 365.
  for (const days of ['0', '366', '7,5', '-1', 'diez']) assert.equal(expiryFields({ type: 'SHORT', days }, own, { typeRequired: false, daysApply: true }).ok, false, days);
  assert.deepEqual(expiryFields({ type: 'SHORT', days: '010' }, own, { typeRequired: false, daysApply: true }), { ok: true, fields: { nearExpiryDays: 10 } });
});

test('cada cambio lleva motivo recortado y su clave de idempotencia', () => {
  assert.deepEqual(categoryExpiryChange('5', { expiryType: null }, '  Hereda del rubro ', 'k-1234567'), { method: 'PATCH', path: '/catalog/categories/5/expiry', body: { expiryType: null, reason: 'Hereda del rubro', idempotencyKey: 'k-1234567' } });
  assert.deepEqual(productExpiryChange('42', { nearExpiryDays: 3 }, 'Pan casero', 'k-7654321'), { method: 'PATCH', path: '/products/42/expiry', body: { nearExpiryDays: 3, reason: 'Pan casero', idempotencyKey: 'k-7654321' } });
  // Las claves que genera la pantalla (`crypto.randomUUID()`) cumplen el formato de la API.
  assert.match(crypto.randomUUID(), /^[A-Za-z0-9._:-]{8,120}$/);
});

test('ficha del producto: valor que vale y de dónde sale', () => {
  const inherited: ProductExpiry = { type: 'SHORT', nearDays: 7, typeSource: 'CATEGORY', daysSource: 'CATEGORY', productType: null, productNearDays: null };
  assert.equal(shownText(productTypeView(inherited)), '(hereda del rubro: Vencimiento corto)');
  assert.equal(shownText(productDaysView(inherited)), '(hereda del rubro: 7 días)');
  const exception: ProductExpiry = { type: 'NORMAL', nearDays: 30, typeSource: 'PRODUCT', daysSource: 'DEFAULT', productType: 'NORMAL', productNearDays: null };
  assert.deepEqual(productTypeView(exception), { text: 'Normal', inherited: false });
  assert.equal(shownText(productDaysView(exception)), '(hereda del aviso general: 30 días)');
  assert.deepEqual(formFrom({ expiryType: exception.productType, nearExpiryDays: exception.productNearDays }), { type: 'NORMAL', days: '' });
});

test('la vendedora no tiene la entrada "Vencimientos por categoría"', () => {
  // Mismos permisos que `apps/api/src/auth/policy.ts`; el menú y la pantalla usan `canManageExpiry`.
  const seller = ['shifts.open.own', 'shifts.read.own', 'sales.write', 'sales.read.own.today', 'sales.read.for.payment', 'payments.write', 'customers.write', 'inventory.read', 'shifts.close.own'];
  assert.equal(EXPIRY_PERMISSION, 'inventory.manage');
  assert.equal(canManageExpiry(seller), false);
  assert.equal(canManageExpiry([...seller, 'inventory.manage', 'commerce.manage']), true);
});

test('aviso general en Descuentos y parámetros: días enteros de 1 a 365', () => {
  assert.equal(nearDaysInput(' 30 '), '30');
  assert.equal(nearDaysInput('007'), '7');
  for (const value of ['0', '366', '15,5', '']) assert.equal(nearDaysInput(value), null, value);
  assert.deepEqual(nearDaysChange('15', ' Temporada ', 'k-abcdefgh'), { method: 'PATCH', path: '/admin/parameters/expiry.nearDays.default', body: { value: '15', reason: 'Temporada', idempotencyKey: 'k-abcdefgh' } });
});
