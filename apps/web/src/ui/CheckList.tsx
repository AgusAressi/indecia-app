import { cx } from './cx';
import './components.css';

/** Renglón de la lista para tildar. */
export type CheckListItem = {
  id: string;
  /** Qué hay que hacer o pedir. */
  title: string;
  /** Una línea de detalle. */
  detail?: string;
  /** A la derecha, por ejemplo la cantidad. */
  trailing?: string;
  /** Tildado: se muestra tachado. */
  checked: boolean;
  disabled?: boolean;
};

/**
 * Lista para tildar (DESIGN.md §5): casilla de 20 px, título, detalle y cantidad a la derecha; tachado al tildar.
 * Controlada por el padre: no guarda qué está tildado ni confirma nada; `onToggle` solo avisa.
 */
export type CheckListProps = {
  /** Nombre de la lista para el lector de pantalla. */
  label: string;
  items: readonly CheckListItem[];
  /** Pide al padre tildar o destildar un renglón. */
  onToggle: (id: string, checked: boolean) => void;
  className?: string;
};

export function CheckList({ label, items, onToggle, className }: CheckListProps) {
  return <ul role="list" className={cx('ui-checklist', className)} aria-label={label}>
    {items.map(item => <li key={item.id} className="ui-checklist-row" data-checked={item.checked}>
      <label className="ui-checklist-label">
        <input type="checkbox" className="ui-checklist-box" checked={item.checked} disabled={item.disabled} onChange={event => onToggle(item.id, event.target.checked)} />
        <span className="ui-checklist-text"><span className="ui-checklist-title">{item.title}</span>{item.detail && <span className="ui-checklist-detail">{item.detail}</span>}</span>
        {item.trailing && <span className="ui-checklist-trailing">{item.trailing}</span>}
      </label>
    </li>)}
  </ul>;
}
