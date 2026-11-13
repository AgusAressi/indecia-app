import { Prisma, type PrismaClient, type PaymentMethodDiscountRule } from '@prisma/client';
import { runOperation } from '../treasury/operation.js';
import { CommerceError, bad, id, percent, validReasonText } from './calculation.js';
import type { Actor } from './types.js';
import { NEAR_DAYS_PARAMETER } from '../inventory/expiry-store.js';
import { validNearDays } from '../inventory/expiry.js';

// F1.4 (RF-PRE-04, D-5, D-40, D-43): configuración de descuentos que cambia administración desde su pantalla.
// Cada cambio pasa por runOperation: rol leído de la base, permiso `commerce.manage`, idempotencia y una sola transacción.
export const SELLER_MAX_DISCOUNT = 'sale.manualDiscount.sellerMaxPercent';
/** Lista cerrada: solo se pueden leer y cambiar estos parámetros, cada uno con su validación. */
const PARAMETERS: Record<string, { kind: 'PERCENT' | 'DECIMAL'; label: string; parse: (value: string) => string }> = {
  [SELLER_MAX_DISCOUNT]: { kind: 'PERCENT', label: 'Tope del descuento manual de la vendedora (%)', parse: value => percent(value).toString() },
  // F2.1 (RF-VTO-03, D-86): umbral general de "próximo a vencer"; vale si ni el producto ni su categoría tienen uno.
  [NEAR_DAYS_PARAMETER]: { kind: 'DECIMAL', label: 'Días de anticipación para "vence pronto" (general)', parse: value => { if (!/^[0-9]{1,3}$/.test(value) || !validNearDays(Number(value))) bad('INVALID_PARAMETER', 'Ingresá una cantidad de días entera, de 1 a 365.'); return String(Number(value)); } },
};
export interface RuleInput { weekdays?: number[]; percent?: string; minGross?: string; active?: boolean; reason: string; idempotencyKey: string }
export interface ParameterInput { value: string; reason: string; idempotencyKey: string }

const reasonOf = (value: unknown) => { if (!validReasonText(value)) bad('REASON_REQUIRED', 'Ingresá un motivo de entre 3 y 255 caracteres.'); return (value as string).trim(); };
function maskOf(weekdays: unknown): number {
  if (!Array.isArray(weekdays) || !weekdays.length || weekdays.length > 7 || new Set(weekdays).size !== weekdays.length || weekdays.some(d => !Number.isInteger(d) || d < 0 || d > 6)) bad('INVALID_WEEKDAYS', 'Elegí al menos un día de la semana.');
  return (weekdays as number[]).reduce((mask, day) => mask | (1 << day), 0);
}
const weekdaysOf = (mask: number) => [0, 1, 2, 3, 4, 5, 6].filter(day => (mask & (1 << day)) !== 0);
function rulePercent(value: unknown): Prisma.Decimal { const parsed = percent(value); if (parsed.lte(0)) bad('INVALID_PERCENT', 'El porcentaje debe ser mayor que cero.'); return parsed; }
function minGrossOf(value: unknown): Prisma.Decimal {
  if (typeof value !== 'string' || !/^\d{1,12}(?:\.\d{1,2})?$/.test(value)) bad('INVALID_AMOUNT', 'Ingresá un monto mínimo válido, con hasta dos decimales (0 = sin mínimo).');
  return new Prisma.Decimal(value as string);
}
const ruleDto = (r: PaymentMethodDiscountRule) => ({ id: String(r.id), weekdays: weekdaysOf(r.weekdayMask), percent: r.percent.toString(), minGross: r.minGross.toFixed(2), active: r.active, updatedAt: r.updatedAt.toISOString() });
const snapshot = (r: PaymentMethodDiscountRule) => ({ weekdays: weekdaysOf(r.weekdayMask), percent: r.percent.toString(), minGross: r.minGross.toFixed(2), active: r.active });
/** Lectura solo para administración activa; la vendedora nunca ve la configuración. */
async function assertManager(db: PrismaClient, actor: Actor) {
  const user = await db.user.findUnique({ where: { id: actor.id }, include: { role: true } });
  if (!user?.active || user.mustChangePassword || !['ADMIN', 'SUPERADMIN'].includes(user.role.code)) throw new CommerceError(403, 'FORBIDDEN', 'No tenés permiso para ver la configuración de descuentos.');
}

export function discountConfig(db: PrismaClient) {
  return {
    async discountRules(actor: Actor) {
      await assertManager(db, actor);
      return { rules: (await db.paymentMethodDiscountRule.findMany({ orderBy: { id: 'asc' }, take: 100 })).map(ruleDto) };
    },
    async createDiscountRule(input: RuleInput, actor: Actor) {
      const reason = reasonOf(input.reason), weekdayMask = maskOf(input.weekdays), rate = rulePercent(input.percent), minGross = minGrossOf(input.minGross ?? '0');
      return runOperation(db, actor, 'discount_rule.create', input.idempotencyKey, input, async (tx, ctx) => {
        const rule = await tx.paymentMethodDiscountRule.create({ data: { weekdayMask, percent: rate, minGross, active: true, createdById: ctx.actor.id, updatedById: ctx.actor.id } });
        await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'discount_rule.created', entity: 'PaymentMethodDiscountRule', entityId: String(rule.id), reason, changes: { to: snapshot(rule) } } });
        return { rule: ruleDto(rule) };
      }, 'commerce.manage');
    },
    /** Editar o desactivar (nunca borrar: nada confirmado se borra). La auditoría guarda el antes y el después. */
    async updateDiscountRule(value: string, input: RuleInput, actor: Actor) {
      const ruleId = id(value), reason = reasonOf(input.reason);
      const data: Prisma.PaymentMethodDiscountRuleUpdateInput = {};
      if (input.weekdays !== undefined) data.weekdayMask = maskOf(input.weekdays);
      if (input.percent !== undefined) data.percent = rulePercent(input.percent);
      if (input.minGross !== undefined) data.minGross = minGrossOf(input.minGross);
      if (input.active !== undefined) { if (typeof input.active !== 'boolean') bad('INVALID_FIELDS', 'Activa debe ser sí o no.'); data.active = input.active; }
      if (!Object.keys(data).length) bad('NOTHING_TO_UPDATE', 'Indicá qué cambia de la regla.');
      return runOperation(db, actor, 'discount_rule.update', input.idempotencyKey, { id: value, ...input }, async (tx, ctx) => {
        await tx.$queryRaw`SELECT id FROM PaymentMethodDiscountRule WHERE id=${ruleId} FOR UPDATE`;
        const before = await tx.paymentMethodDiscountRule.findUnique({ where: { id: ruleId } });
        if (!before) throw new CommerceError(404, 'RULE_NOT_FOUND', 'Regla no encontrada.');
        const rule = await tx.paymentMethodDiscountRule.update({ where: { id: ruleId }, data: { ...data, updatedAt: new Date(), updatedBy: { connect: { id: ctx.actor.id } } } });
        await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: input.active === false && before.active ? 'discount_rule.deactivated' : 'discount_rule.updated', entity: 'PaymentMethodDiscountRule', entityId: value, reason, changes: { from: snapshot(before), to: snapshot(rule) } } });
        return { rule: ruleDto(rule) };
      }, 'commerce.manage');
    },
    async parameters(actor: Actor) {
      await assertManager(db, actor);
      const rows = await db.parameter.findMany({ where: { key: { in: Object.keys(PARAMETERS) } } });
      return { parameters: Object.entries(PARAMETERS).map(([key, spec]) => { const row = rows.find(r => r.key === key); return { key, kind: spec.kind, label: spec.label, value: row?.value ?? null, updatedAt: row?.updatedAt.toISOString() ?? null }; }) };
    },
    async setParameter(key: string, input: ParameterInput, actor: Actor) {
      const spec = PARAMETERS[key];
      if (!spec) throw new CommerceError(404, 'PARAMETER_NOT_FOUND', 'Parámetro no encontrado.');
      const reason = reasonOf(input.reason);
      if (typeof input.value !== 'string') bad('INVALID_PARAMETER', 'Valor no válido.');
      const value = spec.parse(input.value);
      return runOperation(db, actor, 'parameter.update', input.idempotencyKey, { key, ...input }, async (tx, ctx) => {
        // La semilla crea la fila; si faltara, se crea acá y la auditoría lo muestra con `from: null`.
        const locked = await tx.$queryRaw<{ value: string }[]>`SELECT \`value\` FROM Parameter WHERE \`key\`=${key} FOR UPDATE`;
        const row = locked.length
          ? await tx.parameter.update({ where: { key }, data: { value, updatedAt: new Date(), updatedBy: { connect: { id: ctx.actor.id } } } })
          : await tx.parameter.create({ data: { key, value, kind: spec.kind, updatedById: ctx.actor.id } });
        await tx.auditEvent.create({ data: { actorId: ctx.actor.id, action: 'parameter.updated', entity: 'Parameter', entityId: key, reason, changes: { from: locked[0]?.value ?? null, to: row.value } } });
        return { parameter: { key, kind: spec.kind, label: spec.label, value: row.value, updatedAt: row.updatedAt.toISOString() } };
      }, 'commerce.manage');
    },
  };
}
