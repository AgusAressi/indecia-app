import type { AuditedChange } from '../settings/discountSettingsApi';

/**
 * F2.1 (RF-VTO-01, RF-VTO-03, RN-VTO-02, D-85 a D-87): presentación y armado de cambios del tipo de vencimiento y del
 * aviso de "vence pronto". No resuelve la herencia: el valor que vale (`effective`) y su origen los calcula la API; acá
 * solo se decide cómo mostrarlos y qué campos mandar.
 */
export type ExpiryType = 'SHORT' | 'NORMAL' | 'NONE';
export type ExpirySource = 'PRODUCT' | 'SUBCATEGORY' | 'CATEGORY' | 'DEFAULT';
export type ResolvedExpiry = { type: ExpiryType; nearDays: number | null; typeSource: ExpirySource; daysSource: ExpirySource | null };
export type CategoryExpiry = { id: string; name: string; parentId: string | null; expiryType: ExpiryType | null; nearExpiryDays: number | null; effective: ResolvedExpiry };
/** Lo que trae cada producto de `GET /products`: el valor que vale y la excepción propia (null = hereda). */
export type ProductExpiry = ResolvedExpiry & { productType: ExpiryType | null; productNearDays: number | null };
/** Valor propio de una fila (categoría o producto); null = hereda. */
export type OwnExpiry = { expiryType: ExpiryType | null; nearExpiryDays: number | null };

/** El servidor pide `inventory.manage` (administración y superadmin); el menú usa el mismo permiso. */
export const EXPIRY_PERMISSION = 'inventory.manage';
export const canManageExpiry = (permissions: readonly string[]) => permissions.includes(EXPIRY_PERMISSION);

export const EXPIRY_TYPE_LABELS: Record<ExpiryType, string> = { SHORT: 'Vencimiento corto', NORMAL: 'Normal', NONE: 'No vence' };
export const daysText = (days: number) => days === 1 ? '1 día' : `${days} días`;

/** Cómo se muestra un valor: si es heredado, se pinta en gris con "(hereda {origin}: {text})". */
export type Shown = { text: string; inherited: boolean; origin?: string; notApplicable?: boolean };
export function shownText(value: Shown): string {
  if (value.notApplicable || !value.inherited) return value.text;
  return `(hereda ${value.origin}: ${value.text})`;
}
const NOT_APPLICABLE: Shown = { text: 'no aplica', inherited: false, notApplicable: true };

/** `parentType` es el tipo que vale en el rubro; `parentDays`, el aviso propio del rubro (null = el rubro usa el general). */
export type CategoryRow = CategoryExpiry & { level: 'CATEGORY' | 'SUBCATEGORY'; parentName: string | null; parentType: ExpiryType | null; parentDays: number | null };

/** Rubros en orden alfabético y, debajo de cada uno, sus subrubros. Un subrubro sin su rubro en la lista va al final. */
export function categoryRows(categories: CategoryExpiry[]): CategoryRow[] {
  const byName = (a: CategoryExpiry, b: CategoryExpiry) => a.name.localeCompare(b.name, 'es-AR');
  const parents = categories.filter(category => category.parentId === null).sort(byName);
  const known = new Set(parents.map(parent => parent.id));
  const children = (id: string) => categories.filter(category => category.parentId === id).sort(byName);
  const rows: CategoryRow[] = [];
  for (const parent of parents) {
    rows.push({ ...parent, level: 'CATEGORY', parentName: null, parentType: null, parentDays: null });
    for (const child of children(parent.id)) rows.push({ ...child, level: 'SUBCATEGORY', parentName: parent.name, parentType: parent.effective.type, parentDays: parent.nearExpiryDays });
  }
  for (const orphan of categories.filter(category => category.parentId !== null && !known.has(category.parentId)).sort(byName)) rows.push({ ...orphan, level: 'SUBCATEGORY', parentName: null, parentType: null, parentDays: null });
  return rows;
}

function categoryOrigin(row: CategoryRow, source: ExpirySource | null, days: boolean): string {
  if (source === 'CATEGORY' && row.level === 'SUBCATEGORY') return row.parentName ? `del rubro ${row.parentName}` : 'del rubro';
  return days ? 'del aviso general' : 'por defecto';
}
export function categoryTypeView(row: CategoryRow): Shown {
  if (row.expiryType !== null) return { text: EXPIRY_TYPE_LABELS[row.expiryType], inherited: false };
  return { text: EXPIRY_TYPE_LABELS[row.effective.type], inherited: true, origin: categoryOrigin(row, row.effective.typeSource, false) };
}
/** Con el tipo que vale en "No vence", el aviso no aplica aunque haya días cargados (D-87). */
export function categoryDaysView(row: CategoryRow): Shown {
  if (row.effective.type === 'NONE' || row.effective.nearDays === null) return NOT_APPLICABLE;
  if (row.nearExpiryDays !== null) return { text: daysText(row.nearExpiryDays), inherited: false };
  return { text: daysText(row.effective.nearDays), inherited: true, origin: categoryOrigin(row, row.effective.daysSource, true) };
}

const productOrigins: Record<Exclude<ExpirySource, 'PRODUCT'>, { type: string; days: string }> = {
  SUBCATEGORY: { type: 'del subrubro', days: 'del subrubro' },
  CATEGORY: { type: 'del rubro', days: 'del rubro' },
  DEFAULT: { type: 'por defecto', days: 'del aviso general' },
};
export function productTypeView(expiry: ProductExpiry): Shown {
  const text = EXPIRY_TYPE_LABELS[expiry.type];
  return expiry.typeSource === 'PRODUCT' ? { text, inherited: false } : { text, inherited: true, origin: productOrigins[expiry.typeSource].type };
}
export function productDaysView(expiry: ProductExpiry): Shown {
  if (expiry.type === 'NONE' || expiry.nearDays === null) return NOT_APPLICABLE;
  const text = daysText(expiry.nearDays);
  return !expiry.daysSource || expiry.daysSource === 'PRODUCT' ? { text, inherited: false } : { text, inherited: true, origin: productOrigins[expiry.daysSource].days };
}

/** Formulario: `INHERIT` = vuelve a heredar; días vacío = hereda. */
export type ExpiryChoice = ExpiryType | 'INHERIT';
export type ExpiryForm = { type: ExpiryChoice; days: string };
export const formFrom = (own: OwnExpiry): ExpiryForm => ({ type: own.expiryType ?? 'INHERIT', days: own.nearExpiryDays === null ? '' : String(own.nearExpiryDays) });

/**
 * Si el tipo que va a valer es "No vence", los días no aplican y no se editan (D-87). `inheritedType` es el tipo que
 * heredaría la fila si elige "Hereda"; null si la pantalla no lo conoce (en ese caso se deja editar los días).
 */
export function daysApply(form: ExpiryForm, inheritedType: ExpiryType | null): boolean {
  return (form.type === 'INHERIT' ? inheritedType : form.type) !== 'NONE';
}

export type ExpiryFields = { expiryType?: ExpiryType | null; nearExpiryDays?: number | null };
export type ExpiryFieldsResult = { ok: true; fields: ExpiryFields } | { ok: false; error: string };
/**
 * Solo manda lo que cambió respecto del valor propio guardado; `null` cuando la fila vuelve a heredar. Los días se mandan
 * solo si aplican: con "No vence" el campo no se muestra y lo guardado queda como está (el servidor lo ignora).
 */
export function expiryFields(form: ExpiryForm, original: OwnExpiry, options: { typeRequired: boolean; daysApply: boolean }): ExpiryFieldsResult {
  if (form.type === 'INHERIT' && options.typeRequired) return { ok: false, error: 'El rubro necesita un tipo de vencimiento: elegí corto, normal o no vence.' };
  const fields: ExpiryFields = {};
  const type = form.type === 'INHERIT' ? null : form.type;
  if (type !== original.expiryType) fields.expiryType = type;
  if (options.daysApply) {
    const written = form.days.trim();
    let days: number | null = null;
    if (written) {
      if (!/^\d{1,3}$/.test(written) || Number(written) < 1 || Number(written) > 365) return { ok: false, error: 'Ingresá una cantidad de días entera, de 1 a 365, o dejalo vacío para heredar.' };
      days = Number(written);
    }
    if (days !== original.nearExpiryDays) fields.nearExpiryDays = days;
  }
  return Object.keys(fields).length ? { ok: true, fields } : { ok: false, error: 'No hay cambios para guardar.' };
}

/** Cada intento confirmado lleva su clave; un reintento después de un error de red reenvía el mismo objeto. */
export function categoryExpiryChange(id: string, fields: ExpiryFields, reason: string, key: string): AuditedChange {
  return { method: 'PATCH', path: `/catalog/categories/${encodeURIComponent(id)}/expiry`, body: { ...fields, reason: reason.trim(), idempotencyKey: key } };
}
export function productExpiryChange(id: string, fields: ExpiryFields, reason: string, key: string): AuditedChange {
  return { method: 'PATCH', path: `/products/${encodeURIComponent(id)}/expiry`, body: { ...fields, reason: reason.trim(), idempotencyKey: key } };
}
