import { ApiError, request } from '../../api';
import type { SaleLineLot } from '../lots/lots';

export type SalesSource = 'system' | 'archive';
export type SalesFilters = { source: SalesSource; from: string; to: string; state: 'all' | 'active' | 'cancelled'; customer: string; seller: string; number: string };
export type SalesQuery = SalesFilters & { page: number; pageSize: number };
export type SaleLine = { skuId: string; name: string; unit: 'UNIT' | 'KG'; quantity: string; unitPrice: string; netAmount: string; discountAmount: string; /** F2.3: de qué lote salió cada parte (ventas del sistema). */ lots?: SaleLineLot[] };
export type SaleRow = {
  id: string; source: SalesSource; number: string; businessDate: string; createdAt?: string;
  customerName: string; sellerName: string; total: string; pending: string;
  cancelled: boolean; readOnly: boolean; hasLineDetails: boolean;
  sourceId?: string; paid?: string; customerId?: string | null; paymentCondition?: string; lines?: SaleLine[]; hasTicket?: boolean;
};
export type SalesResult = {
  sales: SaleRow[]; total: number; page: number; pageSize: number; source: SalesSource;
  /** D-52: filtros que el servidor ignoró en la búsqueda exacta por número sin período. */
  ignoredFilters?: ('customer' | 'seller' | 'state')[];
  summary: { activeCount: number; cancelledCount: number; activeTotal: string; cancelledTotal: string; pendingTotal: string };
};

export function listSales(query: SalesQuery, signal?: AbortSignal): Promise<SalesResult> {
  const params = new URLSearchParams({ source: query.source, state: query.state, page: String(query.page), pageSize: String(query.pageSize) });
  // D-44: sin período (solo con un número completo) no se mandan las fechas vacías.
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  for (const key of ['customer', 'seller', 'number'] as const) if (query[key].trim()) params.set(key, query[key].trim());
  return request<SalesResult>(`/sales?${params}`, { signal });
}

/** F1.5 (M-13): una venta pagada se anula en un paso; la respuesta trae los cobros revertidos en la misma operación. */
export type CancelSaleResult = { sale: { id: string; cancelledAt: string }; reversedPayments: { id: string; total: string; cash: string; reversedAt: string }[] };
/** El caller conserva este cuerpo sin cambios para reintentar una confirmación incierta. */
export function cancelSale(id: string, input: { reason: string; idempotencyKey: string }, csrfToken: string): Promise<CancelSaleResult> {
  if (!id) throw new ApiError(400);
  return request<CancelSaleResult>(`/sales/${encodeURIComponent(id)}/cancel`, { method: 'POST', csrfToken, body: input });
}
