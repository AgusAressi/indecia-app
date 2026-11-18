import { useId } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cx } from './cx';
import './components.css';

/** Tono del ícono, con los colores de estado de DESIGN.md §3.1. */
export type AttentionTone = 'warning' | 'danger' | 'info' | 'pending' | 'success' | 'neutral';
/** Pendiente del día. */
export type AttentionItem = {
  id: string;
  title: string;
  /** Una línea: qué pasa y qué hacer. */
  detail?: string;
  icon: LucideIcon;
  tone: AttentionTone;
  /** Lleva a su pantalla. Sin esto, el renglón no es un botón. */
  onOpen?: () => void;
};

/**
 * Bloque "Qué pide atención" (DESIGN.md §5): degradé ink → ink-2 con antetítulo, título y la cantidad; adentro, una
 * lista blanca donde cada pendiente lleva a su pantalla. No arma los pendientes ni decide quién ve cuáles: la pantalla
 * pasa los que ese rol puede ver (por ejemplo, la vendedora no ve precios a confirmar).
 */
export type AttentionListProps = {
  /** Por ejemplo "Hoy · revisión de las 06:00". */
  eyebrow?: string;
  title?: string;
  items: readonly AttentionItem[];
  /** Texto de la píldora; por defecto, la cantidad de renglones ("3 pendientes" o "todo al día"). */
  countLabel?: string;
  /** Texto de la lista vacía. */
  emptyText?: string;
  /** "Ver todas las tareas". Sin esto, no hay pie. */
  onViewAll?: () => void;
  viewAllLabel?: string;
  className?: string;
};

export function AttentionList({ eyebrow, title = 'Qué pide atención', items, countLabel, emptyText = 'No hay nada pendiente por ahora.', onViewAll, viewAllLabel = 'Ver todas las tareas', className }: AttentionListProps) {
  const titleId = useId();
  const count = countLabel ?? (items.length ? `${items.length} ${items.length === 1 ? 'pendiente' : 'pendientes'}` : 'todo al día');
  return <section className={cx('ui-attention', className)} aria-labelledby={titleId}>
    <div className="ui-attention-header">
      <div>{eyebrow && <p className="ui-attention-eyebrow">{eyebrow}</p>}<h2 id={titleId} className="ui-attention-title">{title}</h2></div>
      <span className="ui-attention-count">{count}</span>
    </div>
    <div className="ui-attention-list">
      {items.length ? <ul role="list">{items.map(item => {
        const content = <><span className="ui-attention-icon" data-tone={item.tone} aria-hidden="true"><item.icon size={16} strokeWidth={1.8} /></span>
          <span className="ui-attention-text"><span className="ui-attention-item-title">{item.title}</span>{item.detail && <span className="ui-attention-detail">{item.detail}</span>}</span>
          {item.onOpen && <ChevronRight className="ui-attention-chevron" size={16} strokeWidth={1.8} aria-hidden="true" />}</>;
        return <li key={item.id}>{item.onOpen
          ? <button type="button" className="ui-attention-item" onClick={item.onOpen}>{content}</button>
          : <div className="ui-attention-item">{content}</div>}</li>;
      })}</ul> : <p className="ui-attention-empty">{emptyText}</p>}
    </div>
    {onViewAll && <div className="ui-attention-footer"><button type="button" onClick={onViewAll}>{viewAllLabel}</button></div>}
  </section>;
}
