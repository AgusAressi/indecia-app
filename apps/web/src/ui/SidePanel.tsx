import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from './Button';
import { OverlayHostContext } from './overlayContext';
import './components.css';
import { cx } from './cx';

/** Panel modal controlado con foco atrapado y restauración al cerrar. */
export type SidePanelProps = {
  /** Visibilidad controlada por el contenedor. */
  open: boolean;
  /** Solicita cerrar; el padre actualiza open. */
  onClose: () => void;
  /** Título accesible del diálogo. */
  title: string;
  /** Descripción opcional del diálogo. */
  description?: string;
  /** Borde de entrada; derecho por defecto. */
  side?: 'right' | 'left';
  /** Ancho en px; 500 por defecto y 100% en mobile. */
  width?: number;
  /** Impide cerrar con Esc, overlay o botón mientras hay una operación. */
  preventClose?: boolean;
  /** Contenido desplazable del panel. */
  children: ReactNode;
  /** Acciones fijas al pie. */
  footer?: ReactNode;
  /** Presentación centrada para formularios; panel lateral por defecto. */
  presentation?: 'panel' | 'modal';
  /** Clase opcional del contenedor del diálogo. */
  className?: string;
};

const focusableSelector = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';
function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(focusableSelector)).filter(element => element.tabIndex >= 0 && element.getClientRects().length > 0 && !element.closest('[inert]'));
}

export function SidePanel({ open, onClose, title, description, side = 'right', width = 500, preventClose = false, children, footer, presentation = 'panel', className }: SidePanelProps) {
  const titleId = useId();
  const descriptionId = useId();
  const shell = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const callbacks = useRef({ onClose, preventClose });
  callbacks.current = { onClose, preventClose };
  const [present, setPresent] = useState(open);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (open) {
      setPresent(true);
      return;
    }
    setEntered(false);
    const timeout = window.setTimeout(() => setPresent(false), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300);
    return () => window.clearTimeout(timeout);
  }, [open]);

  useEffect(() => {
    if (!open || !present || !shell.current || !panel.current) return;
    const host = shell.current;
    const dialog = panel.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const inertRoots = Array.from(document.querySelectorAll<HTMLElement>('#root > *'));
    const previousInert = inertRoots.map(element => element.inert);
    inertRoots.forEach(element => { element.inert = true; });
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => {
      setEntered(true);
      const field = focusables(dialog).find(element => element.matches('input,select,textarea'));
      (field ?? focusables(dialog)[0] ?? dialog).focus();
    });
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!callbacks.current.preventClose) callbacks.current.onClose();
      }
      if (event.key === 'Tab') {
        const items = focusables(host);
        const first = items[0];
        const last = items[items.length - 1];
        if (!first) { event.preventDefault(); dialog.focus(); }
        else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    function containFocus(event: FocusEvent) {
      if (event.target instanceof Node && !host.contains(event.target)) (focusables(dialog)[0] ?? dialog).focus();
    }
    window.addEventListener('keydown', keydown);
    document.addEventListener('focusin', containFocus);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', keydown);
      document.removeEventListener('focusin', containFocus);
      document.body.style.overflow = previousOverflow;
      inertRoots.forEach((element, index) => { element.inert = previousInert[index]; });
      if (opener?.isConnected) opener.focus();
    };
  }, [open, present]);

  if (!present) return null;
  return createPortal(<OverlayHostContext.Provider value={shell}>
    <div ref={shell} className="ui-panel-shell" data-presentation={presentation} data-open={entered && open} inert={!open}>
      <div className="ui-panel-overlay" aria-hidden="true" onClick={() => { if (!callbacks.current.preventClose) callbacks.current.onClose(); }} />
      <section ref={panel} className={cx('ui-panel', className)} data-side={side} style={{ '--ui-panel-width': `${width}px` } as CSSProperties} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} tabIndex={-1}>
        <header className="ui-panel-header"><div><h2 id={titleId} className="ui-panel-title">{title}</h2>{description && <p id={descriptionId} className="ui-panel-description">{description}</p>}</div>
          <Button variant="tertiary" aria-label={presentation === 'modal' ? 'Cerrar modal' : 'Cerrar panel'} disabled={preventClose} onClick={onClose}><X size={16} strokeWidth={1.6} aria-hidden="true" /></Button>
        </header>
        <div className="ui-panel-body">{children}</div>
        {footer && <footer className="ui-panel-footer">{footer}</footer>}
      </section>
    </div>
  </OverlayHostContext.Provider>, document.body);
}
