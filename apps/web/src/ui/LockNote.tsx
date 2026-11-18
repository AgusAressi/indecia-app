import type { ReactNode } from 'react';
import { LockKeyhole } from 'lucide-react';
import './components.css';

/**
 * Bloqueo por rol (DESIGN.md §5): franja surface-3 con candado, por ejemplo "Solo la administración puede…".
 * Es solo aviso: el permiso lo controla el servidor (RNF-04) y la pantalla decide cuándo mostrarlo.
 */
export type LockNoteProps = {
  /** Qué no se puede hacer y quién sí puede. */
  children: ReactNode;
};

export function LockNote({ children }: LockNoteProps) {
  return <p className="ui-lock-note"><LockKeyhole size={16} strokeWidth={1.8} aria-hidden="true" /><span>{children}</span></p>;
}
