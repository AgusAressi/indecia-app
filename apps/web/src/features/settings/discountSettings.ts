import type { AuditedChange, DiscountRule } from './discountSettingsApi';
import { NEAR_DAYS_DEFAULT, SELLER_MAX_DISCOUNT } from './discountSettingsApi';

/**
 * Armado de los cambios de la pantalla "Descuentos y parámetros". No valida reglas de negocio (lo hace el servidor):
 * solo normaliza lo que se escribe (coma decimal) y decide qué campos cambiaron.
 */
export type RuleForm = { weekdays: number[]; percent: string; minGross: string };

const normalize = (value: string) => value.trim().replace(',', '.');
/** Decimal escrito con coma o punto, sin signo, con un máximo de decimales; `null` si no es válido. */
export function decimalInput(value: string, integers: number, decimals: number): string | null {
  const normalized = normalize(value);
  return new RegExp(`^\\d{1,${integers}}(?:\\.\\d{1,${decimals}})?$`).test(normalized) ? normalized : null;
}
/** Porcentaje de 0 a 100 con hasta seis decimales (`positive`: mayor que cero). */
export function percentInput(value: string, positive: boolean): string | null {
  const parsed = decimalInput(value, 3, 6);
  if (!parsed) return null;
  const [integer = '0', fraction = ''] = parsed.split('.');
  if (Number(integer) > 100 || (Number(integer) === 100 && /[1-9]/.test(fraction))) return null;
  return positive && !/[1-9]/.test(parsed) ? null : parsed;
}
/** Misma cifra aunque cambien los ceros finales ("5" = "5.00"). */
export function sameDecimal(a: string, b: string): boolean {
  const canonical = (value: string) => { const [integer = '', fraction = ''] = value.split('.'); return `${integer.replace(/^0+(?=\d)/, '')}.${fraction.replace(/0+$/, '')}`; };
  return canonical(a) === canonical(b);
}
const sameDays = (a: number[], b: number[]) => a.length === b.length && [...a].sort().every((day, index) => day === [...b].sort()[index]);

export type RuleFormResult = { ok: true; fields: Partial<{ weekdays: number[]; percent: string; minGross: string }> } | { ok: false; error: string };
/** Valida el formato y devuelve los campos a mandar: todos en un alta, solo los que cambiaron en una edición. */
export function ruleFields(form: RuleForm, original?: DiscountRule): RuleFormResult {
  if (!form.weekdays.length) return { ok: false, error: 'Elegí al menos un día de la semana.' };
  const percent = percentInput(form.percent, true);
  if (!percent) return { ok: false, error: 'Ingresá un porcentaje mayor que cero y hasta 100, con hasta seis decimales.' };
  const minGross = form.minGross.trim() ? decimalInput(form.minGross, 12, 2) : '0';
  if (minGross === null) return { ok: false, error: 'Ingresá un monto mínimo válido, con hasta dos decimales (vacío o 0 = sin mínimo).' };
  const weekdays = [...form.weekdays].sort((a, b) => a - b);
  if (!original) return { ok: true, fields: { weekdays, percent, minGross } };
  const fields = { ...(!sameDays(weekdays, original.weekdays) ? { weekdays } : {}), ...(!sameDecimal(percent, original.percent) ? { percent } : {}), ...(!sameDecimal(minGross, original.minGross) ? { minGross } : {}) };
  return Object.keys(fields).length ? { ok: true, fields } : { ok: false, error: 'No hay cambios para guardar en la regla.' };
}

/** Cada intento lógico lleva su propia clave de idempotencia; un reintento reenvía el mismo objeto. */
export function createRuleChange(fields: Record<string, unknown>, reason: string, key: string): AuditedChange {
  return { method: 'POST', path: '/commerce/discount-rules', body: { ...fields, reason: reason.trim(), idempotencyKey: key } };
}
export function updateRuleChange(id: string, fields: Record<string, unknown>, reason: string, key: string): AuditedChange {
  return { method: 'PATCH', path: `/commerce/discount-rules/${encodeURIComponent(id)}`, body: { ...fields, reason: reason.trim(), idempotencyKey: key } };
}
export function sellerCapChange(value: string, reason: string, key: string): AuditedChange {
  return { method: 'PATCH', path: `/admin/parameters/${encodeURIComponent(SELLER_MAX_DISCOUNT)}`, body: { value, reason: reason.trim(), idempotencyKey: key } };
}
/** F2.1 (RF-VTO-03, D-86): aviso general de "vence pronto", en días enteros de 1 a 365. */
export function nearDaysChange(value: string, reason: string, key: string): AuditedChange {
  return { method: 'PATCH', path: `/admin/parameters/${encodeURIComponent(NEAR_DAYS_DEFAULT)}`, body: { value, reason: reason.trim(), idempotencyKey: key } };
}
/** Días enteros de 1 a 365, sin ceros a la izquierda; `null` si no es válido. */
export function nearDaysInput(value: string): string | null {
  const written = value.trim();
  return /^\d{1,3}$/.test(written) && Number(written) >= 1 && Number(written) <= 365 ? String(Number(written)) : null;
}
/** El umbral de vuelto (D-38) no lleva clave de idempotencia en el contrato: reenviarlo deja el mismo valor. */
export function changeWarningChange(value: string, reason: string): AuditedChange {
  return { method: 'PATCH', path: '/commerce/policy/change-warning', body: { changeWarningMultiple: value, reason: reason.trim() } };
}
