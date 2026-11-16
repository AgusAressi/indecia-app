export type { Actor } from '../treasury/operation.js';
export interface PageQuery {page:number;pageSize:number;q?:string;supplierId?:string;pendingOnly?:boolean;dueBefore?:string;pendingCost?:boolean;}
export interface MutationInput {idempotencyKey:string;reason:string;}
export interface DocumentInput extends MutationInput {supplierId:string;reference:string;issuedOn:string;dueOn:string;total:string;}
export interface ExpenseInput extends MutationInput {categoryId:string;supplierId?:string;reference:string;description:string;incurredOn:string;dueOn:string;total:string;}
export interface CategoryInput extends MutationInput {name:string;parentId?:string;}
export interface CategoryPatch extends MutationInput {name?:string;active?:boolean;}
export interface ReceiptInput extends Omit<MutationInput,'reason'> {reason?:string;supplierId:string;purchaseDocumentId?:string;reference?:string|null;noReference?:boolean;receivedOn:string;lines:{skuId:string;quantity:string;unitCost?:string;lotCode?:string;expiresOn?:string;}[];}
export interface LineCostInput extends MutationInput {unitCost:string;}
export interface LinkReceiptInput extends MutationInput {purchaseDocumentId:string|null;}
export interface OutgoingInput extends MutationInput {supplierId?:string;shiftId?:string;reference?:string;components:{method:'CASH'|'TRANSFER';accountId:string;amount:string;reference?:string;}[];allocations:{payableId:string;amount:string;}[];}
export interface ReverseOutgoingInput extends MutationInput {shiftId?:string;}
