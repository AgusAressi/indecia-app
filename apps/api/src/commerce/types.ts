import type { FastifyRequest } from 'fastify';
import type { RoleCode } from '../auth/policy.js';
import type { ParameterInput, RuleInput } from './discount-config.js';
export type Actor = { id: bigint; role: { code: RoleCode } };
// F1.3 (RF-COB-03): `amount` es lo aplicado. En efectivo, `tendered` es lo entregado; si falta `amount`, se aplica lo que falta.
export type ComponentInput = { method: 'CASH'|'TRANSFER'|'DEBIT'|'CREDIT'|'QR'; accountId: string; amount?: string; tendered?: string; reference?: string; installments?: number };
export interface QuotePayment { method: ComponentInput['method']; amount: string; tendered: string|null; change: string|null; warning?: boolean }
export type LineInput = { skuId: string; quantity: string; manualDiscountPercent?: string };
// F1.4: `discountReason` es obligatorio con descuento manual (RF-PRE-04); `businessDateReason`, con fecha anterior a hoy (D-30).
export type SaleInput = { customerId?: string; businessDate?: string; businessDateReason?: string; saleDiscountPercent?: string; discountReason?: string; lines: LineInput[]; payments: ComponentInput[] };
/** F1.6: `sendTicketEmail` = el cliente pide el ticket por correo en el momento (no entra en el `quoteHash`). */
export type ConfirmSaleInput = SaleInput & { shiftId: string; idempotencyKey: string; quoteHash: string; sendTicketEmail?: boolean };
export type PaymentInput = { customerId?: string; shiftId: string; idempotencyKey: string; components: ComponentInput[]; allocations: { collectibleId: string; amount: string }[] };
export interface QuoteLine { skuId:string; name:string; unit:'UNIT'|'KG'; quantity:string;unitPrice:string;discountPercent:string;discountAmount:string;netAmount:string;stockAvailable:string;stockAfter:string;negativeStock:boolean; discountSource:'CUSTOMER_LIST'|'MANUAL'|'SALE_MANUAL'|'CASH_POLICY'|'NONE'; }
export type PaymentGroup = 'NONE'|'CASH_OR_TRANSFER'|'OTHER';
export interface QuotePaymentRule { ruleId:string; percent:string; minGross:string; weekday:number }
/** F3.1 (RF-CLI-09): importes del límite de cuenta corriente, solo para administración (RF-CLI-07, RN-COM-04). */
export interface QuoteCreditLimit { limit:string; currentDebt:string; after:string }
/**
 * F3.1 (RF-CLI-09, CA-CLI-09): `creditLimitExceeded` y `creditLimit` los suma la vista previa del store, fuera del
 * `quoteHash` (son un aviso, no bloquean). La vendedora recibe solo el booleano; `creditLimit` no viaja en su respuesta.
 */
export interface Quote { quoteHash:string;subtotal:string;roundingAdjustment:string;total:string;paid:string;pending:string;overpaid:string;lines:QuoteLine[];cashDiscountEligible:boolean;payments:QuotePayment[];change:string;changeWarning:boolean;paymentGroup:PaymentGroup;paymentMethodRule:QuotePaymentRule|null;creditLimitExceeded?:boolean;creditLimit?:QuoteCreditLimit|null; }
export type CorrectionInput = { reason:string; idempotencyKey:string; shiftId?:string };
export type SalesQuery = {
 page:number; pageSize:number;
 source?:'system'|'archive'; from?:string; to?:string;
 state?:'all'|'active'|'cancelled'; customer?:string; seller?:string; number?:string;
};
export interface CommerceStore {
 cancelSale?(id:string,input:CorrectionInput,actor:Actor):Promise<unknown>;
 reversePayment?(id:string,input:CorrectionInput,actor:Actor):Promise<unknown>;
 quote(input:SaleInput,actor:Actor):Promise<Quote>;
 confirm(input:ConfirmSaleInput,actor:Actor):Promise<unknown>;
 collect(input:PaymentInput,actor:Actor):Promise<unknown>;
 sales(query:SalesQuery,actor:Actor):Promise<unknown>;
 sale(id:string,actor:Actor):Promise<unknown>;
 ticket?(id:string,actor:Actor):Promise<unknown>;
 requestTicketEmail?(id:string,input:{recipient?:string;retry?:boolean},actor:Actor):Promise<unknown>;
 collections(query:{customerId?:string;number?:string;afterId?:string},actor:Actor):Promise<unknown>;
 payments(query:{page:number;pageSize:number},actor:Actor):Promise<unknown>;
 customers(q:string,actor:Actor):Promise<unknown>;
 options(actor:Actor):Promise<unknown>;
 policy(actor:Actor):Promise<{changeWarningMultiple:string}>;
 // F1.4 (D-43): configuración de descuentos, solo administración.
 discountRules?(actor:Actor):Promise<unknown>;
 createDiscountRule?(input:RuleInput,actor:Actor):Promise<unknown>;
 updateDiscountRule?(id:string,input:RuleInput,actor:Actor):Promise<unknown>;
 parameters?(actor:Actor):Promise<unknown>;
 setParameter?(key:string,input:ParameterInput,actor:Actor):Promise<unknown>;
 setChangeWarning?(value:string,reason:string,actor:Actor):Promise<{changeWarningMultiple:string}>;
}
export interface CommerceOptions {store:CommerceStore;currentUser:(request:FastifyRequest)=>{id:bigint;role:{code:string}}|undefined;}
