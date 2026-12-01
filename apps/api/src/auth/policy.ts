export const roles = ['SUPERADMIN', 'ADMIN', 'SELLER'] as const;
export type RoleCode = typeof roles[number];
export const permissionsByRole: Record<RoleCode, readonly string[]> = {
  SUPERADMIN: ['procurement.manage', 'receipts.write', 'receipts.cost', 'tasks.use', 'tasks.review', 'stock.writeoff', 'stock.adjust', 'shifts.open.own', 'shifts.read.own', 'treasury.manage', 'commerce.manage', 'inventory.manage', 'users.manage', 'config.manage', 'finance.read', 'sales.write', 'sales.read.all', 'sales.correct', 'payments.write', 'customers.write', 'customers.manage', 'inventory.read', 'shifts.close.own'],
  // F3.8 (decisión 8, agregado de Agus; D-140): Administración reinicia la contraseña de una Vendedora, nada más.
  // F3.1 (`08` 4.2, RF-CLI-08/09/11): `customers.manage` = cuenta corriente (habilitar, suspender, límite) y anonimizar. La
  // vendedora sigue con `customers.write` (alta básica de un cliente, contactos y consentimiento).
  ADMIN: ['users.reset_seller_password', 'procurement.manage', 'receipts.write', 'receipts.cost', 'tasks.use', 'tasks.review', 'stock.writeoff', 'stock.adjust', 'shifts.open.own', 'shifts.read.own', 'treasury.manage', 'commerce.manage', 'inventory.manage', 'finance.read', 'sales.write', 'sales.read.all', 'sales.correct', 'payments.write', 'customers.write', 'customers.manage', 'inventory.read', 'shifts.close.own'],
  SELLER: ['receipts.write', 'tasks.use', 'stock.writeoff', 'shifts.open.own', 'shifts.read.own', 'sales.write', 'sales.read.own.today', 'sales.read.for.payment', 'payments.write', 'customers.write', 'inventory.read', 'shifts.close.own'],
};
export function isRole(value: string): value is RoleCode { return (roles as readonly string[]).includes(value); }
export function normalizeLogin(value: string): string { return value.trim().toLowerCase(); }
export function validPassword(value: string): boolean { return value.length >= 12 && value.length <= 128; }
