import { useRef, type KeyboardEvent } from 'react';
import { cx } from './cx';
import { segmentKeyTarget, type SegmentOption } from './segmented';
import './components.css';

/**
 * Selector segmentado (DESIGN.md §5): píldora surface-3 con las opciones en píldora; la elegida en ink. Controlado por
 * el padre y sin estado propio. Es un grupo de radios: Tab entra a la opción elegida y las flechas cambian la opción.
 */
export type SegmentedControlProps<T extends string> = {
  /** Nombre del grupo para el lector de pantalla, por ejemplo "Etapa de la caja". */
  label: string;
  /** Opciones en orden. */
  options: readonly SegmentOption<T>[];
  /** Opción elegida. */
  value: T;
  /** Pide al padre cambiar la opción. Se espera que la acepte: con el teclado, el foco ya pasa a la opción nueva. */
  onChange: (value: T) => void;
  /** Clase extra para la disposición de la pantalla. */
  className?: string;
};

export function SegmentedControl<T extends string>({ label, options, value, onChange, className }: SegmentedControlProps<T>) {
  const buttons = useRef(new Map<T, HTMLButtonElement>());
  const focusable = options.some(option => option.value === value && !option.disabled) ? value : options.find(option => !option.disabled)?.value;
  function keyDown(event: KeyboardEvent) {
    const target = segmentKeyTarget(options, value, event.key);
    if (target === null) return;
    event.preventDefault();
    onChange(target);
    buttons.current.get(target)?.focus();
  }
  return <div className={cx('ui-segmented', className)} role="radiogroup" aria-label={label} onKeyDown={keyDown}>
    {options.map(option => <button key={option.value} ref={element => { if (element) buttons.current.set(option.value, element); else buttons.current.delete(option.value); }}
      type="button" role="radio" className="ui-segment" aria-checked={option.value === value} disabled={option.disabled}
      tabIndex={option.value === focusable ? 0 : -1} onClick={() => { if (option.value !== value) onChange(option.value); }}>{option.label}</button>)}
  </div>;
}
