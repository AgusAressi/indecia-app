import { request } from '../../api';
import type { CategoryExpiry } from './expiry';

/** F2.1: rubros y subrubros con su vencimiento. El servidor pide `inventory.manage`; la vendedora recibe 403. */
export function listCategoryExpiry(signal?: AbortSignal) {
  return request<{ categories: CategoryExpiry[]; generalNearDays: number }>('/catalog/categories', { signal });
}
