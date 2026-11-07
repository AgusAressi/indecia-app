import { Phone } from 'lucide-react';
import { TextCell, type TextCellProps } from './TextCell';

/** Teléfono con enlace tel; usa las mismas props de texto y ausencia. */
export function PhoneCell({ value, emptyText }: TextCellProps) {
  if (value == null || value === '') return <TextCell value={value} emptyText={emptyText} />;
  return <a className="ui-contact-cell" href={`tel:${value}`}><Phone size={16} strokeWidth={1.6} aria-hidden="true" /><TextCell value={value} /></a>;
}
