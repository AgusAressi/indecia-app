import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { openingQuantity, openStock, stockOf } from '../inventory/stock.js';
import { customerDebt } from '../commerce/customer-balance.js';
import { isGenericCustomerName } from '../customers/anonymize.js';

// F3.7 PR A · Apertura de la convivencia: stock y saldos de clientes, juntos, con un solo corte y en una sola
// transacción (D-107), con un acta que firma la dueña y cuyo SHA-256 se exige para aplicar (plan.md de F3.7).
//
// Datos personales (CA-SEG-08, D-022): los nombres de los clientes solo aparecen en el acta, que queda fuera del
// sistema. Ni el resumen (stdout del CLI) ni la auditoría llevan nombres: solo ids internos, cantidades e importes.

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

export const OPENING_APPLIED_ACTION = 'migration.opening.applied';
export const OPENING_TIME_ZONE = 'America/Argentina/Cordoba';
export const REAL_DATABASE = 'indecia';
/** `seguridad` B4: la frase lleva el comienzo del SHA del acta, así se confirma esa acta y no cualquiera. */
export const realConfirmation = (actaSha: string) => `APLICAR APERTURA EN ${REAL_DATABASE} ${actaSha.slice(0, 8)}`;
const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const WAREHOUSE = 'Depósito principal';

/** Error con código estable y sin datos: el CLI muestra solo el código (nada de nombres, saldos ni credenciales). */
export class OpeningError extends Error {
  constructor(public readonly code: string) { super(code); this.name = 'OpeningError'; }
}
const fail = (code: string): never => { throw new OpeningError(code); };

// ───────────────────────────── Guard de base ─────────────────────────────

/**
 * CA-MIG-07. Sin `--real`: solo una base local (127.0.0.1 o localhost) cuyo nombre termina en `_dev`, y nunca
 * `indecia_dev` (la de desarrollo de Agus), comparando en minúsculas. Con `--real`: también local, y la base tiene que
 * llamarse exactamente `indecia`. Devuelve el nombre de la base, que va en el acta (así un acta de prueba nunca coincide con la de la base real).
 */
export function assertOpeningDatabase(databaseUrl: string | undefined, real: boolean): string {
  let url: URL;
  try { url = new URL(databaseUrl ?? ''); } catch { return fail('DATABASE_URL_INVALID'); }
  if (url.protocol !== 'mysql:') fail('DATABASE_URL_INVALID');
  const name = decodeURIComponent(url.pathname.replace(/^\//, ''));
  // En los dos casos, base en la misma PC: la corrida real se hace en la PC servidor, nunca a través de la red.
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (real) {
    if (!local) fail('REAL_DATABASE_MUST_BE_LOCAL');
    if (name !== REAL_DATABASE) fail('REAL_DATABASE_REQUIRED');
    return name;
  }
  // `seguridad` B1: en minúsculas (MySQL en Windows no distingue `INDECIA_DEV` de `indecia_dev`) y con un nombre simple.
  const lower = name.toLowerCase();
  if (!local || !/^[a-z0-9_]+_dev$/.test(lower) || lower === 'indecia_dev') fail('LOCAL_TEST_DATABASE_REQUIRED');
  return name;
}

// ───────────────────────────── Corte ─────────────────────────────

export interface Cutoff { local: string; utc: Date }

/**
 * Corte en hora del local (`AAAA-MM-DDTHH:MM`, America/Argentina/Cordoba, UTC-3 fijo sin horario de verano) → instante
 * UTC. Formato estricto: nada de segundos, zona ni fechas que no existen (31/02).
 */
export function parseCutoff(value: string): Cutoff {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return fail('INVALID_CUTOFF');
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  const probe = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (year < 2000 || probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day || probe.getUTCHours() !== hour || probe.getUTCMinutes() !== minute) fail('INVALID_CUTOFF');
  const utc = new Date(`${value}:00.000-03:00`);
  // Control: si algún día la zona dejara de ser UTC-3, que falle en vez de guardar un corte corrido una hora.
  const back = new Intl.DateTimeFormat('sv-SE', { timeZone: OPENING_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(utc).replace(' ', 'T');
  if (back !== value) fail('INVALID_CUTOFF');
  return { local: value, utc };
}

// ───────────────────────────── CSV ─────────────────────────────

export type Source = string | Uint8Array;
const bytesOf = (source: Source) => typeof source === 'string' ? Buffer.from(source, 'utf8') : Buffer.from(source);
export const sha256 = (value: Source) => createHash('sha256').update(bytesOf(value)).digest('hex');

/**
 * Texto del archivo. Excel en Windows suele guardar el CSV en Windows-1252 y no en UTF-8: si no es UTF-8 válido, se lee
 * como Windows-1252. Solo se usan columnas ASCII (código, cantidad, ID y saldo), así que no cambia ningún valor; el SHA
 * del acta se calcula siempre sobre los bytes originales.
 */
export function decodeSource(source: Source): string {
  if (typeof source === 'string') return source;
  if (source.byteLength > MAX_SOURCE_BYTES) fail('SOURCE_TOO_LARGE');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(source); }
  catch { return new TextDecoder('windows-1252').decode(source); }
}

/** CSV con `;` (Excel con configuración regional de Argentina). Tolera BOM, CRLF y campos entre comillas dobles. */
export function parseCsv(input: string): string[][] {
  if (input.length > MAX_SOURCE_BYTES) fail('SOURCE_TOO_LARGE');
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false, fieldStarted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
      continue;
    }
    if (ch === '"' && !fieldStarted) { quoted = true; fieldStarted = true; continue; }
    if (ch === ';') { row.push(field); field = ''; fieldStarted = false; continue; }
    if (ch === '\r' && text[i + 1] === '\n') continue;
    if (ch === '\n' || ch === '\r') { row.push(field); rows.push(row); row = []; field = ''; fieldStarted = false; continue; }
    field += ch; fieldStarted = true;
  }
  if (quoted) fail('INVALID_CSV_QUOTES');
  if (fieldStarted || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const headerKey = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const isBlank = (row: string[]) => row.every(cell => cell.trim() === '');

interface Table { columns: Map<string, number>; rows: { rowNumber: number; cells: string[] }[] }
/**
 * Encabezado = la primera fila no vacía que no empieza con `#` (columnas extra ignoradas). `rowNumber` cuenta las líneas
 * del archivo desde 1, aviso incluido, así coincide con la fila de Excel.
 */
function table(text: string): Table | null {
  const all = parseCsv(text).map((cells, index) => ({ rowNumber: index + 1, cells }));
  // Las líneas de aviso de la plantilla (empiezan con `#`, D-145) se saltean antes del encabezado.
  const headerIndex = all.findIndex(row => !isBlank(row.cells) && !(row.cells[0] ?? '').trim().startsWith('#'));
  if (headerIndex < 0) return null;
  const columns = new Map<string, number>();
  all[headerIndex]!.cells.forEach((cell, index) => { const key = headerKey(cell); if (key && !columns.has(key)) columns.set(key, index); });
  return { columns, rows: all.slice(headerIndex + 1).filter(row => !isBlank(row.cells)) };
}

// ───────────────────────────── Valores ─────────────────────────────

/**
 * Saldo de Loguisoft (positivo = el cliente debe). Coma o punto decimal, sin separador de miles, hasta 2 decimales.
 * Devuelve null si el formato no sirve; el signo lo resuelve quien llama (0 se omite, negativo frena la apertura).
 */
export function parseBalance(raw: string): { amount: Decimal } | { error: 'INVALID_BALANCE' | 'BALANCE_DECIMALS' } {
  const value = raw.trim();
  const match = /^(-)?(\d{1,16})(?:[.,](\d+))?$/.exec(value);
  if (!match) return { error: 'INVALID_BALANCE' };
  if ((match[3] ?? '').length > 2) return { error: 'BALANCE_DECIMALS' };
  const amount = new Decimal(`${match[1] ?? ''}${match[2]}.${match[3] ?? '0'}`);
  return { amount: amount.isZero() ? new Decimal(0) : amount };
}

/**
 * Cantidad del conteo: la misma regla que `openingQuantity` (entera para unidades, hasta 3 decimales para granel, nunca
 * negativa, D-102).
 * - Granel: coma o punto decimal, que es como la escribe Excel en Argentina; salvo un punto seguido de exactamente 3
 *   dígitos (`1.500`), que es ambiguo.
 * - Unidades: solo dígitos, sin coma ni punto. `1.000` o `1,000` puede querer decir mil (separador de miles) o uno, y
 *   `1.0` no aporta nada: se rechazan con su propio código para que no haya que adivinar.
 */
export function countQuantity(raw: string, unit: 'UNIT' | 'KG'): { quantity: Decimal } | { error: 'UNIT_QUANTITY_FORMAT' | 'BULK_QUANTITY_AMBIGUOUS' | 'STOCK_QUANTITY_INVALID' } {
  const value = raw.trim();
  if (unit === 'UNIT' && /^-?\d*[.,]/.test(value)) return { error: 'UNIT_QUANTITY_FORMAT' };
  // Revisor Q2: a granel, `1.500` puede ser 1,5 kg o 1500 (punto de miles): no se adivina. `1,500`, `1.5` y `1500` valen.
  // `0.250` no es ambiguo: nadie escribe miles con un 0 adelante.
  if (unit === 'KG' && /^-?[1-9]\d*\.\d{3}$/.test(value)) return { error: 'BULK_QUANTITY_AMBIGUOUS' };
  if ((value.match(/,/g) ?? []).length > 1 || (value.includes(',') && value.includes('.'))) return { error: 'STOCK_QUANTITY_INVALID' };
  try { return { quantity: openingQuantity(value.replace(',', '.'), unit) }; } catch { return { error: 'STOCK_QUANTITY_INVALID' }; }
}

// ───────────────────────────── Plan ─────────────────────────────

export interface OpeningInput {
  stockCsv: Source;
  customersCsv: Source;
  /** `AAAA-MM-DDTHH:MM`, hora del local. */
  cutoff: string;
  actorLogin: string;
}
export type Unit = 'UNIT' | 'KG' | 'PENDING';
export interface StockLine { rowNumber: number; skuId: bigint; code: string; name: string; unit: 'UNIT' | 'KG'; quantity: Decimal; sourceStock: Decimal | null }
export interface NotCounted { code: string; name: string; unit: Unit; sourceStock: Decimal }
export interface CustomerLine { rowNumber: number; loguisoftId: string; customerId: bigint; name: string; amount: Decimal; creditEnabled: boolean }
export interface NegativeBalance { rowNumber: number; loguisoftId: string; name: string | null; amount: Decimal }
export interface Rejection { source: 'conteo' | 'saldos' | 'base'; rowNumber: number | null; code: string; detail: string }
export interface OpeningPlan {
  cutoff: Cutoff;
  actorLogin: string;
  actorId: bigint | null;
  stock: {
    lines: StockLine[];
    /** D-103: activos que llevan stock (el mismo filtro que la plantilla), con stock en Loguisoft y sin contar. */
    notCounted: NotCounted[];
    /** Informativo: inactivos que llevan stock, con stock en Loguisoft y sin contar (no están en la plantilla). */
    inactiveNotCounted: NotCounted[];
    /** Filas del conteo que vinieron sin cantidad (no contadas). */
    blankRows: number;
    totals: { UNIT: Decimal; KG: Decimal };
  };
  customers: { lines: CustomerLine[]; total: Decimal; zeroOmitted: number };
  negatives: NegativeBalance[];
  rejections: Rejection[];
}

const byCode = (a: { code: string }, b: { code: string }) => compareText(a.code, b.code);
/** Orden estable e independiente de la configuración regional: los numéricos por valor, después el resto por texto. */
function compareText(a: string, b: string): number {
  const na = /^\d+$/.test(a), nb = /^\d+$/.test(b);
  if (na && nb && a.length !== b.length) return a.length - b.length;
  if (na !== nb) return na ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}
const sortRejections = (list: Rejection[]) => {
  const order = { base: 0, conteo: 1, saldos: 2 } as const;
  // `sort` es estable: a igual archivo y fila, queda el orden en que se validó (determinista).
  return list.sort((a, b) => order[a.source] - order[b.source] || (a.rowNumber ?? 0) - (b.rowNumber ?? 0));
};

/** El acta frena la apertura con cualquier rechazo o saldo negativo (decisión 4 del plan). */
export const openingBlocked = (plan: OpeningPlan) => plan.rejections.length > 0 || plan.negatives.length > 0;

/**
 * Valida todo y arma el plan, sin escribir. Lo usan la vista previa y el `--apply` (dentro de su transacción, para que
 * el acta se vuelva a calcular con lo que hay en la base en ese momento).
 */
export async function prepareOpening(tx: Tx, input: OpeningInput & { now?: Date }): Promise<OpeningPlan> {
  const cutoff = parseCutoff(input.cutoff);
  const rejections: Rejection[] = [];
  const reject = (source: Rejection['source'], rowNumber: number | null, code: string, detail: string) => { rejections.push({ source, rowNumber, code, detail }); };

  // ── Base (D-107, D-108 más estricto, actor) ──
  // En serie: es una transacción interactiva (una sola conexión).
  const stockOpening = await tx.stockOpening.findFirst({ select: { id: true } });
  const customerOpening = await tx.customerOpening.findFirst({ select: { id: true } });
  const movement = await tx.stockMovement.findFirst({ select: { id: true } });
  const collectible = await tx.collectible.findFirst({ select: { id: true } });
  const actor = await tx.user.findUnique({ where: { login: input.actorLogin }, select: { id: true, active: true, deletedAt: true, role: { select: { code: true } } } });
  if (stockOpening) reject('base', null, 'STOCK_OPENING_EXISTS', 'Ya hay una apertura de stock cargada (D-107: se carga una sola vez, completa).');
  if (customerOpening) reject('base', null, 'CUSTOMER_OPENING_EXISTS', 'Ya hay una apertura de saldos de clientes cargada (D-107).');
  if (movement) reject('base', null, 'STOCK_MOVEMENTS_EXIST', 'Hay movimientos de stock cargados: la apertura se hace con la base sin movimientos (D-108).');
  if (collectible) reject('base', null, 'COLLECTIBLES_EXIST', 'Hay cobrables de clientes cargados (ventas o saldos): la apertura se hace antes de cualquier operación.');
  const actorOk = !!actor && actor.active && !actor.deletedAt && actor.role.code === 'SUPERADMIN';
  if (!actorOk) reject('base', null, 'ACTOR_NOT_SUPERADMIN', 'Quien carga la apertura tiene que ser un usuario Superadmin activo.');
  if (cutoff.utc.getTime() > (input.now ?? new Date()).getTime()) reject('base', null, 'CUTOFF_IN_FUTURE', 'El corte no puede ser posterior a este momento.');

  // ── Conteo ──
  const lines: StockLine[] = [];
  let blankRows = 0;
  const stockTable = table(decodeSource(input.stockCsv));
  const codeColumn = stockTable?.columns.get('codigo'), quantityColumn = stockTable?.columns.get('cantidad');
  if (!stockTable || codeColumn === undefined || quantityColumn === undefined) reject('conteo', 1, 'STOCK_HEADER', 'Faltan las columnas `codigo` y `cantidad` en el encabezado (separador `;`).');
  else {
    const all = stockTable.rows.map(row => ({ rowNumber: row.rowNumber, code: (row.cells[codeColumn] ?? '').trim(), raw: (row.cells[quantityColumn] ?? '').trim() }));
    // Cantidad vacía = no se contó (la plantilla trae todos los productos): queda en 0 y, si Loguisoft tenía stock,
    // aparece en la lista de no contados del acta (D-103).
    const counted = all.filter(row => row.raw !== '');
    blankRows = all.length - counted.length;
    const codes = [...new Set(counted.map(row => row.code).filter(Boolean))];
    const skus = codes.length ? await tx.sku.findMany({ where: { code: { in: codes } }, select: { id: true, code: true, unit: true, tracksStock: true, active: true, deletedAt: true, sourceStock: true, product: { select: { name: true } } } }) : [];
    const skuByCode = new Map(skus.map(sku => [sku.code, sku]));
    const firstRow = new Map<string, number>();
    for (const row of counted) {
      if (!row.code) { reject('conteo', row.rowNumber, 'STOCK_CODE_MISSING', 'Fila con cantidad y sin código.'); continue; }
      const previous = firstRow.get(row.code);
      if (previous !== undefined) { reject('conteo', row.rowNumber, 'STOCK_CODE_REPEATED', `El código ${row.code} está repetido (ya está en la fila ${previous}).`); continue; }
      firstRow.set(row.code, row.rowNumber);
      const sku = skuByCode.get(row.code);
      if (!sku || sku.deletedAt) { reject('conteo', row.rowNumber, 'STOCK_CODE_UNKNOWN', `El código ${row.code} no existe.`); continue; }
      // D-145: un producto inactivo no está en la plantilla; si se contó igual, se rechaza y queda en la lista de rechazos.
      if (!sku.active) { reject('conteo', row.rowNumber, 'STOCK_PRODUCT_INACTIVE', `El producto ${row.code} (${sku.product.name}) está inactivo: no se carga en la apertura. Sacalo del conteo o reactivalo antes.`); continue; }
      if (sku.unit === 'PENDING') { reject('conteo', row.rowNumber, 'STOCK_UNIT_PENDING', `El producto ${row.code} no está clasificado (unidad o granel): clasificalo antes de la apertura.`); continue; }
      if (!sku.tracksStock) { reject('conteo', row.rowNumber, 'STOCK_NOT_TRACKED', `El producto ${row.code} no lleva stock.`); continue; }
      const parsedQuantity = countQuantity(row.raw, sku.unit);
      if ('error' in parsedQuantity) {
        const detail = parsedQuantity.error === 'UNIT_QUANTITY_FORMAT' ? `Cantidad inválida para ${row.code}: un producto por unidad se escribe en unidades enteras, sin coma ni punto (ni decimal ni de miles).`
          : parsedQuantity.error === 'BULK_QUANTITY_AMBIGUOUS' ? `Cantidad ambigua para ${row.code}: ¿kg con decimales o miles? Escribí 1,5 o 1500.`
          : sku.unit === 'UNIT' ? `Cantidad inválida para ${row.code}: va en unidades enteras, sin negativos.` : `Cantidad inválida para ${row.code}: kg con hasta 3 decimales, sin negativos.`;
        reject('conteo', row.rowNumber, parsedQuantity.error, detail);
        continue;
      }
      const quantity = parsedQuantity.quantity;
      lines.push({ rowNumber: row.rowNumber, skuId: sku.id, code: sku.code, name: sku.product.name, unit: sku.unit, quantity, sourceStock: sku.sourceStock === null ? null : new Decimal(sku.sourceStock.toString()) });
    }
    if (!counted.length) reject('conteo', null, 'STOCK_EMPTY', 'El conteo no tiene ningún producto con cantidad.');
  }
  lines.sort(byCode);
  const countedCodes = new Set(lines.map(line => line.code));
  // D-103: productos que llevan stock, con stock en Loguisoft y que no se contaron: desde la apertura arrancan en 0. Los
  // activos (el mismo filtro que la plantilla) son los que la dueña tiene que contar o confirmar en 0; los inactivos van
  // aparte, como dato.
  const withSource = await tx.sku.findMany({ where: { tracksStock: true, deletedAt: null, sourceStock: { not: null } }, select: { code: true, unit: true, active: true, sourceStock: true, product: { select: { name: true } } } });
  const uncounted = withSource.filter(sku => !countedCodes.has(sku.code) && !new Decimal(sku.sourceStock!.toString()).isZero()).sort(byCode);
  const asNotCounted = (sku: (typeof uncounted)[number]): NotCounted => ({ code: sku.code, name: sku.product.name, unit: sku.unit, sourceStock: new Decimal(sku.sourceStock!.toString()) });
  const notCounted = uncounted.filter(sku => sku.active).map(asNotCounted);
  const inactiveNotCounted = uncounted.filter(sku => !sku.active).map(asNotCounted);
  const totals = { UNIT: new Decimal(0), KG: new Decimal(0) };
  for (const line of lines) totals[line.unit] = totals[line.unit].plus(line.quantity);

  // ── Saldos de clientes ──
  const customerLines: CustomerLine[] = [], negatives: NegativeBalance[] = [];
  let zeroOmitted = 0;
  const balanceTable = table(decodeSource(input.customersCsv));
  const idColumn = balanceTable?.columns.get('loguisoft_id'), balanceColumn = balanceTable?.columns.get('saldo');
  if (!balanceTable || idColumn === undefined || balanceColumn === undefined) reject('saldos', 1, 'BALANCE_HEADER', 'Faltan las columnas `loguisoft_id` y `saldo` en el encabezado (separador `;`).');
  else {
    const parsed: { rowNumber: number; loguisoftId: string; amount: Decimal }[] = [];
    for (const row of balanceTable.rows) {
      const loguisoftId = (row.cells[idColumn] ?? '').trim(), raw = (row.cells[balanceColumn] ?? '').trim();
      if (!/^\d{1,20}$/.test(loguisoftId)) { reject('saldos', row.rowNumber, 'BALANCE_ID_INVALID', 'ID de Loguisoft vacío o inválido (solo dígitos).'); continue; }
      const balance = parseBalance(raw);
      if ('error' in balance) { reject('saldos', row.rowNumber, balance.error, balance.error === 'BALANCE_DECIMALS' ? `El saldo del ID ${loguisoftId} tiene más de 2 decimales.` : `El saldo del ID ${loguisoftId} no es un importe válido (coma o punto decimal, sin separador de miles).`); continue; }
      parsed.push({ rowNumber: row.rowNumber, loguisoftId, amount: balance.amount });
    }
    const ids = [...new Set(parsed.map(row => row.loguisoftId))];
    const refs = ids.length ? await tx.externalPersonReference.findMany({ where: { sourceSystem: 'Loguisoft', sourceId: { in: ids } }, select: { sourceId: true, person: { select: { name: true, active: true, deletedAt: true, anonymizedAt: true, customer_person: { select: { id: true, creditEnabled: true } } } } } }) : [];
    const refById = new Map(refs.map(ref => [ref.sourceId, ref.person]));
    const firstByCustomer = new Map<string, { rowNumber: number; loguisoftId: string }>();
    // Revisor Q3: el ID que no existe y los repetidos se controlan en todas las filas, también las de saldo 0 (un 0 de un
    // ID inexistente o repetido indica que el archivo no es el que se cree).
    const firstById = new Map<string, number>();
    for (const row of parsed) {
      const person = refById.get(row.loguisoftId);
      // El mismo ID dos veces, sea o no cliente (`revisor`, segunda pasada).
      const sameId = firstById.get(row.loguisoftId);
      if (sameId !== undefined) { reject('saldos', row.rowNumber, 'DUPLICATE_CUSTOMER', `El ID de Loguisoft ${row.loguisoftId} ya está en la fila ${sameId}: dejá una sola fila.`); continue; }
      firstById.set(row.loguisoftId, row.rowNumber);
      if (person?.customer_person) {
        const key = String(person.customer_person.id), first = firstByCustomer.get(key);
        // Los alias (IDs descartados en la unificación de personas) llevan al mismo cliente: dos saldos para uno no se suman solos.
        if (first) { reject('saldos', row.rowNumber, 'DUPLICATE_CUSTOMER', `Los IDs de Loguisoft ${first.loguisoftId} (fila ${first.rowNumber}) y ${row.loguisoftId} llegan al mismo cliente: dejá una sola fila.`); continue; }
        firstByCustomer.set(key, { rowNumber: row.rowNumber, loguisoftId: row.loguisoftId });
      }
      if (row.amount.isNegative()) {
        // Decisión 4: se resuelven en Loguisoft antes de la apertura; el acta los lista aparte, con el nombre para buscarlos.
        negatives.push({ rowNumber: row.rowNumber, loguisoftId: row.loguisoftId, name: !person ? null : person.anonymizedAt ? '(cliente anonimizado)' : person.name, amount: row.amount });
        continue;
      }
      if (!person) { reject('saldos', row.rowNumber, 'CUSTOMER_UNKNOWN', `El ID de Loguisoft ${row.loguisoftId} no existe en la migración de personas.`); continue; }
      if (row.amount.isZero()) { zeroOmitted++; continue; }
      if (!person.customer_person) { reject('saldos', row.rowNumber, 'NOT_A_CUSTOMER', `El ID de Loguisoft ${row.loguisoftId} no es cliente.`); continue; }
      if (person.anonymizedAt) { reject('saldos', row.rowNumber, 'CUSTOMER_ANONYMIZED', `El ID de Loguisoft ${row.loguisoftId} es un cliente anonimizado.`); continue; }
      // Revisor Q1 (conservador, a confirmar por Agus): ni personas inactivas o borradas ni el "Consumidor final" genérico.
      if (!person.active || person.deletedAt) { reject('saldos', row.rowNumber, 'CUSTOMER_INACTIVE', `El ID de Loguisoft ${row.loguisoftId} es un cliente inactivo o borrado.`); continue; }
      if (isGenericCustomerName(person.name)) { reject('saldos', row.rowNumber, 'GENERIC_CUSTOMER', `El ID de Loguisoft ${row.loguisoftId} es el cliente genérico "Consumidor final": no lleva saldo.`); continue; }
      customerLines.push({ rowNumber: row.rowNumber, loguisoftId: row.loguisoftId, customerId: person.customer_person.id, name: person.name, amount: row.amount, creditEnabled: person.customer_person.creditEnabled });
    }
  }
  customerLines.sort((a, b) => compareText(a.loguisoftId, b.loguisoftId) || a.rowNumber - b.rowNumber);
  negatives.sort((a, b) => compareText(a.loguisoftId, b.loguisoftId) || a.rowNumber - b.rowNumber);
  const total = customerLines.reduce((sum, line) => sum.plus(line.amount), new Decimal(0));

  return {
    cutoff, actorLogin: input.actorLogin, actorId: actorOk ? actor!.id : null,
    stock: { lines, notCounted, inactiveNotCounted, blankRows, totals },
    customers: { lines: customerLines, total, zeroOmitted },
    negatives, rejections: sortRejections(rejections),
  };
}

// ───────────────────────────── Acta ─────────────────────────────

export interface ActaContext { stockSha: string; customersSha: string; database: string }
const unitLabel = (unit: Unit) => unit === 'UNIT' ? 'unidad' : unit === 'KG' ? 'kg' : 'pendiente';
const qty = (value: Decimal, unit: Unit) => unit === 'UNIT' ? value.toFixed(0) : value.toFixed(3);
const money = (value: Decimal) => `$ ${value.toFixed(2)}`;
/** Sin redondear: todos los decimales significativos (el stock de Loguisoft viene con hasta 12). */
const exact = (value: Decimal) => value.toFixed();
/** Celdas de tabla markdown: sin `|` ni saltos de línea que rompan la tabla. */
const cell = (value: string) => value.replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|').trim();
const tableOf = (headers: string[], rows: string[][], empty: string) => rows.length
  ? [`| ${headers.join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`, ...rows.map(row => `| ${row.map(cell).join(' | ')} |`)].join('\n')
  : empty;

/**
 * Acta de apertura en markdown. Determinista: no lleva la hora en que se generó y todo va en orden estable, así el mismo
 * archivo y la misma base dan siempre el mismo SHA-256 (es lo que firma la dueña y lo que exige el `--apply`).
 */
export function renderActa(plan: OpeningPlan, context: ActaContext): string {
  const blocked = openingBlocked(plan);
  const { lines, notCounted, inactiveNotCounted, blankRows, totals } = plan.stock;
  const creditDisabled = plan.customers.lines.filter(l => !l.creditEnabled);
  const differences = lines.filter(line => !line.quantity.eq(line.sourceStock ?? 0));
  const out: string[] = [];
  out.push('# Acta de apertura de la convivencia (F3.7)', '');
  out.push('> Tiene nombres y saldos de clientes: se trata como una exportación de Loguisoft (CA-SEG-08). Se guarda fuera del');
  out.push('> sistema y del repositorio, y se borra a los 90 días. No se manda por chat ni por correo.', '');
  out.push('## Datos de la carga', '');
  out.push(`- Base: \`${context.database}\``);
  out.push(`- Corte (hora del local, ${OPENING_TIME_ZONE}): ${plan.cutoff.local.replace('T', ' ')}`);
  out.push(`- Corte en UTC: ${plan.cutoff.utc.toISOString()}`);
  out.push(`- Carga: \`${cell(plan.actorLogin)}\` (Superadmin)`);
  out.push(`- SHA-256 del conteo: \`${context.stockSha}\``);
  out.push(`- SHA-256 de los saldos: \`${context.customersSha}\``);
  out.push(`- Estado: ${blocked ? `**NO SE PUEDE APLICAR** (${plan.rejections.length} rechazo(s), ${plan.negatives.length} saldo(s) negativo(s))` : '**LISTA PARA APLICAR**'}`, '');

  out.push('## Stock', '');
  out.push(`- Productos contados: ${lines.length} (${lines.filter(l => l.unit === 'UNIT').length} por unidad, ${lines.filter(l => l.unit === 'KG').length} a granel; ${lines.filter(l => l.quantity.isZero()).length} con 0)`);
  out.push(`- Total por unidad: ${qty(totals.UNIT, 'UNIT')} unidades; ${qty(totals.KG, 'KG')} kg`);
  out.push(`- Filas del conteo sin cantidad (no contadas): ${blankRows}`);
  out.push(`- Productos con stock en Loguisoft que no se contaron: ${notCounted.length} activos; ${inactiveNotCounted.length} inactivos (informativo)`);
  out.push(`- Diferencias contra el stock de Loguisoft: ${differences.length}`, '');
  out.push('### Productos con stock en Loguisoft que no se contaron (D-103)', '');
  out.push('Desde la apertura arrancan en 0. La dueña los cuenta o confirma que no hay.', '');
  out.push(tableOf(['Código', 'Producto', 'Unidad', 'Stock en Loguisoft'], notCounted.map(n => [n.code, n.name, unitLabel(n.unit), exact(n.sourceStock)]), 'Ninguno.'), '');
  out.push('### Productos inactivos con stock en Loguisoft que no se contaron (informativo)', '');
  out.push('No están en la plantilla. También arrancan en 0.', '');
  out.push(tableOf(['Código', 'Producto', 'Unidad', 'Stock en Loguisoft'], inactiveNotCounted.map(n => [n.code, n.name, unitLabel(n.unit), exact(n.sourceStock)]), 'Ninguno.'), '');
  out.push('### Diferencias contra el stock de Loguisoft', '');
  out.push(tableOf(['Código', 'Producto', 'Unidad', 'Loguisoft', 'Contado', 'Diferencia'], differences.map(d => {
    const source = d.sourceStock ?? new Decimal(0);
    return [d.code, d.name, unitLabel(d.unit), d.sourceStock === null ? 'sin dato' : exact(source), qty(d.quantity, d.unit), exact(d.quantity.minus(source))];
  }), 'Ninguna.'), '');

  out.push('## Clientes', '');
  out.push(`- Clientes con saldo: ${plan.customers.lines.length}`);
  out.push(`- Total de saldos: ${money(plan.customers.total)}`);
  out.push(`- Filas con saldo 0 (no se cargan): ${plan.customers.zeroOmitted}`, '');
  out.push('Saldo positivo = el cliente debe. La dueña revisa y aprueba cada saldo (RF-MIG-01).', '');
  // `seguridad` M2: el id interno del cliente entra en el SHA (si un alias cambiara de persona, cambia el acta).
  out.push(tableOf(['ID Loguisoft', 'Cliente', 'Id interno', 'Saldo'], plan.customers.lines.map(l => [l.loguisoftId, l.name, String(l.customerId), money(l.amount)]), 'Ningún saldo para cargar.'), '');
  // D-145: sección aparte, para que la dueña marque a quién se le habilita la cuenta corriente.
  out.push('## Clientes con saldo y sin cuenta corriente habilitada', '');
  out.push('El saldo se carga igual. La dueña marca Sí o No en cada cliente. Marcarlo acá no habilita nada: la cuenta corriente se habilita después, desde la ficha del cliente.', '');
  out.push(tableOf(['ID Loguisoft', 'Cliente', 'Id interno', 'Saldo', '¿Habilitar? (Sí / No)'], creditDisabled.map(l => [l.loguisoftId, l.name, String(l.customerId), money(l.amount), '']), 'Ninguno.'), '');

  out.push('## Rechazos', '');
  out.push('Cualquier rechazo frena toda la apertura: se corrige el archivo o la base y se vuelve a generar el acta.', '');
  out.push('### Saldos negativos (resolver en Loguisoft antes de la apertura)', '');
  out.push(tableOf(['Fila', 'ID Loguisoft', 'Cliente', 'Saldo'], plan.negatives.map(n => [String(n.rowNumber), n.loguisoftId, n.name ?? '(no encontrado)', money(n.amount)]), 'Ninguno.'), '');
  out.push('### Otros rechazos', '');
  out.push(tableOf(['Archivo', 'Fila', 'Código', 'Detalle'], plan.rejections.map(r => [r.source, r.rowNumber === null ? '-' : String(r.rowNumber), r.code, r.detail]), 'Ninguno.'), '');

  out.push('## Conciliación', '');
  out.push('Se verifica al aplicar, dentro de la misma transacción; si algo no cierra, no se guarda nada.', '');
  out.push(`- Total contado = total de los movimientos de apertura = stock nuevo: ${qty(totals.UNIT, 'UNIT')} unidades y ${qty(totals.KG, 'KG')} kg.`);
  out.push('- Por producto: cada producto contado queda con lo contado y ningún otro tiene movimientos; los no contados, en 0.');
  out.push(`- Total de saldos = deuda de los clientes después de aplicar: ${money(plan.customers.total)}; cada cliente debe su saldo.`, '');

  out.push('## Anexo: detalle del conteo', '');
  out.push(tableOf(['Código', 'Id interno', 'Producto', 'Unidad', 'Contado'], lines.map(l => [l.code, String(l.skuId), l.name, unitLabel(l.unit), qty(l.quantity, l.unit)]), 'Sin productos contados.'), '');

  out.push('## Firmas', '');
  // `seguridad` B3: texto fijo; el SHA se copia a mano, así el acta no se cita a sí misma y el SHA no cambia.
  out.push('SHA-256 de esta acta (copiarlo a mano de la vista previa): ________________________________________________________________', '');
  out.push('Aprobación del conteo y de los saldos (dueña):', '');
  out.push('Firma: ______________________   Aclaración: ______________________   Fecha: ____/____/________', '');
  out.push('Carga (Superadmin):', '');
  out.push('Firma: ______________________   Aclaración: ______________________   Fecha: ____/____/________', '');
  return out.join('\n');
}

// ───────────────────────────── Resumen (stdout) ─────────────────────────────

/** Resumen sin nombres ni IDs de clientes: cantidades, totales y rechazos por código. */
export function summarizeOpening(plan: OpeningPlan) {
  const byCode: Record<string, number> = {};
  for (const r of plan.rejections) byCode[r.code] = (byCode[r.code] ?? 0) + 1;
  return {
    cutoffLocal: plan.cutoff.local, cutoffUtc: plan.cutoff.utc.toISOString(),
    stock: {
      counted: plan.stock.lines.length, countedZero: plan.stock.lines.filter(l => l.quantity.isZero()).length,
      totalUnits: plan.stock.totals.UNIT.toFixed(0), totalKg: plan.stock.totals.KG.toFixed(3),
      blankRows: plan.stock.blankRows, notCountedWithSourceStock: plan.stock.notCounted.length, inactiveNotCountedWithSourceStock: plan.stock.inactiveNotCounted.length,
      differences: plan.stock.lines.filter(l => !l.quantity.eq(l.sourceStock ?? 0)).length,
    },
    customers: { withBalance: plan.customers.lines.length, total: plan.customers.total.toFixed(2), zeroOmitted: plan.customers.zeroOmitted, withoutCreditEnabled: plan.customers.lines.filter(l => !l.creditEnabled).length },
    blocked: openingBlocked(plan),
    rejections: { total: plan.rejections.length, negativeBalances: plan.negatives.length, byCode },
  };
}

// ───────────────────────────── Vista previa y aplicación ─────────────────────────────

export interface OpeningRun extends OpeningInput { database: string }
const sourceShas = (input: OpeningInput) => ({ stockSha: sha256(input.stockCsv), customersSha: sha256(input.customersCsv) });

/** Vista previa: no escribe. Foto consistente de la base (RepeatableRead) para que el acta salga de un solo momento. */
export async function previewOpening(db: PrismaClient, input: OpeningRun, now = new Date()) {
  const shas = sourceShas(input);
  const plan = await db.$transaction(tx => prepareOpening(tx, { ...input, now }), { isolationLevel: 'RepeatableRead', maxWait: 15000, timeout: 120000 });
  const acta = renderActa(plan, { ...shas, database: input.database });
  return { plan, acta, actaSha: sha256(acta), summary: summarizeOpening(plan) };
}

export type OpeningApplyResult =
  | { status: 'applied'; actaSha: string; summary: ReturnType<typeof summarizeOpening>; reconciliation: { totalUnits: string; totalKg: string; customersTotal: string } }
  | { status: 'already-applied'; actaSha: string; summary: unknown };

/**
 * `--apply`: en una sola transacción (D-107), vuelve a calcular el acta con lo que hay en la base y aplica solo si su
 * SHA-256 es el del acta firmada (CA-MIG-03) y no tiene rechazos (CA-MIG-02, CA-MIG-06). Repetirlo con la misma acta
 * responde "ya aplicada" sin duplicar (CA-MIG-04).
 *
 * Bloqueos, en este orden: Role SUPERADMIN → User (el mismo orden que el alta de usuarios) → Customer (bloqueo
 * compartido por las claves foráneas al crear sus saldos) → Sku (`FOR UPDATE` dentro de `openStock`, por id
 * ascendente). El primero serializa dos `--apply` simultáneos: el segundo espera, ve la auditoría del primero y responde
 * "ya aplicada".
 */
export async function applyOpening(db: PrismaClient, input: OpeningRun, actaSha: string, now = new Date()): Promise<OpeningApplyResult> {
  if (!/^[a-f0-9]{64}$/.test(actaSha)) fail('ACTA_SHA_REQUIRED');
  const shas = sourceShas(input);
  const cutoff = parseCutoff(input.cutoff);
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM Role WHERE code = 'SUPERADMIN' FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM User WHERE login = ${input.actorLogin} FOR UPDATE`;

    // La repetición idempotente se detecta antes de validar: después de aplicar, la base ya tiene aperturas y el acta
    // recalculada daría "ya hay apertura" (otro SHA). Se exige que sea la misma corrida (archivos, corte y base).
    const previous = await tx.auditEvent.findFirst({ where: { action: OPENING_APPLIED_ACTION, entity: 'Opening', entityId: actaSha }, select: { changes: true } });
    if (previous) {
      const changes = (previous.changes ?? {}) as Record<string, unknown>;
      if (changes.stockSha !== shas.stockSha || changes.customersSha !== shas.customersSha || changes.cutoffUtc !== cutoff.utc.toISOString() || changes.database !== input.database) fail('ACTA_SHA_MISMATCH');
      return { status: 'already-applied' as const, actaSha, summary: changes.summary ?? null };
    }

    const plan = await prepareOpening(tx, { ...input, now });
    if (sha256(renderActa(plan, { ...shas, database: input.database })) !== actaSha) fail('ACTA_SHA_MISMATCH');
    if (openingBlocked(plan) || plan.actorId === null) fail('OPENING_REJECTED');
    const actorId = plan.actorId!;
    const key = actaSha.slice(0, 16);

    // Clientes antes que stock: el orden de bloqueos es Role → User → Customer (por las claves foráneas) → Sku.
    for (const line of plan.customers.lines) {
      const opening = await tx.customerOpening.create({ data: { customerId: line.customerId, amount: line.amount, cutoff: plan.cutoff.utc, sourceKey: `opening:${key}:customer:${line.customerId}` } });
      await tx.collectible.create({ data: { customerId: line.customerId, amount: line.amount, currency: 'ARS', openingId: opening.id } });
      await tx.auditEvent.create({ data: { actorId, action: 'customer.opening', entity: 'Customer', entityId: String(line.customerId), changes: { openingId: String(opening.id), amount: line.amount.toFixed(2), cutoffUtc: plan.cutoff.utc.toISOString(), actaSha } } });
    }

    await tx.$executeRaw`INSERT INTO Warehouse (name) VALUES (${WAREHOUSE}) ON DUPLICATE KEY UPDATE id=id`;
    const warehouse = await tx.warehouse.findUniqueOrThrow({ where: { name: WAREHOUSE } });
    // Por id ascendente, como el resto de los que bloquean varios SKU.
    for (const line of [...plan.stock.lines].sort((a, b) => a.skuId < b.skuId ? -1 : a.skuId > b.skuId ? 1 : 0)) {
      const opened = await openStock(tx, { skuId: line.skuId, quantity: line.quantity.toFixed(line.unit === 'UNIT' ? 0 : 3), cutoff: plan.cutoff.utc, sourceKey: `opening:${key}:sku:${line.skuId}`, warehouseId: warehouse.id });
      if (!opened.created) fail('OPENING_KEY_CONFLICT');
      await tx.auditEvent.create({ data: { actorId, action: 'stock.opening', entity: 'Sku', entityId: String(line.skuId), changes: { openingId: String(opened.openingId), lotId: opened.lotId === null ? null : String(opened.lotId), quantity: qty(line.quantity, line.unit), unit: line.unit, cutoffUtc: plan.cutoff.utc.toISOString(), actaSha } } });
    }

    const reconciliation = await reconcile(tx, plan);
    const summary = summarizeOpening(plan);
    await tx.auditEvent.create({ data: { actorId, action: OPENING_APPLIED_ACTION, entity: 'Opening', entityId: actaSha, changes: {
      actaSha, ...shas, database: input.database, cutoffLocal: plan.cutoff.local, cutoffUtc: plan.cutoff.utc.toISOString(),
      summary: { stock: summary.stock, customers: summary.customers }, reconciliation,
    } } });
    return { status: 'applied' as const, actaSha, summary, reconciliation };
  }, { isolationLevel: 'ReadCommitted', maxWait: 15000, timeout: 600000 });
}

/**
 * Conciliación dentro de la transacción del `--apply` (plan.md, "Conciliación"): si algo no cierra, error y rollback.
 * - stock: el único stock de la base es el de la apertura (no había movimientos, D-108): cada SKU contado queda con lo
 *   contado, ningún otro tiene movimientos, y el total de los movimientos de apertura es el total contado;
 * - clientes: la deuda de cada uno es su saldo y la suma de todos los cobrables es el total de saldos.
 */
async function reconcile(tx: Tx, plan: OpeningPlan) {
  const expected = new Map(plan.stock.lines.filter(l => l.quantity.gt(0)).map(l => [String(l.skuId), l.quantity]));
  const moved = await tx.stockMovement.groupBy({ by: ['skuId'], _sum: { quantity: true } });
  for (const row of moved) {
    const want = expected.get(String(row.skuId));
    if (!want || !new Decimal((row._sum.quantity ?? 0).toString()).eq(want)) fail('OPENING_RECONCILIATION_FAILED');
  }
  if (moved.length !== expected.size) fail('OPENING_RECONCILIATION_FAILED');
  const stock = await stockOf(tx, plan.stock.lines.map(l => ({ id: l.skuId, sourceStock: l.sourceStock })));
  for (const line of plan.stock.lines) if (!(stock.get(String(line.skuId)) ?? new Decimal(-1)).eq(line.quantity)) fail('OPENING_RECONCILIATION_FAILED');
  const openingMoves = await tx.stockMovement.aggregate({ where: { openingId: { not: null } }, _sum: { quantity: true } });
  if (!new Decimal((openingMoves._sum.quantity ?? 0).toString()).eq(plan.stock.totals.UNIT.plus(plan.stock.totals.KG))) fail('OPENING_RECONCILIATION_FAILED');

  for (const line of plan.customers.lines) if (!(await customerDebt(tx, line.customerId)).eq(line.amount)) fail('OPENING_RECONCILIATION_FAILED');
  const collectibles = await tx.collectible.aggregate({ _sum: { amount: true } });
  if (!new Decimal((collectibles._sum.amount ?? 0).toString()).eq(plan.customers.total)) fail('OPENING_RECONCILIATION_FAILED');
  return { totalUnits: plan.stock.totals.UNIT.toFixed(0), totalKg: plan.stock.totals.KG.toFixed(3), customersTotal: plan.customers.total.toFixed(2) };
}

// ───────────────────────────── Plantilla del conteo ─────────────────────────────

const csvField = (value: string) => /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

/** Aviso arriba de la planilla (Agus, D-145): a granel, `1.500` se rechaza por ambiguo. */
export const COUNT_TEMPLATE_NOTICE = '# Usá coma para los decimales: 1,5';

/** CSV de la plantilla (puro, para testearlo). Con BOM para que Excel muestre bien los acentos. */
export function countTemplateCsv(skus: { code: string; name: string; unit: Unit }[]): string {
  const rows = [...skus].sort(byCode).map(sku => [sku.code, sku.name, unitLabel(sku.unit), ''].map(csvField).join(';'));
  return `\ufeff${[COUNT_TEMPLATE_NOTICE, 'codigo;nombre;unidad;cantidad', ...rows].join('\n')}\n`;
}

/** Plantilla para la dueña: todos los productos activos que llevan stock, con la cantidad vacía. */
export async function renderCountTemplate(tx: Tx): Promise<string> {
  const skus = await tx.sku.findMany({ where: { tracksStock: true, active: true, deletedAt: null }, select: { code: true, unit: true, product: { select: { name: true } } } });
  return countTemplateCsv(skus.map(sku => ({ code: sku.code, name: sku.product.name, unit: sku.unit })));
}
