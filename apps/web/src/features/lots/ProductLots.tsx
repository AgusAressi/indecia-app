import { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, CircleCheck, CircleHelp, CircleX, Clock, PackageMinus, PackageX, RefreshCw, type LucideIcon } from 'lucide-react';
import { errorMessage } from '../../api';
import { Alert, Badge, Button, Checkbox, Modal, type TagColor } from '../../ui';
import { LOT_COLUMNS, lotRow, lotsEmptyText, visibleLots, type LotDateStatus, type LotState, type ProductLot, type StockUnit } from './lots';
import { listProductLots } from './lotsApi';
import { WriteOffForm, type WriteOffLot } from '../stock/WriteOffForm';
import { positive } from '../stock/stock';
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
  VALID: { color: 'green', icon: CircleCheck }, NEAR: { color: 'yellow', icon: Clock }, EXPIRED: { color: 'red', icon: CircleX }, UNKNOWN: { color: 'gray', icon: CircleHelp }, NOT_APPLICABLE: { color: 'gray', icon: Ban },
};
const STATE_TAGS: Record<LotState, { color: TagColor; icon: LucideIcon }> = {
  ACTIVE: { color: 'blue', icon: CircleCheck }, EXHAUSTED: { color: 'gray', icon: PackageX }, WRITTEN_OFF: { color: 'gray', icon: Ban },
};
function Tag({ color, icon: Icon, children }: { color: TagColor; icon: LucideIcon; children: string }) {
  return <Badge color={color}><span className="lots-tag"><Icon size={13} aria-hidden="true" />{children}</span></Badge>;
}

/**
 * F2.3: stock por lote de un producto, para los tres roles y sin costo (RN-COM-04, D-104).
 * F2.6: con `writeOff` (permiso `stock.writeoff`), cada lote activo con saldo tiene "Dar de baja" (RF-VTO-10). El
 * formulario se abre dentro del mismo diálogo (no se apilan dos) y, al confirmar, la lista se vuelve a leer.
 */
export function ProductLotsModal({ product, onClose, onExpired, writeOff, onStockChanged }: { product: { id: string; name: string; unit: StockUnit }; onClose: () => void; onExpired: (error: unknown) => void; writeOff?: { csrfToken: string; showCost: boolean }; onStockChanged?: () => void }) {
  const { lots, loading, error, reload } = useProductLots(product.id, onExpired);
  const [showAll, setShowAll] = useState(false);
  const [writing, setWriting] = useState<WriteOffLot | null>(null), [writeBusy, setWriteBusy] = useState(false), [notice, setNotice] = useState('');
  const lastLot = useRef<string | null>(null), noticeRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  const rows = lots ? visibleLots(lots, showAll).map(lot => lotRow(lot, product.unit)) : [];
  const hidden = lots ? lots.length - visibleLots(lots, false).length : 0;
  const writableLot = (id: string) => writeOff ? lots?.find(lot => lot.id === id && lot.state === 'ACTIVE' && positive(lot.balance)) : undefined;
  function closeWriteOff() {
    setWriting(null);
    // El foco vuelve al botón "Dar de baja" de ese lote, si sigue en la lista.
    requestAnimationFrame(() => { if (lastLot.current) document.getElementById(`lot-writeoff-${lastLot.current}`)?.focus(); });
  }
  if (writing && writeOff) return <Modal open width={860} className="lots-modal" title={`Dar de baja · ${product.name}`} preventClose={writeBusy} onClose={closeWriteOff}>
    <WriteOffForm key={writing.id} lot={writing} showCost={writeOff.showCost} csrfToken={writeOff.csrfToken} onExpired={onExpired} onBusyChange={setWriteBusy} onCancel={closeWriteOff}
      onDone={message => { setWriting(null); setNotice(message); reload(); onStockChanged?.(); }} />
  </Modal>;
  return <Modal open width={860} className="lots-modal" title={`Lotes de ${product.name}`} onClose={onClose} footer={<Button onClick={onClose}>Cerrar</Button>}>
    <p className="lots-help">El sistema descuenta solo del lote que vence primero; los lotes sin fecha salen antes. Acá se consulta, no se elige.{writeOff ? ' Si un lote está vencido o roto, dalo de baja desde su fila.' : ''}</p>
    {notice && <p className="message stock-notice" role="status" tabIndex={-1} ref={noticeRef}>{notice}</p>}
    <div className="lots-toolbar">
      <Checkbox label={`Ver también agotados y dados de baja${hidden ? ` (${hidden})` : ''}`} checked={showAll} disabled={loading || !!error} onChange={event => setShowAll(event.target.checked)} />
    </div>
    <div aria-live="polite" aria-busy={loading}>
      {loading ? <p className="lots-state" role="status">Cargando lotes…</p>
        : error ? <Alert tone="danger" title="No se pudieron cargar los lotes" actions={<Button onClick={reload}><RefreshCw size={16} aria-hidden="true" />Reintentar</Button>}><p>{error}</p></Alert>
        : rows.length === 0 ? <p className="lots-state lots-empty"><PackageX size={18} aria-hidden="true" />{lotsEmptyText(lots?.length ?? 0, showAll)}</p>
        : <div className="table-scroll lots-scroll" tabIndex={0} aria-label="Tabla de lotes">{/* P6: roles explícitos porque en el celular la tabla se muestra como tarjetas (display:block) y VoiceOver puede dejar de anunciarla como tabla. */}<table className="lots-table" role="table"><caption className="sr-only">Lotes de {product.name}</caption>
          <thead role="rowgroup"><tr role="row">{LOT_COLUMNS.map(column => <th key={column} scope="col" role="columnheader">{column}</th>)}{writeOff && <th scope="col" role="columnheader">Acción</th>}</tr></thead>
          <tbody role="rowgroup">{rows.map(row => <tr key={row.id} role="row">
            <td role="cell" data-label={LOT_COLUMNS[0]} className={row.codeKind === 'supplier' || row.codeKind === 'internal' ? 'lots-code' : 'lots-code lots-code-muted'}>{row.code}</td>
            <td role="cell" data-label={LOT_COLUMNS[1]} className="lots-nowrap">{row.expires}</td>
            <td role="cell" data-label={LOT_COLUMNS[2]} className="lots-nowrap">{row.received}</td>
            <td role="cell" data-label={LOT_COLUMNS[3]} className="lots-number">{row.balance}</td>
            <td role="cell" data-label={LOT_COLUMNS[4]}><Tag {...STATE_TAGS[row.state]}>{row.stateLabel}</Tag></td>
            <td role="cell" data-label={LOT_COLUMNS[5]}><Tag {...DATE_TAGS[row.dateStatus]}>{row.dateLabel}</Tag></td>
            {writeOff && <td role="cell" className="lots-action">{(() => {
              const lot = writableLot(row.id);
              return lot && <Button variant="danger" id={`lot-writeoff-${row.id}`} aria-label={`Dar de baja el lote ${row.code}`} onClick={() => { lastLot.current = row.id; setNotice(''); setWriting({ id: row.id, code: row.code, productName: product.name, balance: lot.balance, unit: product.unit, expires: row.expires }); }}><PackageMinus size={16} aria-hidden="true" />Dar de baja</Button>;
            })()}</td>}
          </tr>)}</tbody></table></div>}
      {lots && lots.length >= 200 && <p className="lots-cap">Se muestran los 200 lotes más nuevos.</p>}
    </div>
  </Modal>;
}
