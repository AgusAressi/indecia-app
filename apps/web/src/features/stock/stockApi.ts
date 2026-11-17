import { request } from '../../api';
import type { StockControl, WriteOffReport } from './stock';

/** F2.6: lecturas de "Control de stock" y "Pérdida por mermas". Las dos piden `stock.adjust` (A y S); la vendedora recibe 403. */
export function readStockControl(signal?: AbortSignal): Promise<StockControl> {
  return request<StockControl>('/stock/control', { signal });
}
export function readWriteOffReport(month: string, signal?: AbortSignal): Promise<WriteOffReport> {
  return request<WriteOffReport>(`/stock/write-offs?${new URLSearchParams({ month })}`, { signal });
}
