import type { ReactNode } from 'react';

/** Encabezado común: título y descripción a la izquierda, acciones a la derecha. */
export type ModuleHeaderProps = {
  /** Nombre del módulo. */
  title: string;
  /** Descripción breve de su función. */
  description: string;
  /** Acciones permitidas para la sesión actual. */
  actions?: ReactNode;
};

export function ModuleHeader({ title, description, actions }: ModuleHeaderProps) {
  return <header className="ui-module-header"><div><h1>{title}</h1><p>{description}</p></div>{actions && <div className="ui-module-actions">{actions}</div>}</header>;
}
