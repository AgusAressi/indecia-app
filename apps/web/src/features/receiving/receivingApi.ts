import { ApiError, request } from '../../api';
import type { ReceiptView, ReceivingProduct } from './receiving';

/**
 * F2.2: lecturas de la pantalla "Recibir mercadería". Las tres piden `receipts.write` en el servidor (vendedora,
 * administración y superadmin) y no traen saldos, deudas ni, para la vendedora, costos (RN-COM-04).
 */
export function listSupplierOptions(signal?: AbortSignal) {
  return request<{ suppliers: { id: string; name: string }[] }>('/procurement/suppliers/options', { signal });
}
export function listMyReceipts(signal?: AbortSignal) {
  return request<{ receipts: ReceiptView[] }>('/procurement/receipts/mine', { signal });
}
export function searchProducts(text: string, signal?: AbortSignal) {
  return request<{ products: ReceivingProduct[]; total: number }>(`/products?${new URLSearchParams({ q: text.trim(), page: '1', pageSize: '25' })}`, { signal });
}

/**
 * Lo que escribe el lector de códigos (funciona como teclado y termina con Enter): si el texto puede ser un código de
 * barras, se busca exacto. Devuelve el producto si hay uno solo; null si no hay ninguno o si hay más de uno (entonces la
 * pantalla busca por texto y muestra la lista para elegir).
 */
export async function findByBarcode(text: string, signal?: AbortSignal): Promise<ReceivingProduct | null> {
  const code = text.trim();
  if (!code || code.length > 100 || /[\s\x00-\x1f\x7f]/u.test(code)) return null;
  try {
    const result = await request<{ products: ReceivingProduct[]; total: number }>(`/products?${new URLSearchParams({ barcode: code, page: '1', pageSize: '2' })}`, { signal });
    return result.total === 1 && result.products.length === 1 ? result.products[0]! : null;
  } catch (failure) {
    // Un código con formato que la API no acepta no es un error para quien escanea: se sigue con la búsqueda por texto.
    if (failure instanceof ApiError && failure.status === 400) return null;
    throw failure;
  }
}
