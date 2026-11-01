export const roles = ['SUPERADMIN', 'ADMIN', 'SELLER'] as const;
export type RoleCode = typeof roles[number];
export const permissionsByRole: Record<RoleCode, readonly string[]> = {
  SUPERADMIN: ['inventory.manage', 'users.manage', 'config.manage', 'finance.read', 'sales.write', 'sales.read.all', 'sales.correct', 'payments.write', 'customers.write', 'inventory.read', 'shifts.close.own'],
  ADMIN: ['inventory.manage', 'finance.read', 'sales.write', 'sales.read.all', 'sales.correct', 'payments.write', 'customers.write', 'inventory.read', 'shifts.close.own'],
  SELLER: ['sales.write', 'sales.read.own.today', 'sales.read.for.payment', 'payments.write', 'customers.write', 'inventory.read', 'shifts.close.own'],
};
export function isRole(value: string): value is RoleCode { return (roles as readonly string[]).includes(value); }
export function normalizeLogin(value: string): string { return value.trim().toLowerCase(); }
export function validPassword(value: string): boolean { return value.length >= 12 && value.length <= 128; }
