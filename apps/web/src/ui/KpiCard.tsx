import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { cx } from './cx';
import './components.css';

/**
 * Tarjeta de número (DESIGN.md §5): ícono en círculo, botón circular para ir al detalle, etiqueta, monto y detalle.
 * `hero` es la destacada (degradé ink → ink-2): una sola por grupo. No calcula ni formatea: la pantalla pasa el valor
 * ya formateado y decide si el rol puede verlo (RN-COM-04: la vendedora no recibe números del local).
 */
export type KpiCardProps = {
  /** Qué mide, por ejemplo "Ventas de hoy". */
  label: string;
  /** Valor ya formateado, por ejemplo "$ 386.400". */
  value: string;
  /** Una línea de detalle, por ejemplo "41 ventas". */
  detail?: string;
  /** Ícono del círculo de arriba. */
  icon?: LucideIcon;
  /** `hero`: la tarjeta destacada del grupo. */
  variant?: 'default' | 'hero';
  /** Abre el detalle. Sin esta prop no se muestra el botón. */
  onOpen?: () => void;
  /** Nombre accesible del botón; por defecto, "Ver detalle de" + la etiqueta. */
  openLabel?: string;
};

export function KpiCard({ label, value, detail, icon: Icon, variant = 'default', onOpen, openLabel }: KpiCardProps) {
  return <div className={cx('ui-kpi', variant === 'hero' && 'ui-kpi-hero')}>
    {(Icon || onOpen) && <div className="ui-kpi-top">
      {Icon ? <span className="ui-kpi-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.8} /></span> : <span />}
      {onOpen && <button type="button" className="ui-kpi-open" aria-label={openLabel ?? `Ver detalle de ${label.toLocaleLowerCase('es-AR')}`} onClick={onOpen}><ArrowUpRight size={16} strokeWidth={1.8} aria-hidden="true" /></button>}
    </div>}
    <span className="ui-kpi-label">{label}</span>
    <strong className="ui-kpi-value">{value}</strong>
    {detail && <span className="ui-kpi-detail">{detail}</span>}
  </div>;
}
