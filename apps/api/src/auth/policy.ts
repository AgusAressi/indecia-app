export const roles = ['SUPERADMIN', 'ADMIN', 'SELLER'] as const;
export type RoleCode = typeof roles[number];
export const permissionsByRole: Record<RoleCode, readonly string[]> = {
  SUPERADMIN: ['procurement.manage', 'receipts.write', 'receipts.cost', 'tasks.use', 'tasks.review', 'stock.writeoff', 'stock.adjust', 'shifts.open.own', 'shifts.read.own', 'treasury.manage', 'commerce.manage', 'inventory.manage', 'users.manage', 'config.manage', 'finance.read', 'sales.write', 'sales.read.all', 'sales.correct', 'payments.write', 'customers.write', 'inventory.read', 'shifts.close.own'],
  ADMIN: ['procurement.manage', 'receipts.write', 'receipts.cost', 'tasks.use', 'tasks.review', 'stock.writeoff', 'stock.adjust', 'shifts.open.own', 'shifts.read.own', 'treasury.manage', 'commerce.manage', 'inventory.manage', 'finance.read', 'sales.write', 'sales.read.all', 'sales.correct', 'payments.write', 'customers.write', 'inventory.read', 'shifts.close.own'],
  SELLER: ['receipts.write', 'tasks.use', 'stock.writeoff', 'shifts.open.own', 'shifts.read.own', 'sales.write', 'sales.read.own.today', 'sales.read.for.payment', 'payments.write', 'customers.write', 'inventory.read', 'shifts.close.own'],
};
export function isRole(value: string): value is RoleCode { return (roles as readonly string[]).includes(value); }
export function normalizeLogin(value: string): string { return value.trim().toLowerCase(); }
export function validPassword(value: string): boolean { return value.length >= 12 && value.length <= 128; }
