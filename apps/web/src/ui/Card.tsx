import { useId, type ReactNode } from 'react';
import { cx } from './cx';
import './components.css';

/** Tarjeta (DESIGN.md §5): superficie blanca, borde, radio xl, sombra suave, relleno 18 × 20 y título 15/600. */
export type CardProps = {
  /** Título visible. */
  title?: string;
  /** Nivel del título según dónde va la tarjeta: 2 debajo del h1 del módulo, 3 dentro de una sección con h2. */
  headingLevel?: 2 | 3;
  /** `section` la anuncia como región (con su título como nombre). Por defecto `div`, para no llenar de regiones una pantalla con muchas tarjetas. */
  as?: 'div' | 'section';
  /** Una línea debajo del título. */
  description?: string;
  /** Acciones a la derecha del título, ya filtradas por permisos por la pantalla. */
  actions?: ReactNode;
  /** Contenido. */
  children?: ReactNode;
  /** Clase extra para la disposición de la pantalla. */
  className?: string;
};

export function Card({ title, headingLevel = 2, as: Element = 'div', description, actions, children, className }: CardProps) {
  const titleId = useId();
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  return <Element className={cx('ui-card', className)} aria-labelledby={Element === 'section' && title ? titleId : undefined}>
    {(title || description || actions) && <div className="ui-card-header">
      <div className="ui-card-heading">{title && <Heading id={titleId} className="ui-card-title">{title}</Heading>}{description && <p className="ui-card-description">{description}</p>}</div>
      {actions && <div className="ui-card-actions">{actions}</div>}
    </div>}
    {children}
  </Element>;
}
