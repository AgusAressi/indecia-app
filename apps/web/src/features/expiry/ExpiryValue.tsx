import { shownText, type Shown } from './expiry';

/**
 * Un valor de vencimiento: el propio en texto normal; el heredado en gris y con el texto "(hereda …: valor)", así la
 * diferencia no depende solo del color; "no aplica" en gris e itálica.
 */
export function ExpiryValue({ value, suffix }: { value: Shown; suffix?: string }) {
  if (value.notApplicable) return <span className="expiry-value expiry-na">no aplica</span>;
  const text = suffix && !value.inherited ? `${value.text} ${suffix}` : shownText(value);
  return <span className={value.inherited ? 'expiry-value expiry-inherited' : 'expiry-value expiry-own'}>{text}</span>;
}
