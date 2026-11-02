import type { ButtonHTMLAttributes } from 'react';
import { cx } from './cx';
import './components.css';

/** Botón nativo: admite atributos HTML, callbacks y contenido accesible. */
export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Apariencia de la acción; secundaria por defecto. */
  variant?: 'primary' | 'secondary' | 'tertiary' | 'danger';
  /** Altura: sm = 24px, md = 32px. */
  size?: 'sm' | 'md';
};

export function Button({ variant = 'secondary', size = 'md', className, type = 'button', ...props }: ButtonProps) {
  return <button {...props} type={type} className={cx('ui-button', `ui-button-${variant}`, `ui-button-${size}`, className)} />;
}
