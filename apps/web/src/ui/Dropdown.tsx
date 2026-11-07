import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, type LucideIcon } from 'lucide-react';
import { Badge, type TagColor } from './Badge';
import { Button } from './Button';
import { OverlayHostContext } from './overlayContext';
import './components.css';

/** Acción o separador de un menú visual, sin conocimiento del dominio. */
export type DropdownItem =
  | {
    /** Tipo de entrada; item por defecto. */
    kind?: 'item';
    /** Identificador estable de la acción. */
    id: string;
    /** Texto accesible de la acción. */
    label: string;
    /** Ícono decorativo opcional. */
    icon?: LucideIcon;
    /** Callback ejecutado al seleccionar. */
    onSelect: () => void;
    /** Impide seleccionar y omite la entrada al navegar con flechas. */
    disabled?: boolean;
    /** Marca una acción destructiva con texto rojo. */
    danger?: boolean;
  }
  | { /** Separador no enfocable. */ kind: 'separator'; /** Identificador estable. */ id: string };

/** Props que el render del trigger debe aplicar a su botón nativo. */
export type DropdownTriggerProps = {
  /** Referencia para posicionar el portal y restaurar el foco. */
  ref: Ref<HTMLButtonElement>;
  /** Evita que el trigger envíe un formulario. */
  type: 'button';
  /** Tipo de popup controlado. */
  'aria-haspopup': 'menu' | 'listbox';
  /** Estado abierto/cerrado. */
  'aria-expanded': boolean;
  /** ID del popup cuando está abierto. */
  'aria-controls': string | undefined;
  /** Alterna la visibilidad del popup. */
  onClick: () => void;
  /** Maneja las teclas de apertura del popup. */
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

/** Menú de acciones con portal, posición adaptable y navegación por teclado. */
export type DropdownProps = {
  /** Render de un botón al que se aplican todas las props recibidas. */
  trigger: (props: DropdownTriggerProps) => ReactNode;
  /** Acciones y separadores del menú. */
  items: DropdownItem[];
  /** Alineación respecto del trigger; end por defecto. */
  align?: 'start' | 'end';
  /** Etiqueta accesible del menú. */
  label: string;
};

type PopupEntry = {
  id: string;
  label?: string;
  icon?: LucideIcon;
  separator?: boolean;
  disabled?: boolean;
  danger?: boolean;
  selected?: boolean;
  color?: TagColor;
  onSelect?: () => void;
};
type PopupProps = {
  trigger: DropdownProps['trigger'];
  entries: PopupEntry[];
  align: 'start' | 'end';
  label: string;
  role: 'menu' | 'listbox';
};

function Popup({ trigger, entries, align, label, role }: PopupProps) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const overlayHost = useContext(OverlayHostContext);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const positioned = position !== null;
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  function close(restoreFocus = false) {
    setOpen(false);
    setPosition(null);
    if (restoreFocus) button.current?.focus();
  }
  function enabledItems() {
    return Array.from(menu.current?.querySelectorAll<HTMLElement>('[data-ui-menu-item]:not([aria-disabled="true"])') ?? []);
  }
  function focusItem(item: HTMLElement | undefined) {
    if (item) { setActiveId(item.id); item.focus(); }
  }

  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      if (!button.current || !menu.current) return;
      if (!button.current.isConnected || button.current.getClientRects().length === 0 || button.current.disabled) {
        setOpen(false); setPosition(null); return;
      }
      const anchor = button.current.getBoundingClientRect();
      const popup = menu.current.getBoundingClientRect();
      const below = Math.max(0, window.innerHeight - anchor.bottom - 12);
      const above = Math.max(0, anchor.top - 12);
      const height = Math.min(menu.current.scrollHeight, window.innerHeight - 16);
      const upwards = below < height && above > below;
      const maxHeight = upwards ? above : below;
      const top = upwards ? anchor.top - Math.min(height, maxHeight) - 4 : anchor.bottom + 4;
      const left = Math.max(8, Math.min(align === 'end' ? anchor.right - popup.width : anchor.left, window.innerWidth - popup.width - 8));
      setPosition({ left, top: Math.max(8, top), maxHeight });
    }
    place();
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open || !positioned) return;
    focusItem(enabledItems()[0]);
    if (enabledItems().length === 0) menu.current?.focus();
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target) && !button.current?.contains(event.target)) {
        setOpen(false); setPosition(null);
      }
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, positioned]);

  function triggerKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (['Enter', ' ', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      if (open) focusItem(enabledItems()[0]);
      else setOpen(true);
    }
    if (event.key === 'Escape' && open) { event.preventDefault(); close(true); }
  }
  function menuKey(event: KeyboardEvent<HTMLDivElement>) {
    const items = enabledItems();
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      focusItem(items[(index + step + items.length) % items.length]);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault(); focusItem(event.key === 'Home' ? items[0] : items[items.length - 1]);
    } else if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); close(true);
    } else if (event.key === 'Tab') {
      // Volver al trigger antes de la navegación nativa conserva el orden del documento.
      close(true);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const selected = entriesRef.current.find(entry => `${id}-${entry.id}` === document.activeElement?.id);
      if (selected && !selected.disabled && !selected.separator) {
        close(true); selected.onSelect?.();
      }
    }
  }

  return <>
    {trigger({ ref: button, type: 'button', 'aria-haspopup': role, 'aria-expanded': open, 'aria-controls': open ? id : undefined, onClick: () => { if (open) close(); else setOpen(true); }, onKeyDown: triggerKey })}
    {open && createPortal(<div id={id} ref={menu} className="ui-popup" role={role} aria-label={label} tabIndex={-1} onKeyDown={menuKey} style={{ left: position?.left ?? 0, top: position?.top ?? 0, maxHeight: position?.maxHeight ?? 'calc(100vh - 16px)', visibility: position ? 'visible' : 'hidden' }}>
      {entries.map(entry => entry.separator
        ? <div key={entry.id} role="separator" className="ui-menu-separator" />
        : <div key={entry.id} id={`${id}-${entry.id}`} data-ui-menu-item role={role === 'menu' ? 'menuitem' : 'option'} aria-disabled={entry.disabled || undefined} aria-selected={role === 'listbox' ? entry.selected === true : undefined} tabIndex={activeId === `${id}-${entry.id}` ? 0 : -1} className="ui-menu-item" data-danger={entry.danger} onFocus={() => setActiveId(`${id}-${entry.id}`)} onClick={() => { if (!entry.disabled) { close(true); entry.onSelect?.(); } }}>
          {entry.icon && <entry.icon size={16} strokeWidth={1.6} aria-hidden="true" />}
          {entry.color ? <Badge color={entry.color}>{entry.label}</Badge> : <span>{entry.label}</span>}
          {entry.selected && <Check size={14} strokeWidth={1.6} className="ui-menu-check" aria-hidden="true" />}
        </div>)}
    </div>, overlayHost?.current ?? document.body)}
  </>;
}

export function Dropdown({ trigger, items, align = 'end', label }: DropdownProps) {
  return <Popup trigger={trigger} entries={items.map(item => item.kind === 'separator' ? { id: item.id, separator: true } : item)} align={align} label={label} role="menu" />;
}

/** Filtro controlado de selección simple; null representa ausencia de filtro. */
export type SelectDropdownProps<V extends string> = {
  /** Etiqueta visible y accesible del filtro. */
  label: string;
  /** Valor seleccionado o null. */
  value: V | null;
  /** Opciones disponibles con ícono o badge opcionales. */
  options: { value: V; label: string; icon?: LucideIcon; color?: TagColor }[];
  /** Notifica la selección al padre. */
  onChange: (value: V | null) => void;
  /** Texto cuando no hay selección. */
  placeholder: string;
  /** Incluye una opción para volver a null; false por defecto. */
  clearable?: boolean;
  /** Deshabilita el filtro, por ejemplo durante una operación. */
  disabled?: boolean;
};

export function SelectDropdown<V extends string>({ label, value, options, onChange, placeholder, clearable = false, disabled = false }: SelectDropdownProps<V>) {
  const selected = options.find(option => option.value === value);
  const entries: PopupEntry[] = options.map((option, index) => ({ id: `option-${index}`, label: option.label, icon: option.icon, color: option.color, selected: option.value === value, onSelect: () => onChange(option.value) }));
  if (clearable) entries.unshift({ id: 'clear', label: placeholder, selected: value === null, onSelect: () => onChange(null) });
  return <Popup role="listbox" label={label} align="start" entries={entries} trigger={props => <Button {...props} disabled={disabled} aria-label={`${label}: ${selected?.label ?? placeholder}`}>
    <span className="ui-select-label">{label}</span>{selected?.icon && <selected.icon size={16} strokeWidth={1.6} aria-hidden="true" />}
    {selected?.color ? <Badge color={selected.color}>{selected.label}</Badge> : <span>{selected?.label ?? placeholder}</span>}
    <ChevronDown size={14} strokeWidth={1.6} aria-hidden="true" />
  </Button>} />;
}
