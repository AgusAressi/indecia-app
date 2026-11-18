import type { ReactNode } from 'react';
import { Leaf, type LucideIcon } from 'lucide-react';
import './components.css';

/**
 * Estado vacío (DESIGN.md §5 y §7): ícono verde de 28 px, título y una línea de qué va a aparecer y cuándo. Va dentro
 * de la tarjeta o la lista: nunca una pantalla en blanco. Para "Sin acceso", la pantalla pasa el ícono del candado.
 */
export type EmptyStateProps = {
  /** Qué falta, por ejemplo "No hay tareas pendientes". */
  title: string;
  /** Qué va a aparecer y cuándo. */
  children?: ReactNode;
  /** Ícono; por defecto, una hoja. */
  icon?: LucideIcon;
};

export function EmptyState({ title, children, icon: Icon = Leaf }: EmptyStateProps) {
  return <div className="ui-empty-state">
    <Icon size={28} strokeWidth={1.6} aria-hidden="true" />
    <strong className="ui-empty-state-title">{title}</strong>
    {children && <p className="ui-empty-state-text">{children}</p>}
  </div>;
}
