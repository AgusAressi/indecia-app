import type { ButtonHTMLAttributes } from 'react';
import { cx } from './cx';
import './components.css';

/** Botón nativo: admite atributos HTML, callbacks y contenido accesible. */
export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Apariencia de la acción; secundaria por defecto. */
  variant?: 'primary' | 'secondary' | 'tertiary' | 'danger';
  /** Altura: sm = 28 px, md = 38 px, lg = 44 px. En pantallas táctiles o angostas, md y lg miden al menos 44 px. */
  size?: 'sm' | 'md' | 'lg';
};

export function Button({ variant = 'secondary', size = 'md', className, type = 'button', ...props }: ButtonProps) {
  return <button {...props} type={type} className={cx('ui-button', `ui-button-${variant}`, `ui-button-${size}`, className)} />;
}
