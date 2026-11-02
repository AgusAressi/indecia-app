/** Texto de celda con alternativa configurable para valores ausentes. */
export type TextCellProps = {
  /** Texto a mostrar; null, undefined y cadena vacía representan ausencia. */
  value: string | null | undefined;
  /** Texto alternativo para un valor ausente. */
  emptyText?: string;
};

export function TextCell({ value, emptyText = 'Sin dato' }: TextCellProps) {
  return value == null || value === ''
    ? <span className="ui-empty">{emptyText}</span>
    : <span className="ui-text-cell" title={value}>{value}</span>;
}
