import type { ManagedUser } from '../../api';

/**
 * F3.8 (decisiones 7 y 8, D-140; CP-SEG-07, H-SEG-08): qué puede hacer cada rol en "Usuarios y accesos" (Administración: "Contraseñas de vendedoras").
 * - `users.manage` (solo Superadmin): todo, más "Cerrar sesiones" y "Reiniciar contraseña", nunca sobre su propia cuenta.
 * - `users.reset_seller_password` (Administración): modo restringido, ve solo las vendedoras y solo reinicia su contraseña.
 * La interfaz solo ordena lo que se muestra: los permisos y el rol del destino los controla la API en cada pedido.
 */
export const USERS_MANAGE_PERMISSION = 'users.manage';
export const RESET_SELLER_PASSWORD_PERMISSION = 'users.reset_seller_password';

export type UsersMode = 'full' | 'sellers';

export function usersMode(permissions: readonly string[]): UsersMode | null {
  if (permissions.includes(USERS_MANAGE_PERMISSION)) return 'full';
  if (permissions.includes(RESET_SELLER_PASSWORD_PERMISSION)) return 'sellers';
  return null;
}
export const canOpenUsers = (permissions: readonly string[]) => usersMode(permissions) !== null;

/** Nombre en el menú y título (Agus, 27/11, RT-14): Administración no administra usuarios, solo reinicia contraseñas de vendedoras. */
export const usersNavLabel = (mode: UsersMode) => mode === 'full' ? 'Usuarios y accesos' : 'Contraseñas de vendedoras';

/** De dónde sale la lista: en el modo restringido, solo las vendedoras (la API filtra). */
export const usersListPath = (mode: UsersMode) => mode === 'full' ? '/admin/users' : '/admin/users/sellers';

export type UserAction = 'edit' | 'resetPassword' | 'revokeSessions';

/** Acciones por fila. Sobre la propia cuenta, ninguna (la contraseña propia se cambia desde "Cambiar contraseña"). */
export function userActions(mode: UsersMode, user: Pick<ManagedUser, 'id' | 'role'>, selfId: string): UserAction[] {
  if (user.id === selfId) return [];
  if (mode === 'full') return ['edit', 'resetPassword', 'revokeSessions'];
  return user.role === 'SELLER' ? ['resetPassword'] : [];
}

/** Mismas reglas que la contraseña inicial de la creación de usuario. */
export const TEMPORARY_PASSWORD_MIN = 12;
export const TEMPORARY_PASSWORD_MAX = 128;
export const temporaryPasswordValid = (value: string) => value.length >= TEMPORARY_PASSWORD_MIN && value.length <= TEMPORARY_PASSWORD_MAX;
/** Motivo de 3 a 255 caracteres, sin contar los espacios de los extremos (la web manda el motivo recortado). */
export const reasonValid = (value: string) => value.trim().length >= 3 && value.trim().length <= 255;

/** Confirmación de "Cerrar sesiones" con la cantidad que devolvió la API. */
export function revokedMessage(revoked: number, login: string): string {
  if (!Number.isInteger(revoked) || revoked < 0) return `Se cerraron las sesiones de ${login}.`;
  if (revoked === 0) return `${login} no tenía sesiones abiertas.`;
  if (revoked === 1) return `Se cerró 1 sesión de ${login}.`;
  return `Se cerraron ${revoked} sesiones de ${login}.`;
}

export function passwordResetMessage(login: string): string {
  return `Contraseña reiniciada. ${login} va a tener que cambiarla al entrar y sus sesiones se cerraron. Entregale la contraseña temporal por un medio privado.`;
}

/**
 * F3.8 PR B: textos de los `code` de las acciones de Usuarios. Van acá y no en `errorMessage` porque
 * `ACCOUNT_NOT_ALLOWED` también lo usa Caja con otro sentido. Si no es un código de Usuarios, va el mensaje general.
 */
const USER_ACTION_MESSAGES: Record<string, string> = {
  SELF_NOT_ALLOWED: 'Esta acción no se puede hacer sobre tu propia cuenta.',
  USER_NOT_FOUND: 'Ese usuario ya no existe. Actualizá la lista.',
  TARGET_NOT_SELLER: 'Solo podés reiniciar la contraseña de una vendedora.',
  ACCOUNT_NOT_ALLOWED: 'Tu cuenta ya no puede hacer esta acción. Volvé a ingresar o pedíselo a Superadmin.',
  TEMPORARY_PASSWORD_PENDING: 'Tiene una contraseña temporal pendiente: reiniciala vos antes de cambiarle el rol.',
  // D-152: en la demo pública la API bloquea con 403 todo cambio de usuarios y de la propia contraseña.
  DEMO_USERS_LOCKED: 'En la demo no se pueden modificar usuarios.',
};
export function userActionError(code: string | undefined, fallback: string): string {
  return (code && USER_ACTION_MESSAGES[code]) || fallback;
}
