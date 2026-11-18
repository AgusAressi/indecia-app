import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import { cx } from './cx';
import './components.css';

/** Campo nativo controlable mediante value/onChange y sus atributos HTML. */
export type TextInputProps = InputHTMLAttributes<HTMLInputElement> & {
  /** Etiqueta visible asociada al campo. */
  label: string;
  /** Ayuda opcional anunciada por lectores de pantalla. */
  description?: string;
  /** Ícono decorativo a la izquierda. */
  icon?: ReactNode;
  /** Error que bloquea (DESIGN.md §5 y §7): borde y fondo rojos, mensaje con ícono y `role="alert"`. La pantalla decide el texto. */
  error?: string;
  /** `search`: buscador en píldora (DESIGN.md §5). El botón de búsqueda lo pone la pantalla. */
  variant?: 'default' | 'search';
};

export function TextInput({ label, description, icon, error, variant = 'default', id, className, 'aria-describedby': describedBy, 'aria-invalid': ariaInvalid, ...props }: TextInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helpId = `${inputId}-help`;
  const errorId = `${inputId}-error`;
  return <div className="ui-field">
    <label className="ui-label" htmlFor={inputId}>{label}</label>
    <div className="ui-input-wrap">{icon && <span className="ui-input-icon" aria-hidden="true">{icon}</span>}
      <input {...props} id={inputId} className={cx('ui-input', Boolean(icon) && 'ui-input-with-icon', variant === 'search' && 'ui-input-search', className)}
        aria-invalid={error ? true : ariaInvalid} aria-describedby={cx(describedBy, description && helpId, error && errorId) || undefined} />
    </div>
    {description && <small className="ui-help" id={helpId}>{description}</small>}
    {error && <small className="ui-field-error" id={errorId} role="alert"><CircleAlert size={14} strokeWidth={1.8} aria-hidden="true" />{error}</small>}
  </div>;
}
