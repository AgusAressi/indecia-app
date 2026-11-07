import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, Ellipsis, type LucideIcon } from 'lucide-react';
import { Button } from './Button';
import { Dropdown, type DropdownItem } from './Dropdown';
import { nextSort, type SortState } from './tableState';
import './components.css';

/** Define la presentación de una columna sin conocer el origen de las filas. */
export type ColumnDef<Row, K extends string = string> = {
  /** Clave estable de la columna. */
  key: K;
  /** Encabezado visible. */
  header: string;
  /** Ícono decorativo del tipo de dato. */
  icon?: LucideIcon;
  /** Ancho CSS opcional, por ejemplo 180px. */
  width?: string;
  /** Ofrece ordenamiento solo si el padre pasa onSortChange. */
  sortable?: boolean;
  /** Render de una celda; puede usar los componentes de ui/cells. */
  cell: (row: Row) => ReactNode;
  /** Obligatorio si el padre usa sortRows para ordenar datos completos. */
  sortValue?: (row: Row) => string | number | null;
};

/** Tabla controlada: el padre decide si ordenar o filtrar y entrega las filas. */
export type RecordTableProps<Row, K extends string = string> = {
  /** Columnas visibles en su orden de presentación. */
  columns: ColumnDef<Row, K>[];
  /** Filas ya preparadas por el padre. */
  rows: Row[];
  /** Identificador estable de cada fila. */
  getRowId: (row: Row) => string;
  /** Estado de ordenamiento que se refleja en el encabezado. */
  sort?: SortState<K>;
  /** Solicita cambiar el orden; su ausencia elimina los controles de sort. */
  onSortChange?: (sort: SortState<K>) => void;
  /** Habilita un botón en la primera celda para abrir la fila. */
  onRowClick?: (row: Row) => void;
  /** Acciones por fila mostradas al final en un menú. */
  rowActions?: (row: Row) => DropdownItem[];
  /** Muestra skeletons y anuncia que la tabla está ocupada. */
  loading?: boolean;
  /** Mensaje cuando no hay filas. */
  emptyMessage: string;
  /** Caption accesible, oculto visualmente. */
  caption: string;
};

export function RecordTable<Row, K extends string = string>({ columns, rows, getRowId, sort = null, onSortChange, onRowClick, rowActions, loading = false, emptyMessage, caption }: RecordTableProps<Row, K>) {
  const count = Math.max(1, columns.length + (rowActions ? 1 : 0));
  return <div className="ui-table-scroll" role="region" aria-label={caption} tabIndex={0}>
    <table className="ui-record-table" aria-busy={loading}>
      <caption className="ui-sr-only">{caption}</caption>
      <thead><tr>{columns.map(column => {
        const sortable = column.sortable && onSortChange;
        const sorted = sortable && sort?.key === column.key ? sort.direction : null;
        const content = <>{column.icon && <column.icon size={14} strokeWidth={1.6} aria-hidden="true" />}<span>{column.header}</span>{sorted && (sorted === 'asc' ? <ArrowUp size={14} strokeWidth={1.6} aria-hidden="true" /> : <ArrowDown size={14} strokeWidth={1.6} aria-hidden="true" />)}</>;
        return <th key={column.key} scope="col" style={{ width: column.width }} aria-sort={sortable ? sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none' : undefined}>
          {sortable ? <button type="button" className="ui-table-sort" onClick={() => onSortChange(nextSort(sort, column.key))}>{content}</button> : <span className="ui-table-header-content">{content}</span>}
        </th>;
      })}{rowActions && <th scope="col" className="ui-table-actions-heading"><span className="ui-sr-only">Acciones</span></th>}</tr></thead>
      <tbody>{loading ? Array.from({ length: 5 }, (_, row) => <tr key={row} aria-hidden="true">{Array.from({ length: count }, (_, cell) => <td key={cell}><span className="ui-skeleton" /></td>)}</tr>)
        : rows.length === 0 ? <tr><td colSpan={count} className="ui-table-empty">{emptyMessage}</td></tr>
          : rows.map(row => <tr key={getRowId(row)}>{columns.map((column, index) => <td key={column.key}>
            {index === 0 && onRowClick ? <button type="button" className="ui-row-button" onClick={() => onRowClick(row)}>{column.cell(row)}</button> : column.cell(row)}
          </td>)}{rowActions && <td className="ui-table-actions"><Dropdown label="Acciones del registro" items={rowActions(row)} trigger={props => <Button {...props} size="sm" variant="tertiary" aria-label="Acciones del registro"><Ellipsis size={16} strokeWidth={1.6} aria-hidden="true" /></Button>} /></td>}</tr>)}</tbody>
    </table>
    {loading && <span className="ui-sr-only" role="status">Cargando registros…</span>}
  </div>;
}
