import { request } from '../../api';

/**
 * F1.4 (D-5, D-40, D-43, D-38): configuración de descuentos para administración. Los permisos los controla el
 * servidor (`commerce.manage`); la vendedora recibe 403 en todas estas lecturas.
 */
export type DiscountRule = { id: string; weekdays: number[]; percent: string; minGross: string; active: boolean; updatedAt: string };
export type Parameter = { key: string; kind: string; label: string; value: string | null; updatedAt: string | null };
export const SELLER_MAX_DISCOUNT = 'sale.manualDiscount.sellerMaxPercent';
/** F2.1 (D-86): aviso general de "vence pronto" en días; vale si ni el producto ni su categoría tienen uno. */
export const NEAR_DAYS_DEFAULT = 'expiry.nearDays.default';

export function listDiscountRules(signal?: AbortSignal) { return request<{ rules: DiscountRule[] }>('/commerce/discount-rules', { signal }); }
export function listParameters(signal?: AbortSignal) { return request<{ parameters: Parameter[] }>('/admin/parameters', { signal }); }
export function readCommercePolicy(signal?: AbortSignal) { return request<{ changeWarningMultiple: string }>('/commerce/policy', { signal }); }

/** Un cambio auditado ya armado: se reenvía idéntico (misma clave) si la respuesta no llegó. */
export type AuditedChange = { method: 'POST' | 'PATCH'; path: string; body: Record<string, unknown> };
export function sendChange(change: AuditedChange, csrfToken: string) {
  return request<unknown>(change.path, { method: change.method, csrfToken, body: change.body });
}
