import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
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
};

export function TextInput({ label, description, icon, id, className, 'aria-describedby': describedBy, ...props }: TextInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helpId = `${inputId}-help`;
  return <div className="ui-field">
    <label className="ui-label" htmlFor={inputId}>{label}</label>
    <div className="ui-input-wrap">{icon && <span className="ui-input-icon" aria-hidden="true">{icon}</span>}
      <input {...props} id={inputId} className={cx('ui-input', Boolean(icon) && 'ui-input-with-icon', className)} aria-describedby={cx(describedBy, description && helpId) || undefined} />
    </div>
    {description && <small className="ui-help" id={helpId}>{description}</small>}
  </div>;
}
