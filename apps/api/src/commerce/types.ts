import type { FastifyRequest } from 'fastify';
import type { RoleCode } from '../auth/policy.js';
export type Actor = { id: bigint; role: { code: RoleCode } };
// F1.3 (RF-COB-03): `amount` es lo aplicado. En efectivo, `tendered` es lo entregado; si falta `amount`, se aplica lo que falta.
export type ComponentInput = { method: 'CASH'|'TRANSFER'|'DEBIT'|'CREDIT'|'QR'; accountId: string; amount?: string; tendered?: string; reference?: string; installments?: number };
export interface QuotePayment { method: ComponentInput['method']; amount: string; tendered: string|null; change: string|null; warning?: boolean }
export type LineInput = { skuId: string; quantity: string; manualDiscountPercent?: string };
export type SaleInput = { customerId?: string; businessDate?: string; saleDiscountPercent?: string; lines: LineInput[]; payments: ComponentInput[] };
export type ConfirmSaleInput = SaleInput & { shiftId: string; idempotencyKey: string; quoteHash: string };
export type PaymentInput = { customerId?: string; shiftId: string; idempotencyKey: string; components: ComponentInput[]; allocations: { collectibleId: string; amount: string }[] };
export interface QuoteLine { skuId:string; name:string; unit:'UNIT'|'KG'; quantity:string;unitPrice:string;discountPercent:string;discountAmount:string;netAmount:string;stockAvailable:string;stockAfter:string;negativeStock:boolean; discountSource:'CUSTOMER_LIST'|'MANUAL'|'SALE_MANUAL'|'CASH_POLICY'|'NONE'; }
export interface Quote { quoteHash:string;subtotal:string;roundingAdjustment:string;total:string;paid:string;pending:string;overpaid:string;lines:QuoteLine[];cashDiscountEligible:boolean;payments:QuotePayment[];change:string;changeWarning:boolean; }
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
 policy(actor:Actor):Promise<{cashDiscountPercent:string;changeWarningMultiple:string}>;
 setChangeWarning?(value:string,reason:string,actor:Actor):Promise<{changeWarningMultiple:string}>;
 setPolicy(value:string,reason:string,actor:Actor):Promise<{cashDiscountPercent:string}>;
}
export interface CommerceOptions {store:CommerceStore;currentUser:(request:FastifyRequest)=>{id:bigint;role:{code:string}}|undefined;}
