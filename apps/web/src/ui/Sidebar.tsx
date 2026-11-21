import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Menu, PanelLeftClose, PanelLeftOpen, type LucideIcon } from 'lucide-react';
import { Button } from './Button';
import { Dropdown, type DropdownItem } from './Dropdown';
import { SidePanel } from './SidePanel';
import { revealScrollTop } from './sidebarScroll';
import './components.css';

/** Entrada de navegación; el padre decide permisos y destino. */
export type SidebarItem = {
  /** Identificador de la sección seleccionable. */
  id: string;
  /** Texto de navegación y etiqueta accesible. */
  label: string;
  /** Ícono mostrado también en modo colapsado. */
  icon: LucideIcon;
  /** Texto auxiliar, por ejemplo En preparación. */
  hint?: string;
  /** Impide seleccionar, incluso por teclado. */
  disabled?: boolean;
  /** Contador de pendientes (DESIGN.md §4). Solo se muestra si es mayor que cero; el padre decide de dónde sale. */
  count?: number;
};
/** Grupo visual de entradas. */
export type SidebarSection = {
  /** Identificador estable del grupo. */
  id: string;
  /** Título opcional; permite un grupo inicial sin encabezado. */
  title?: string;
  /** Entradas ya filtradas por el padre. */
  items: SidebarItem[];
  /** Permite plegar sus entradas mediante el título. */
  collapsible?: boolean;
};
/** Navegación controlada con drawer mobile y pie de usuario. */
export type SidebarProps = {
  /** Marca a mostrar en la cabecera expandida. */
  brand: ReactNode;
  /** Grupos en el orden recibido; los vacíos no se muestran. */
  sections: SidebarSection[];
  /** Identificador de la entrada activa. */
  activeId: string;
  /** Solicita al padre navegar a la entrada. */
  onSelect: (id: string) => void;
  /** Datos visuales del pie: nombre, descripción e iniciales. */
  user: { name: string; caption?: string; initials: string };
  /** Acciones del pie, con sus restricciones decididas por el padre. */
  userActions?: DropdownItem[];
  /** Estado de ancho controlado por el padre. */
  collapsed: boolean;
  /** Solicita expandir o colapsar el sidebar. */
  onCollapsedChange: (collapsed: boolean) => void;
  /** Fondo neutro o verde de la marca. */
  tone?: 'neutral' | 'accent';
};

function NavigationSection({ section, collapsed, activeId, onSelect }: { section: SidebarSection; collapsed: boolean; activeId: string; onSelect: (id: string) => void }) {
  const [expanded, setExpanded] = useState(true);
  const itemsId = useId();
  return <div className="ui-sidebar-section">
    {section.title && (section.collapsible
      ? <button type="button" className="ui-sidebar-section-toggle" aria-label={section.title} title={collapsed ? section.title : undefined} aria-expanded={expanded} aria-controls={itemsId} onClick={() => setExpanded(value => !value)}>
        {expanded ? <ChevronDown size={14} strokeWidth={1.6} aria-hidden="true" /> : <ChevronRight size={14} strokeWidth={1.6} aria-hidden="true" />}{!collapsed && <span>{section.title}</span>}
      </button>
      : !collapsed && <p className="ui-sidebar-section-title">{section.title}</p>)}
    <div id={itemsId} hidden={Boolean(section.collapsible && !expanded)}>
      {section.items.map(item => {
        // El contador entra en el nombre accesible: el número solo, sin la etiqueta, no se entiende con lector de pantalla.
        const count = item.count !== undefined && item.count > 0 ? item.count : undefined;
        const label = count === undefined ? item.label : `${item.label}, ${count} ${count === 1 ? 'pendiente' : 'pendientes'}`;
        return <button key={item.id} type="button" className="ui-sidebar-item" aria-label={label} title={collapsed ? `${label}${item.hint ? ` · ${item.hint}` : ''}` : undefined} aria-current={activeId === item.id ? 'page' : undefined} disabled={item.disabled} onClick={() => onSelect(item.id)}>
          <item.icon size={16} strokeWidth={1.6} aria-hidden="true" />{!collapsed && <><span className="ui-sidebar-item-text"><span className="ui-sidebar-item-label">{item.label}</span>{item.hint && <small className="ui-sidebar-hint">{item.hint}</small>}</span>{count !== undefined && <span className="ui-sidebar-count" aria-hidden="true">{count}</span>}</>}
        </button>;
      })}
    </div>
  </div>;
}

export function Sidebar({ brand, sections, activeId, onSelect, user, userActions = [], collapsed, onCollapsedChange, tone = 'neutral' }: SidebarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const desktopNav = useRef<HTMLElement>(null), mobileNav = useRef<HTMLElement>(null);
  // C1 (Agus, 21/11/2026): con un menú más alto que la pantalla, el ítem activo se lleva a la vista. Solo se mueve la barra
  // (scrollTop), no la página, y sin animación. Espera un cuadro para que el panel del celular ya esté montado.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      for (const nav of [desktopNav.current, mobileNav.current]) {
        const item = nav?.querySelector<HTMLElement>('[aria-current="page"]');
        if (!nav || !item) continue;
        const view = nav.getBoundingClientRect(), box = item.getBoundingClientRect();
        const next = revealScrollTop({ scrollTop: nav.scrollTop, viewTop: view.top, viewHeight: nav.clientHeight, itemTop: box.top, itemHeight: box.height });
        if (next !== nav.scrollTop) nav.scrollTop = next;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [activeId, collapsed, mobileOpen]);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const resized = () => { if (media.matches) setMobileOpen(false); };
    media.addEventListener('change', resized);
    return () => media.removeEventListener('change', resized);
  }, []);

  function content(compact: boolean, mobile: boolean) {
    const userContent = <><span className="ui-avatar" aria-hidden="true">{user.initials}</span>{!compact && <span className="ui-sidebar-user-text"><strong>{user.name}</strong>{user.caption && <small>{user.caption}</small>}</span>}</>;
    return <div className="ui-sidebar-content" data-tone={tone} data-collapsed={compact}>
      {!mobile && <div className="ui-sidebar-brand">{!compact && <div className="ui-sidebar-brand-content">{brand}</div>}
        <Button variant="tertiary" size="sm" aria-label={compact ? 'Expandir navegación' : 'Colapsar navegación'} title={compact ? 'Expandir navegación' : 'Colapsar navegación'} onClick={() => onCollapsedChange(!compact)}>
          {compact ? <PanelLeftOpen size={16} strokeWidth={1.6} aria-hidden="true" /> : <PanelLeftClose size={16} strokeWidth={1.6} aria-hidden="true" />}
        </Button>
      </div>}
      <nav ref={mobile ? mobileNav : desktopNav} className="ui-sidebar-nav" aria-label="Navegación principal">{sections.filter(section => section.items.length > 0).map(section => <NavigationSection key={section.id} section={section} collapsed={compact} activeId={activeId} onSelect={id => { onSelect(id); if (mobile) setMobileOpen(false); }} />)}</nav>
      <div className="ui-sidebar-footer">{userActions.length > 0
        ? <Dropdown label="Acciones de usuario" align="start" items={mobile ? userActions.map(item => item.kind === 'separator' ? item : { ...item, onSelect: () => { setMobileOpen(false); item.onSelect(); } }) : userActions} trigger={props => <button {...props} className="ui-sidebar-user" aria-label={`Acciones de ${user.name}`} title={compact ? user.name : undefined}>{userContent}</button>} />
        : <div className="ui-sidebar-user">{userContent}</div>}
      </div>
    </div>;
  }

  return <>
    <aside className="ui-sidebar" data-tone={tone} data-collapsed={collapsed} aria-label="Barra lateral">{content(collapsed, false)}</aside>
    <div className="ui-mobile-bar" data-tone={tone}><Button variant="tertiary" aria-label="Abrir navegación" onClick={() => setMobileOpen(true)}><Menu size={16} strokeWidth={1.6} aria-hidden="true" /></Button><div>{brand}</div></div>
    <SidePanel open={mobileOpen} onClose={() => setMobileOpen(false)} className={tone === 'accent' ? 'ui-nav-drawer-accent' : undefined} side="left" width={220} title="Navegación principal">{content(false, true)}</SidePanel>
  </>;
}
