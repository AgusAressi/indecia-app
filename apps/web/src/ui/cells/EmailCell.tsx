import { Mail } from 'lucide-react';
import { TextCell, type TextCellProps } from './TextCell';

/** Email con enlace mailto; usa las mismas props de texto y ausencia. */
export function EmailCell({ value, emptyText }: TextCellProps) {
  if (value == null || value === '') return <TextCell value={value} emptyText={emptyText} />;
  return <a className="ui-contact-cell" href={`mailto:${value}`}><Mail size={16} strokeWidth={1.6} aria-hidden="true" /><TextCell value={value} /></a>;
}
