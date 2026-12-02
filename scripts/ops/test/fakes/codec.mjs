// "Cifrado" del age falso: XOR con 0xA5 detrás de un encabezado. Con esto, ni el texto ni el gzip quedan legibles en el
// archivo. Separado de common.mjs para que los tests lo importen sin un escenario.
export const xor = buffer => Buffer.from(buffer.map(byte => byte ^ 0xa5));
export const FAKE_AGE_HEADER = 'FAKE-AGE-v1\n';
