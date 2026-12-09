import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import { cx } from './cx';
import './components.css';

/** Estado del aviso: define fondo, borde e ícono (DESIGN.md · Aviso). */
export type AlertTone = 'info' | 'warning' | 'danger' | 'success';
export type AlertProps = {
  /** Estado; info por defecto. */
  tone?: AlertTone;
  /** Título corto en semibold (opcional). */
  title?: ReactNode;
  /** Texto: qué pasó y qué se puede hacer. */
  children?: ReactNode;
  /** Botones u otras acciones; en pantallas táctiles miden al menos 44 px. */
  actions?: ReactNode;
  /** true si el aviso bloquea la tarea: se anuncia con `role="alert"`. Si no, `role="status"`. Por defecto, solo `danger`. */
  blocking?: boolean;
  /** Aviso fijo que no anuncia un cambio (por ejemplo, el de la demo en la portada): `role="note"` en vez de alert/status. */
  note?: boolean;
  /** Reemplaza el ícono del estado. Siempre hay ícono: el estado nunca se comunica solo con color. */
  icon?: LucideIcon;
  className?: string;
  'aria-busy'?: boolean;
};

const icons: Record<AlertTone, LucideIcon> = { info: Info, warning: TriangleAlert, danger: CircleAlert, success: CircleCheck };

/** Aviso con ícono, título y texto; no conoce reglas de negocio. */
export function Alert({ tone = 'info', title, children, actions, blocking = tone === 'danger', note = false, icon, className, 'aria-busy': busy }: AlertProps) {
  const Icon = icon ?? icons[tone];
  return <div className={cx('ui-alert', `ui-alert-${tone}`, className)} role={note ? 'note' : blocking ? 'alert' : 'status'} aria-busy={busy || undefined}>
    <Icon className="ui-alert-icon" size={18} aria-hidden="true" />
    <div className="ui-alert-content">
      {title && <strong className="ui-alert-title">{title}</strong>}
      {children && <div className="ui-alert-text">{children}</div>}
      {actions && <div className="ui-alert-actions">{actions}</div>}
    </div>
  </div>;
}
