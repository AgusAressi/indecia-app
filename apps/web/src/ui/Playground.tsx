import { useMemo, useState } from 'react';
import { House, Users, Package, Settings, Search, Mail, Phone, Type, Tags, Plus, RefreshCw, Pencil, Trash2, Ellipsis, LogOut, LockKeyhole, ChartColumn, Wallet, ListChecks } from 'lucide-react';
import { Alert, Badge, Card, EmptyState, KpiCard, LockNote, ModuleHeader, BadgeCell, Button, Checkbox, Dropdown, EmailCell, PhoneCell, RecordTable, SelectDropdown, Sidebar, SidePanel, TextCell, TextInput, filterRows, sortRows, type ColumnDef, type DropdownItem, type SortState, type TagColor } from './index';
import './playground.css';

type Row = { id: string; name: string; email: string | null; phone: string | null; category: 'blue' | 'purple' | 'green' };
type Key = 'name' | 'email' | 'phone' | 'category';
const rows: Row[] = [
  { id: '1', name: 'Ágata Fernández', email: 'agata@example.com', phone: '+54 3562 000001', category: 'blue' },
  { id: '2', name: 'Bruno Pereyra', email: 'bruno@example.com', phone: null, category: 'purple' },
  { id: '3', name: 'Elena Álvarez', email: null, phone: '+54 3562 000003', category: 'green' },
  { id: '4', name: 'Ñandú · registro de muestra con un nombre largo para comprobar el truncado', email: 'muestra@example.com', phone: null, category: 'blue' },
];
const categories = { blue: 'Equipo', purple: 'Colaborador', green: 'Contacto' };
const columns: ColumnDef<Row, Key>[] = [
  { key: 'name', header: 'Nombre', icon: Type, width: '240px', sortable: true, sortValue: row => row.name, cell: row => <TextCell value={row.name} /> },
  { key: 'category', header: 'Grupo', icon: Tags, width: '150px', cell: row => <BadgeCell badges={[{ id: row.category, label: categories[row.category], color: row.category }]} /> },
  { key: 'email', header: 'Email', icon: Mail, width: '220px', sortable: true, sortValue: row => row.email, cell: row => <EmailCell value={row.email} /> },
  { key: 'phone', header: 'Teléfono', icon: Phone, width: '180px', cell: row => <PhoneCell value={row.phone} /> },
];
const colors: TagColor[] = ['gray', 'green', 'blue', 'purple', 'red', 'orange', 'yellow'];

/** Muestra interactiva con datos locales; su importación se limita a DEV. */
export function Playground() {
  const [collapsed, setCollapsed] = useState(false);
  const [activeId, setActiveId] = useState('records');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Row['category'] | null>(null);
  const [sort, setSort] = useState<SortState<Key>>(null);
  const [loading, setLoading] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [leftOpen, setLeftOpen] = useState(false);
  const [preventClose, setPreventClose] = useState(false);
  const [name, setName] = useState('Registro de muestra');
  const [email, setEmail] = useState('muestra@example.com');
  const [enabled, setEnabled] = useState(true);
  const [notice, setNotice] = useState('');
  const visible = useMemo(() => sortRows(filterRows(empty ? [] : rows, row => row.name.toLocaleLowerCase('es-AR').includes(query.toLocaleLowerCase('es-AR')) && (category === null || row.category === category)), columns, sort), [empty, query, category, sort]);
  function edit(row?: Row) {
    setName(row?.name ?? ''); setEmail(row?.email ?? ''); setPreventClose(false); setPanelOpen(true);
  }
  const actions: DropdownItem[] = [
    { id: 'edit', label: 'Editar muestra', icon: Pencil, onSelect: () => edit(rows[0]) },
    { id: 'disabled', label: 'Acción deshabilitada', disabled: true, onSelect: () => setNotice('No debe ejecutarse') },
    { kind: 'separator', id: 'separator' },
    { id: 'delete', label: 'Borrar muestra', icon: Trash2, danger: true, onSelect: () => setNotice('Acción de muestra: no se borraron datos.') },
  ];
  return <div className="ui-playground">
    <Sidebar brand={<span className="ui-playground-brand">indecia<span>UI</span></span>} collapsed={collapsed} onCollapsedChange={setCollapsed} activeId={activeId} onSelect={setActiveId}
      sections={[
        { id: 'start', items: [{ id: 'home', label: 'Inicio', icon: House }] },
        { id: 'data', title: 'Datos', items: [{ id: 'records', label: 'Registros', icon: Users, count: 4 }, { id: 'catalog', label: 'Catálogo', icon: Package }] },
        { id: 'soon', title: 'Próximamente', collapsible: true, items: [{ id: 'settings', label: 'Configuración', icon: Settings, hint: 'En preparación', disabled: true }] },
      ]}
      user={{ name: 'Usuario de muestra', caption: 'Playground local', initials: 'UM' }}
      userActions={[{ id: 'password', label: 'Cambiar contraseña', icon: LockKeyhole, onSelect: () => setNotice('Acción de muestra: contraseña sin cambios.') }, { id: 'logout', label: 'Salir', icon: LogOut, onSelect: () => setNotice('Acción de muestra: sesión sin cambios.') }]} />
    <div className="ui-playground-workspace">
      <header className="ui-playground-topbar"><span>Biblioteca de componentes</span><Badge color="green">Solo desarrollo</Badge></header>
      <main className="ui-playground-main">
        <div className="ui-playground-heading"><p>INDECIA / UI</p><h1>Un espacio para cada registro</h1><span>Componentes propios, datos de muestra y estados controlados.</span></div>
        {notice && <p className="ui-playground-notice" role="status">{notice}</p>}
        <section className="ui-playground-section" aria-label="Encabezado de módulo">
          <ModuleHeader breadcrumb={<><button type="button" onClick={() => setNotice('Ruta de muestra.')}>Productos y stock</button> › Budín de limón</>} eyebrow="Lo que pasa hoy en el local" title="Encabezado de muestra" description="Descripción breve de la pantalla." meta="Miércoles 18 de noviembre · turno mañana" actions={<><Button>Secundaria</Button><Button variant="primary">Primaria</Button></>} />
        </section>
        <section className="ui-playground-section" aria-labelledby="demo-records"><div className="ui-playground-section-header"><div><h2 id="demo-records">Registros</h2><p>Ordená los datos completos desde los encabezados.</p></div><Button variant="primary" onClick={() => edit()}><Plus size={16} strokeWidth={1.6} aria-hidden="true" />Nuevo registro</Button></div>
          <div className="ui-playground-toolbar"><TextInput label="Buscar en la muestra" type="search" variant="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar por nombre…" icon={<Search size={16} strokeWidth={1.6} />} />
            <SelectDropdown label="Grupo" value={category} onChange={setCategory} clearable placeholder="Todos" options={(['blue', 'purple', 'green'] as const).map(color => ({ value: color, label: categories[color], color }))} />
            <Dropdown label="Acciones de muestra" items={actions} trigger={props => <Button {...props} aria-label="Abrir acciones de muestra"><Ellipsis size={16} strokeWidth={1.6} aria-hidden="true" /></Button>} />
          </div>
          <RecordTable columns={columns} rows={visible} getRowId={row => row.id} sort={sort} onSortChange={setSort} onRowClick={edit} rowActions={row => [{ id: 'edit', label: 'Editar muestra', icon: Pencil, onSelect: () => edit(row) }, ...actions.slice(1)]} loading={loading} emptyMessage="No hay registros en esta muestra." caption="Registros de ejemplo" />
          <div className="ui-playground-table-footer"><span>{visible.length} registros de muestra</span><Checkbox label="Mostrar carga" checked={loading} onChange={event => setLoading(event.target.checked)} /><Checkbox label="Mostrar vacío" checked={empty} onChange={event => setEmpty(event.target.checked)} /></div>
        </section>
        <section className="ui-playground-section" aria-labelledby="demo-controls"><h2 id="demo-controls">Acciones y etiquetas</h2><div className="ui-playground-samples">
          <Button variant="primary" onClick={() => setNotice('Acción principal seleccionada.')}>Principal</Button><Button>Secundario</Button><Button variant="tertiary">Terciario</Button><Button variant="danger" onClick={() => setNotice('Acción de peligro de muestra.')}>Peligro</Button><Button size="sm">Pequeño</Button><Button variant="primary" size="lg">Grande (celular)</Button><Button disabled>Deshabilitado</Button><Button onClick={() => setLeftOpen(true)}>Panel desde la izquierda</Button>
        </div><div className="ui-playground-samples">{colors.map(color => <Badge key={color} color={color}>{color}</Badge>)}</div>
          <div className="ui-playground-samples"><TextInput label="Fecha de vencimiento" placeholder="dd/mm/aaaa" description="Obligatoria salvo que el producto no venza." error="Falta la fecha de vencimiento." /><TextInput label="Campo deshabilitado" value="Sin cambios" disabled readOnly /><Checkbox label="Casilla de muestra" defaultChecked /></div></section>
        <section className="ui-playground-section" aria-labelledby="demo-cards"><h2 id="demo-cards">Tarjetas</h2>
          <div className="ui-playground-cards">
            <KpiCard variant="hero" icon={ChartColumn} label="Ventas de hoy" value="$ 386.400" detail="41 ventas (dato ficticio)" onOpen={() => setNotice('Detalle de ventas de muestra.')} />
            <KpiCard icon={Wallet} label="Caja menor" value="$ 22.350" detail="turno abierto" onOpen={() => setNotice('Detalle de caja de muestra.')} />
            <KpiCard label="Ticket promedio" value="$ 9.424" detail="sin ícono ni botón" />
          </div>
          <div className="ui-playground-cards">
            <Card headingLevel={3} title="Tarjeta con acciones" description="Una línea de descripción." actions={<Button size="sm">Acción</Button>}><p>Contenido de la tarjeta.</p><LockNote>Solo la administración puede cambiar el precio.</LockNote></Card>
            <Card headingLevel={3} title="Tareas"><EmptyState icon={ListChecks} title="No hay tareas pendientes">Cuando la revisión de las 6:00 encuentre algo para hacer, va a aparecer acá.</EmptyState></Card>
          </div>
        </section>
        <section className="ui-playground-section" aria-labelledby="demo-alerts"><h2 id="demo-alerts">Avisos</h2>
          <Alert title="Información">El sistema calcula los importes al revisar.</Alert>
          <Alert tone="warning" title="Advertencia" actions={<Button>Entendido</Button>}>La acción sigue disponible.</Alert>
          <Alert tone="danger" title="Error que bloquea" actions={<><Button variant="primary">Reintentar</Button><Button>Descartar</Button></>}>Resolvelo antes de continuar.</Alert>
          <Alert tone="success" title="Confirmación">Venta 0001-00000010 confirmada.</Alert>
        </section>
        <section className="ui-playground-section" aria-labelledby="demo-static"><h2 id="demo-static">Tabla sin ordenamiento</h2><p className="ui-playground-muted">Sin onSortChange, no se muestran controles de orden.</p><RecordTable columns={columns} rows={rows.slice(0, 2)} getRowId={row => row.id} emptyMessage="Sin registros." caption="Muestra sin ordenamiento" /></section>
      </main>
    </div>
    <SidePanel open={panelOpen} onClose={() => setPanelOpen(false)} title={name || 'Nuevo registro'} description="Probá el foco, Tab, Esc y el menú dentro del panel." preventClose={preventClose} footer={<><Button onClick={() => setPanelOpen(false)} disabled={preventClose}>Cancelar</Button><Button variant="primary" disabled={preventClose} onClick={() => { setPanelOpen(false); setNotice('Registro de muestra guardado en memoria.'); }}>Guardar muestra</Button></>}>
      <div className="ui-playground-form"><TextInput label="Nombre" value={name} onChange={event => setName(event.target.value)} /><TextInput label="Email" value={email} onChange={event => setEmail(event.target.value)} type="email" description="Solo datos de ejemplo; no se envía nada a la API." />
        <Checkbox label="Activo" checked={enabled} onChange={event => setEnabled(event.target.checked)} /><Checkbox label="Impedir cierre (simula guardado)" checked={preventClose} onChange={event => setPreventClose(event.target.checked)} />
        <Dropdown label="Acciones dentro del panel" items={[{ id: 'refresh', label: 'Acción dentro del panel', icon: RefreshCw, onSelect: () => setNotice('Menú del panel seleccionado.') }]} trigger={props => <Button {...props}>Menú del panel<Ellipsis size={16} strokeWidth={1.6} aria-hidden="true" /></Button>} />
        <TextInput label="Campo deshabilitado" value="Sin edición" disabled />
      </div>
    </SidePanel>
    <SidePanel open={leftOpen} onClose={() => setLeftOpen(false)} side="left" title="Panel izquierdo" description="El mismo mecanismo que usa la navegación mobile."><Button onClick={() => setLeftOpen(false)}>Cerrar muestra</Button></SidePanel>
  </div>;
}

