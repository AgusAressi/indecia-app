import { randomBytes } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { buildApp } from '../app.js';
import { hashPassword } from '../auth/routes.js';
import { prismaAuthStore } from '../auth/store.js';
import { businessDate } from '../commerce/calculation.js';
import { prismaCommerceStore } from '../commerce/index.js';
import { prismaExpiryStore } from '../inventory/expiry-store.js';
import { runDailyReview } from '../inventory/daily-review.js';
import { prismaPeopleStore } from '../people.js';
import { prismaProcurementStore } from '../procurement/index.js';
import { prismaProductsStore } from '../products.js';
import { prismaTreasuryStore } from '../treasury/routes.js';
import type { DemoUser } from './guards.js';

// D-152: semilla ficticia de la demo pública. Todo lo que tiene endpoint pasa por la API en proceso (`buildApp` +
// `inject`, como `scripts/verify-*.mjs`), así respeta permisos, transacciones e idempotencia igual que en el local.
// Inserciones directas solo donde no hay alta por API: roles y usuarios, rubros y la asignación de rubro a los productos.
// Nombres de fantasía, correos @example.com y teléfonos que no se pueden marcar (`0000 000-01xx`). Las fechas son relativas a "hoy" del local
// (America/Argentina/Cordoba), porque la semilla se recarga cada noche.

const ORIGIN = 'http://demo-seed.invalid';
const REMOTE = '127.0.0.1';
const key = () => `demo-${randomBytes(12).toString('hex')}`;
const REASON = 'Semilla ficticia de la demo';

/** Día comercial `today` + `days` (puede ser negativo), en `AAAA-MM-DD`. */
export function addDays(today: string, days: number): string {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

type Category = { name: string; expiryType: 'SHORT' | 'NORMAL' | 'NONE'; nearExpiryDays: number | null; parent?: string };
// D-9 (dudas.md, cerrada el 04/12): corto Panificados (2 días) y Refrigerado (5); A granel › Azúcar no vence; Cosmética
// natural normal con 60; el resto normal con el umbral general (30, D-86). Mismos criterios, nombres de rubro de la demo.
const CATEGORIES: Category[] = [
  { name: 'Panificados', expiryType: 'SHORT', nearExpiryDays: 2 },
  { name: 'Refrigerado', expiryType: 'SHORT', nearExpiryDays: 5 },
  { name: 'A granel', expiryType: 'NORMAL', nearExpiryDays: null },
  { name: 'Azúcar', expiryType: 'NONE', nearExpiryDays: null, parent: 'A granel' },
  { name: 'Alacena', expiryType: 'NORMAL', nearExpiryDays: null },
  { name: 'Infusiones', expiryType: 'NORMAL', nearExpiryDays: null },
  { name: 'Cosmética natural', expiryType: 'NORMAL', nearExpiryDays: 60 },
  { name: 'Casa', expiryType: 'NONE', nearExpiryDays: null },
];

export type Product = { code: string; name: string; brand: string | null; unit: 'UNIT' | 'KG'; price: string; category: string };
export const PRODUCTS: Product[] = [
  { code: 'DEMO-001', name: 'Almendras peladas', brand: null, unit: 'KG', price: '18500', category: 'A granel' },
  { code: 'DEMO-002', name: 'Nueces mariposa', brand: null, unit: 'KG', price: '16900', category: 'A granel' },
  { code: 'DEMO-003', name: 'Avena arrollada', brand: null, unit: 'KG', price: '2400', category: 'A granel' },
  { code: 'DEMO-004', name: 'Mix de frutos secos', brand: null, unit: 'KG', price: '14200', category: 'A granel' },
  { code: 'DEMO-005', name: 'Harina integral', brand: null, unit: 'KG', price: '1900', category: 'A granel' },
  { code: 'DEMO-006', name: 'Azúcar mascabo', brand: null, unit: 'KG', price: '3100', category: 'Azúcar' },
  { code: 'DEMO-007', name: 'Pan de centeno', brand: 'Horno del Arroyo', unit: 'UNIT', price: '3200', category: 'Panificados' },
  { code: 'DEMO-008', name: 'Budín de limón', brand: 'Horno del Arroyo', unit: 'UNIT', price: '4500', category: 'Panificados' },
  { code: 'DEMO-009', name: 'Yogur natural 500 g', brand: 'La Pradera Serrana', unit: 'UNIT', price: '2800', category: 'Refrigerado' },
  { code: 'DEMO-010', name: 'Queso de cabra 200 g', brand: 'La Pradera Serrana', unit: 'UNIT', price: '7600', category: 'Refrigerado' },
  { code: 'DEMO-011', name: 'Yerba mate orgánica 1 kg', brand: 'Selva Clara', unit: 'UNIT', price: '6900', category: 'Infusiones' },
  { code: 'DEMO-012', name: 'Té verde en hebras 100 g', brand: 'Selva Clara', unit: 'UNIT', price: '3500', category: 'Infusiones' },
  { code: 'DEMO-013', name: 'Aceite de coco 500 ml', brand: 'Isla Serena', unit: 'UNIT', price: '8900', category: 'Alacena' },
  { code: 'DEMO-014', name: 'Miel pura 500 g', brand: 'Colmenar del Valle', unit: 'UNIT', price: '5200', category: 'Alacena' },
  { code: 'DEMO-015', name: 'Crema facial de caléndula', brand: 'Jardín Lunar', unit: 'UNIT', price: '9800', category: 'Cosmética natural' },
  { code: 'DEMO-016', name: 'Jabón de glicerina', brand: 'Jardín Lunar', unit: 'UNIT', price: '1500', category: 'Casa' },
];

/**
 * Las tres ventas de la semilla, por código de producto. Las usa también `test/demo-sales.test.ts`, que las cotiza con
 * `calculateQuote` los 7 días de la semana con las reglas de descuento que siembra la migración (D-5, D-41).
 */
export const DEMO_SALES = {
  /** Efectivo con "Entregó" (F1.3): el servidor aplica el total y el resto es vuelto. */
  cash: [{ code: 'DEMO-003', quantity: '1.250' }, { code: 'DEMO-011', quantity: '1' }],
  /** Débito por Payway: el descuento por medio es solo de efectivo o transferencia (D-5). */
  debit: [{ code: 'DEMO-014', quantity: '2' }, { code: 'DEMO-013', quantity: '1' }],
  /** A cuenta corriente, sin pago: deja el saldo del cliente. */
  credit: [{ code: 'DEMO-002', quantity: '0.500' }, { code: 'DEMO-005', quantity: '2.000' }],
} as const;

/**
 * Lo que entrega la clienta en la venta en efectivo: el total sin descuento (vista previa sin pagos) redondeado hacia
 * arriba a $1.000, más $1.000. Con `Decimal` (regla 3 del CLAUDE.md). Siempre alcanza: el descuento por medio solo baja
 * el total.
 */
export function cashTendered(grossTotal: string): string {
  return new Prisma.Decimal(grossTotal).div(1000).ceil().mul(1000).plus(1000).toFixed(0);
}

const SUPPLIERS = [
  { name: 'Distribuidora Los Algarrobos', email: 'ventas.algarrobos@example.com', phone: '0000 000-0101' },
  { name: 'Lácteos La Pradera Serrana', email: 'pedidos.pradera@example.com', phone: '0000 000-0102' },
  { name: 'Almacén Natural del Valle', email: 'compras.valle@example.com', phone: '0000 000-0103' },
] as const;

// D-022: sin etiquetas de preferencia (el modelo no las tiene todavía) y nada sensible. Solo el consentimiento de
// mensajes (RF-CLI-10), dado por la propia clienta ficticia en dos casos.
const CUSTOMERS = [
  { name: 'Clara Nogal', email: 'clara.nogal@example.com', phone: '0000 000-0111', consent: true, credit: false },
  { name: 'Bruno Ciprés', email: 'bruno.cipres@example.com', phone: '0000 000-0112', consent: false, credit: true },
  { name: 'Mora Lavanda', email: 'mora.lavanda@example.com', phone: '0000 000-0113', consent: true, credit: false },
  { name: 'Tomás Albahaca', email: null, phone: '0000 000-0114', consent: false, credit: false },
] as const;

type Session = { cookie: string; csrfToken: string };
type App = ReturnType<typeof buildApp>;

export interface SeedSummary { today: string; nearLots: number; expiringToday: number; expiredLots: number; sales: number }

/**
 * Carga la semilla sobre una base recién migrada y vacía. `db` es el cliente de esa base. Devuelve solo conteos.
 * Si algo falla, lanza un error con el método, la ruta y el código HTTP (nunca el cuerpo de la respuesta).
 * Sin reloj inyectable: las recepciones, las ventas y el turno usan el reloj del servidor, así que todo sale de "ahora".
 */
export async function seedDemo(db: PrismaClient, users: DemoUser[]): Promise<SeedSummary> {
  const now = new Date(), today = businessDate(now);
  const app = buildApp({
    checkDatabase: async () => { await db.role.count(); },
    auth: { store: prismaAuthStore(db), publicOrigin: ORIGIN, secureCookies: false },
    people: prismaPeopleStore(db), products: prismaProductsStore(db), expiry: prismaExpiryStore(db), tasksDatabase: db,
    treasury: prismaTreasuryStore(db), commerce: prismaCommerceStore(db), procurement: prismaProcurementStore(db),
  });
  try {
    return await load(app, db, users, today, now);
  } finally {
    await app.close();
  }
}

async function load(app: App, db: PrismaClient, users: DemoUser[], today: string, now: Date): Promise<SeedSummary> {
  async function call<T = Record<string, unknown>>(method: 'GET' | 'POST' | 'PATCH', url: string, actor: Session | null, body?: unknown): Promise<T> {
    const response = await app.inject({ method, url, remoteAddress: REMOTE, headers: { origin: ORIGIN, ...(actor ? { cookie: actor.cookie, 'x-csrf-token': actor.csrfToken } : {}) }, ...(body === undefined ? {} : { payload: body as object }) });
    if (response.statusCode < 200 || response.statusCode >= 300) {
      let code = 'none'; try { code = String((response.json() as { code?: unknown }).code ?? 'none'); } catch { /* sin JSON */ }
      // Solo la ruta sin query ni ids, el estado y el código de dominio: nada de datos.
      throw new Error(`Semilla: ${method} ${url.split('?')[0]!.replace(/\/\d+/g, '/:id')} respondió ${response.statusCode} (${code})`);
    }
    return (response.statusCode === 204 ? null : response.json()) as T;
  }
  async function login(user: DemoUser): Promise<Session> {
    const response = await app.inject({ method: 'POST', url: '/auth/login', remoteAddress: REMOTE, headers: { origin: ORIGIN }, payload: { login: user.login, password: user.password } });
    if (response.statusCode !== 200) throw new Error(`Semilla: el ingreso del usuario ${user.role} respondió ${response.statusCode}`);
    return { cookie: String(response.headers['set-cookie']).split(';')[0]!, csrfToken: (response.json() as { csrfToken: string }).csrfToken };
  }

  // 1. Usuarios (sin alta por API sin sesión previa). D-152: sin cambio obligatorio, así los profesores entran directo.
  for (const user of users) {
    const role = await db.role.upsert({ where: { code: user.role }, create: { code: user.role }, update: {} });
    await db.user.create({ data: { login: user.login, passwordHash: await hashPassword(user.password), roleId: role.id, mustChangePassword: false } });
  }
  const byRole = (role: DemoUser['role']) => users.find(user => user.role === role)!;
  const superadmin = await login(byRole('SUPERADMIN')), admin = await login(byRole('ADMIN'));
  let seller = await login(byRole('SELLER'));

  // 2. Cuentas con su apertura (Superadmin, `config.manage`).
  const cutoff = new Date(now.getTime() - 60_000).toISOString();
  const account = async (code: string, name: string, kind: string, openingBalance: string) =>
    (await call<{ account: { id: string } }>('POST', '/accounts', superadmin, { code, name, kind, openingBalance, cutoff, idempotencyKey: key() })).account.id;
  const pettyCash = await account('CAJA_CHICA', 'Caja chica', 'PETTY_CASH', '20000');
  await account('CAJA_PRINCIPAL', 'Caja principal', 'MAIN_CASH', '150000');
  await account('BANCO', 'Banco Ficticio', 'BANK', '480000');
  await account('MERCADO_PAGO', 'Mercado Pago', 'BANK', '65000');
  const payway = await account('PAYWAY', 'Payway pendiente', 'PROCESSOR_PENDING', '0');

  // 3. Rubros (no hay alta por API; D-88: con tipo explícito) y productos con precio (API, `inventory.manage`).
  const categoryIds = new Map<string, bigint>();
  for (const category of CATEGORIES) {
    const parentId = category.parent ? categoryIds.get(category.parent)! : null;
    const row = await db.category.create({ data: { name: category.name, parentId, expiryType: category.expiryType, nearExpiryDays: category.nearExpiryDays } });
    categoryIds.set(category.name, row.id);
  }
  const skuIds = new Map<string, string>();
  for (const product of PRODUCTS) {
    const created = await call<{ product: { id: string } }>('POST', '/products', admin, { code: product.code, name: product.name, brandName: product.brand, unit: product.unit, price: product.price, reason: REASON });
    const sku = await db.sku.findUniqueOrThrow({ where: { id: BigInt(created.product.id) }, select: { id: true, productId: true } });
    await db.product.update({ where: { id: sku.productId }, data: { categoryId: categoryIds.get(product.category)! } });
    skuIds.set(product.code, String(sku.id));
  }
  const sku = (code: string) => skuIds.get(code)!;

  // 4. Proveedores (API, `customers.write` de A/S con isSupplier).
  const supplierIds: string[] = [];
  for (const supplier of SUPPLIERS) {
    const person = (await call<{ person: { id: string } }>('POST', '/people', admin, { name: supplier.name, email: supplier.email, phone: supplier.phone, isCustomer: false, isSupplier: true })).person;
    supplierIds.push(String((await db.supplier.findUniqueOrThrow({ where: { personId: BigInt(person.id) } })).id));
  }
  const [granel, lacteos, almacen] = supplierIds as [string, string, string];

  // 5. Recepciones (API) que crean los lotes con su vencimiento. Algunos vencen en 2 a 7 días (promoción sugerida,
  // RF-VTO-07), uno vence hoy y el resto vence lejos. Costos inventados, alrededor del 60 % del precio.
  type Line = { code: string; quantity: string; unitCost: string; days: number | null; lotCode?: string };
  const receive = (supplierId: string, reference: string, lines: Line[], receivedOn = today) => call('POST', '/procurement/receipts', admin, {
    supplierId, reference, receivedOn, idempotencyKey: key(), ...(receivedOn !== today ? { reason: 'Recepción ficticia anterior (semilla de la demo)' } : {}),
    lines: lines.map(line => ({ skuId: sku(line.code), quantity: line.quantity, unitCost: line.unitCost, ...(line.lotCode ? { lotCode: line.lotCode } : {}), ...(line.days === null ? {} : { expiresOn: addDays(today, line.days) }) })),
  });
  await receive(granel, 'DEMO-R-0001', [
    { code: 'DEMO-001', quantity: '4.250', unitCost: '11000', days: 5, lotCode: 'ALM-2411' },
    { code: 'DEMO-002', quantity: '6.000', unitCost: '10100', days: 120 },
    { code: 'DEMO-003', quantity: '12.500', unitCost: '1400', days: 200 },
    { code: 'DEMO-004', quantity: '3.750', unitCost: '8500', days: 3 },
    { code: 'DEMO-005', quantity: '15.000', unitCost: '1100', days: 90 },
    { code: 'DEMO-006', quantity: '8.000', unitCost: '1800', days: null },
  ]);
  await receive(lacteos, 'DEMO-R-0002', [
    { code: 'DEMO-007', quantity: '6', unitCost: '1900', days: 2 },
    { code: 'DEMO-008', quantity: '5', unitCost: '2700', days: 4 },
    { code: 'DEMO-009', quantity: '12', unitCost: '1650', days: 4, lotCode: 'YN-0917' },
    { code: 'DEMO-010', quantity: '8', unitCost: '4500', days: 25, lotCode: 'QC-1102' },
  ]);
  await receive(almacen, 'DEMO-R-0003', [
    { code: 'DEMO-011', quantity: '20', unitCost: '4100', days: 300 },
    { code: 'DEMO-012', quantity: '10', unitCost: '2100', days: 7 },
    { code: 'DEMO-013', quantity: '9', unitCost: '5300', days: 250 },
    { code: 'DEMO-014', quantity: '14', unitCost: '3100', days: 365 },
    { code: 'DEMO-015', quantity: '6', unitCost: '5900', days: 45 },
    { code: 'DEMO-016', quantity: '25', unitCost: '900', days: null },
  ]);
  // Un lote que vence hoy (la recepción acepta un vencimiento igual a hoy, no uno pasado: assertLineExpiry). Se recibió
  // hace 10 días (Administración, con motivo). Sin correcciones directas de datos confirmados: no hay lote ya vencido.
  await receive(lacteos, 'DEMO-R-0000', [{ code: 'DEMO-010', quantity: '3', unitCost: '4500', days: 0, lotCode: 'QC-1020' }], addDays(today, -10));

  // 6. Clientes (API). Uno con cuenta corriente (A/S, `customers.manage`); su saldo sale de una venta a cuenta.
  const customerIds = new Map<string, string>();
  for (const customer of CUSTOMERS) {
    const person = (await call<{ person: { id: string } }>('POST', '/people', admin, { name: customer.name, email: customer.email, phone: customer.phone, isCustomer: true, isSupplier: false, messagingConsent: customer.consent })).person;
    if (customer.credit) await call('PATCH', `/people/${person.id}/customer-account`, admin, { creditEnabled: true, debtLimit: '60000', reason: REASON });
    customerIds.set(customer.name, String((await db.customer.findUniqueOrThrow({ where: { personId: BigInt(person.id) } })).id));
  }

  // 7. Turno de la vendedora: apertura a ciegas (D-27), tres ventas y cierre en dos pasos (M-14). Las reglas de descuento
  // por medio de pago sembradas por la migración cambian el total según el día (D-5, D-41): cada total sale de la vista
  // previa del servidor, nunca de un número fijo.
  const seen = await call<{ expectedOpeningCash: string }>('POST', '/cash/shifts/opening-count', seller, { accountId: pettyCash, openingCash: '20000', idempotencyKey: key() });
  const shift = (await call<{ shift: { id: string } }>('POST', '/cash/shifts', seller, { accountId: pettyCash, openingCash: '20000', expectedOpeningCash: seen.expectedOpeningCash, idempotencyKey: key() })).shift;
  type Quote = { quoteHash: string; total: string };
  const sell = async (body: Record<string, unknown>) => {
    const quote = await call<Quote>('POST', '/sales/quote', seller, body);
    const input = { ...body, shiftId: shift.id, idempotencyKey: key(), quoteHash: quote.quoteHash };
    await call('POST', '/sales', seller, input);
    // Idempotencia (RN-VEN-02/03): el reintento con la misma clave devuelve la misma venta y no duplica nada.
    await call('POST', '/sales', seller, input);
    return quote;
  };
  // Efectivo: se carga lo entregado y el servidor aplica el total (F1.3). Se entrega el bruto redondeado para arriba.
  const lines = (sale: readonly { code: string; quantity: string }[]) => sale.map(line => ({ skuId: sku(line.code), quantity: line.quantity }));
  const cashLines = lines(DEMO_SALES.cash);
  const gross = await call<Quote>('POST', '/sales/quote', seller, { lines: cashLines, payments: [] });
  const tendered = cashTendered(gross.total);
  await sell({ customerId: customerIds.get('Clara Nogal'), lines: cashLines, payments: [{ method: 'CASH', accountId: pettyCash, tendered }] });
  // Débito por Payway: el descuento por medio es solo de efectivo o transferencia (D-5), así que el total con débito es
  // el de la vista previa sin pagos. Si no coincidiera, la venta no se confirma (el pago no cubre o sobrepaga).
  const debitLines = lines(DEMO_SALES.debit);
  const debitBase = await call<Quote>('POST', '/sales/quote', seller, { lines: debitLines, payments: [] });
  await sell({ lines: debitLines, payments: [{ method: 'DEBIT', accountId: payway, amount: debitBase.total }] });
  // A cuenta corriente, sin pago: queda el saldo del cliente.
  await sell({ customerId: customerIds.get('Bruno Ciprés'), lines: lines(DEMO_SALES.credit), payments: [] });
  await call('POST', `/cash/shifts/${shift.id}/closing`, seller, { idempotencyKey: key() });
  const current = await call<{ shift: { expectedCash: string } }>('GET', '/cash/shifts/current', seller);
  const expectedCash = current.shift.expectedCash;
  await call('POST', `/cash/shifts/${shift.id}/close`, seller, { countedCash: expectedCash, retainedCash: expectedCash, idempotencyKey: key() });
  seller = null as unknown as Session; // F3.8: el cierre cierra la sesión de la vendedora; no se vuelve a usar.

  // 8. Revisión diaria de vencimientos (M-02), forzada: crea las alertas y la tarea del día con los lotes próximos y el que vence hoy.
  const review = await runDailyReview(db, now, true);
  if (review.result !== 'OK') throw new Error('Semilla: la revisión diaria de vencimientos no terminó bien');

  const lots = await db.lot.findMany({ where: { expiresOn: { not: null } }, select: { expiresOn: true } });
  const days = lots.map(lot => Math.round((lot.expiresOn!.getTime() - new Date(`${today}T00:00:00.000Z`).getTime()) / 86_400_000));
  return { today, nearLots: days.filter(d => d >= 0 && d <= 7).length, expiringToday: days.filter(d => d === 0).length, expiredLots: days.filter(d => d < 0).length, sales: await db.sale.count() };
}
