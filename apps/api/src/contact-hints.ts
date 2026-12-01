/**
 * F3.1 (D-19 (dudas), D-022): pistas de los datos de contacto para la vendedora, que nunca recibe el documento, el
 * correo ni el teléfono completos. Lo usan `/people` y `/commerce/customers`; está fuera de los dos para no crear una
 * dependencia circular entre módulos.
 */
export { maskEmail } from './commerce/ticket.js';

const HIDDEN = '•••';

/**
 * Últimos 3 caracteres del documento normalizado (`documentKey`): "•••456". Con 3 caracteres o menos no se muestra
 * ninguno (serían el documento entero). `null` si no hay documento.
 */
export function documentHint(documentKey: string | null | undefined): string | null {
  if (!documentKey) return null;
  return documentKey.length > 3 ? `${HIDDEN}${documentKey.slice(-3)}` : HIDDEN;
}

/** Últimos 3 dígitos del teléfono: "•••111". Con 3 dígitos o menos, ninguno. `null` si no tiene dígitos. */
export function phoneHint(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return null;
  return digits.length > 3 ? `${HIDDEN}${digits.slice(-3)}` : HIDDEN;
}
