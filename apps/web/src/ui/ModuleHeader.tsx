import type { ReactNode } from 'react';

/** Encabezado de módulo (DESIGN.md §4): antetítulo, título y descripción a la izquierda; metadato y acciones a la derecha. */
export type ModuleHeaderProps = {
  /** Nombre del módulo. */
  title: string;
  /** Descripción breve de su función. */
  description?: string;
  /** Antetítulo en verde, en oración (por ejemplo, "Lo que pasa hoy en el local"). */
  eyebrow?: string;
  /** Metadato a la derecha, junto a las acciones (por ejemplo, la fecha y el turno). */
  meta?: ReactNode;
  /** Ruta arriba del título, solo en pantallas de detalle. La pantalla arma los enlaces; la página actual va como texto, sin enlace. */
  breadcrumb?: ReactNode;
  /** Acciones permitidas para la sesión actual. */
  actions?: ReactNode;
};

export function ModuleHeader({ title, description, eyebrow, meta, breadcrumb, actions }: ModuleHeaderProps) {
  return <header className="ui-module-header">
    {breadcrumb && <nav className="ui-module-breadcrumb" aria-label="Ruta">{breadcrumb}</nav>}
    <div className="ui-module-heading">
      {eyebrow && <p className="ui-module-eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {description && <p className="ui-module-description">{description}</p>}
    </div>
    {(meta || actions) && <div className="ui-module-side">
      {meta && <span className="ui-module-meta">{meta}</span>}
      {actions && <div className="ui-module-actions">{actions}</div>}
    </div>}
  </header>;
}
