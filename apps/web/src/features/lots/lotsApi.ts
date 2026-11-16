import { ApiError, request } from '../../api';
import type { ProductLot } from './lots';

/** F2.3: stock por lote de un producto (todos los roles, `inventory.read`). Hasta 200 lotes, los más nuevos primero. */
export function listProductLots(productId: string, signal?: AbortSignal): Promise<{ lots: ProductLot[] }> {
  if (!productId) throw new ApiError(400);
  return request<{ lots: ProductLot[] }>(`/products/${encodeURIComponent(productId)}/lots`, { signal });
}
