import { Badge, type TagColor } from '../Badge';
import { TextCell } from './TextCell';

/** Celda con cero o más etiquetas visuales. */
export type BadgeCellProps = {
  /** Etiquetas con identificadores únicos dentro de la celda. */
  badges: { id: string; label: string; color?: TagColor }[];
  /** Texto cuando no hay etiquetas. */
  emptyText?: string;
};

export function BadgeCell({ badges, emptyText }: BadgeCellProps) {
  return badges.length === 0 ? <TextCell value={null} emptyText={emptyText} />
    : <span className="ui-badge-cell">{badges.map(badge => <Badge key={badge.id} color={badge.color}>{badge.label}</Badge>)}</span>;
}
