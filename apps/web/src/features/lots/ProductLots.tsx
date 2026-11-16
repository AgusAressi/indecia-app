import { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, CircleCheck, CircleHelp, CircleX, Clock, PackageX, RefreshCw, type LucideIcon } from 'lucide-react';
import { errorMessage } from '../../api';
import { Alert, Badge, Button, Checkbox, Modal, type TagColor } from '../../ui';
import { LOT_COLUMNS, lotRow, lotsEmptyText, visibleLots, type LotDateStatus, type LotState, type ProductLot, type StockUnit } from './lots';
import { listProductLots } from './lotsApi';
import './lots.css';

/** Lectura cancelable de los lotes de un producto; `reload` sirve para el reintento del error. */
function useProductLots(productId: string, onExpired: (error: unknown) => void) {
  const [lots, setLots] = useState<ProductLot[] | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [refresh, setRefresh] = useState(0);
  const expired = useRef(onExpired);
  expired.current = onExpired;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setLots(null);
    void listProductLots(productId, controller.signal).then(result => {
      if (!controller.signal.aborted) setLots(result.lots);
    }).catch(failure => {
      if (!controller.signal.aborted) { expired.current(failure); setError(errorMessage(failure)); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [productId, refresh]);
  const reload = useCallback(() => setRefresh(value => value + 1), []);
  return { lots, loading, error, reload };
}

// Ícono y texto siempre juntos: el estado no se comunica solo con color (DESIGN.md §7).
const DATE_TAGS: Record<LotDateStatus, { color: TagColor; icon: LucideIcon }> = {
  VALID: { color: 'green', icon: CircleCheck }, NEAR: { color: 'yellow', icon: Clock }, EXPIRED: { color: 'red', icon: CircleX }, UNKNOWN: { color: 'gray', icon: CircleHelp },
};
const STATE_TAGS: Record<LotState, { color: TagColor; icon: LucideIcon }> = {
  ACTIVE: { color: 'blue', icon: CircleCheck }, EXHAUSTED: { color: 'gray', icon: PackageX }, WRITTEN_OFF: { color: 'gray', icon: Ban },
};
function Tag({ color, icon: Icon, children }: { color: TagColor; icon: LucideIcon; children: string }) {
  return <Badge color={color}><span className="lots-tag"><Icon size={13} aria-hidden="true" />{children}</span></Badge>;
}

/** F2.3: stock por lote de un producto, para los tres roles y sin costo (RN-COM-04, D-104). Solo lectura. */
export function ProductLotsModal({ product, onClose, onExpired }: { product: { id: string; name: string; unit: StockUnit }; onClose: () => void; onExpired: (error: unknown) => void }) {
  const { lots, loading, error, reload } = useProductLots(product.id, onExpired);
  const [showAll, setShowAll] = useState(false);
  const rows = lots ? visibleLots(lots, showAll).map(lot => lotRow(lot, product.unit)) : [];
  const hidden = lots ? lots.length - visibleLots(lots, false).length : 0;
  return <Modal open width={860} className="lots-modal" title={`Lotes de ${product.name}`} onClose={onClose} footer={<Button onClick={onClose}>Cerrar</Button>}>
    <p className="lots-help">El sistema descuenta solo del lote que vence primero; los lotes sin fecha salen antes. Acá se consulta, no se elige.</p>
    <div className="lots-toolbar">
      <Checkbox label={`Ver también agotados y dados de baja${hidden ? ` (${hidden})` : ''}`} checked={showAll} disabled={loading || !!error} onChange={event => setShowAll(event.target.checked)} />
    </div>
    <div aria-live="polite" aria-busy={loading}>
      {loading ? <p className="lots-state" role="status">Cargando lotes…</p>
        : error ? <Alert tone="danger" title="No se pudieron cargar los lotes" actions={<Button onClick={reload}><RefreshCw size={16} aria-hidden="true" />Reintentar</Button>}><p>{error}</p></Alert>
        : rows.length === 0 ? <p className="lots-state lots-empty"><PackageX size={18} aria-hidden="true" />{lotsEmptyText(lots?.length ?? 0, showAll)}</p>
        : <div className="table-scroll lots-scroll" tabIndex={0} aria-label="Tabla de lotes, se desplaza horizontalmente"><table className="lots-table"><caption className="sr-only">Lotes de {product.name}</caption>
          <thead><tr>{LOT_COLUMNS.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}>
            <td className={row.codeKind === 'supplier' || row.codeKind === 'internal' ? 'lots-code' : 'lots-code lots-code-muted'}>{row.code}</td>
            <td className="lots-nowrap">{row.expires}</td>
            <td className="lots-nowrap">{row.received}</td>
            <td className="lots-number">{row.balance}</td>
            <td><Tag {...STATE_TAGS[row.state]}>{row.stateLabel}</Tag></td>
            <td><Tag {...DATE_TAGS[row.dateStatus]}>{row.dateLabel}</Tag></td>
          </tr>)}</tbody></table></div>}
      {lots && lots.length >= 200 && <p className="lots-cap">Se muestran los 200 lotes más nuevos.</p>}
    </div>
  </Modal>;
}
