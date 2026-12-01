/**
 * F3.1 (RN-CLI-04, decisión 3): clave normalizada del documento de una `Person`, para el índice único
 * `Person.documentKey` y para buscar por DNI.
 *
 * Regla: se descarta todo lo que no sea una letra ASCII (A-Z, a-z) o un dígito ASCII (0-9) y se pasa a mayúsculas;
 * si no queda nada, `null`. Las letras acentuadas, la ñ y cualquier otro carácter no ASCII se DESCARTAN (no se
 * transliteran): "20.123.456", "20123456" y " 20-123-456 " dan "20123456"; "-" o "" dan `null`.
 *
 * Tiene que dar exactamente lo mismo que el backfill de la migración `202611280001_f3_1_customers`:
 *   NULLIF(UPPER(REGEXP_REPLACE(document, '[^A-Za-z0-9]', '', 1, 0, 'c')), '')
 * Por eso se filtra ANTES de pasar a mayúsculas: así `toUpperCase` solo ve ASCII (con "ß" o "ı" sin filtrar, JS
 * daría "SS" o "I" y MySQL no).
 */
export function normalizeDocumentKey(document: string | null | undefined): string | null {
  if (document == null) return null;
  const key = document.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return key === '' ? null : key;
}
