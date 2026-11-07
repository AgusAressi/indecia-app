import { useId, type InputHTMLAttributes } from 'react';
import { cx } from './cx';
import './components.css';

/** Checkbox nativo con etiqueta, controlable mediante checked/onChange. */
export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  /** Etiqueta visible asociada al checkbox. */
  label: string;
};

export function Checkbox({ label, id, className, ...props }: CheckboxProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return <label className="ui-checkbox-label" htmlFor={inputId}>
    <input {...props} id={inputId} type="checkbox" className={cx('ui-checkbox', className)} />{label}
  </label>;
}
