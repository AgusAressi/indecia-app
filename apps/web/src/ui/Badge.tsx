import type { ReactNode } from 'react';
import './components.css';

/** Paleta pastel compartida por badges y filtros. */
export type TagColor = 'gray' | 'green' | 'blue' | 'purple' | 'red' | 'orange' | 'yellow';
/** Etiqueta visual compacta, sin comportamiento de dominio. */
export type BadgeProps = {
  /** Contenido de la etiqueta. */
  children: ReactNode;
  /** Color semántico de la paleta; gris por defecto. */
  color?: TagColor;
};

export function Badge({ color = 'gray', children }: BadgeProps) {
  return <span className={`ui-badge ui-tag-${color}`}>{children}</span>;
}
