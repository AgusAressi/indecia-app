import { compensateMovements } from '../inventory/stock.js';
import { Prisma, type PrismaClient } from '@prisma/client';
import { runOperation, lockAccounts, accountBalance, cashShiftOf, assertCashMovementAllowed } from '../treasury/operation.js';
import { CommerceError, cents, id } from './calculation.js';
import type { Actor, CorrectionInput } from './types.js';
type Tx=Prisma.TransactionClient;
type Shift=Awaited<ReturnType<typeof cashShiftOf>>;
function fail(code:string,message:string):never {throw new CommerceError(409,code,message);}
export function correctionReason(value:unknown):string {
 if(typeof value!=='string'||value.trim().length<3||value.trim().length>255)throw new CommerceError(400,'REASON_REQUIRED','Ingresá un motivo de entre 3 y 255 caracteres.');
 return value.trim();
}
const byId=(a:bigint,b:bigint)=>a<b?-1:a>b?1:0;
type ReceiptWithParts=Prisma.PaymentReceiptGetPayload<{include:{paymentComponent_receipt:true,paymentAllocation_receipt:true}}>;

/**
 * Bloquea las cuentas de los cobros y resuelve el turno de la caja para devolver efectivo.
 * F1.2 (decisión de Agus): la devolución en efectivo queda en el turno abierto de la caja o, si no hay, en la caja sin turno;
 * con la caja en cierre se rechaza (RT-29).
 */
async function lockForReversal(tx:Tx,receipts:ReceiptWithParts[],shiftId?:string):Promise<Shift>{
 const components=receipts.flatMap(r=>r.paymentComponent_receipt);
 await lockAccounts(tx,components.map(c=>c.accountId));
 const cashAccounts=[...new Set(components.filter(c=>c.method==='CASH').map(c=>String(c.accountId)))];
 if(cashAccounts.length>1)fail('CASH_ACCOUNT_MISMATCH',receipts.length>1?'Los cobros de la venta tienen efectivo en más de una caja; requiere revisión.':'El cobro tiene efectivo en más de una caja; requiere revisión.');
 if(!cashAccounts.length)return null;
 const shift=await cashShiftOf(tx,BigInt(cashAccounts[0]!));assertCashMovementAllowed(shift);
 if(shiftId&&String(shift?.id)!==shiftId)fail('SHIFT_ACCOUNT_MISMATCH','El turno indicado no es el turno actual de la caja.');
 return shift;
}
/**
 * Núcleo de la reversión de cobros (lo usan revertir un cobro y anular una venta pagada, F1.5).
 * Requiere las cuentas ya bloqueadas (lockForReversal) y los cobros bloqueados y vigentes.
 * Compensa lo APLICADO de cada medio: el vuelto nunca entró a la caja, así que tampoco sale (F1.3).
 */
async function reverseLockedReceipts(tx:Tx,receipts:ReceiptWithParts[],shift:Shift,reason:string,actorId:bigint,extra:Record<string,unknown>={}){
 for(const r of receipts)if(await tx.settlementAllocation.count({where:{item:{component:{receiptId:r.id}}}}))fail('PAYMENT_ALREADY_SETTLED',`El cobro ${r.id} ya tiene acreditaciones; requiere conciliación compensatoria.`);
 // Prevent taking cash out of a different period without funds. Closed shift snapshots never change.
 const byAccount=new Map<bigint,Prisma.Decimal>();
 for(const c of receipts.flatMap(r=>r.paymentComponent_receipt))byAccount.set(c.accountId,(byAccount.get(c.accountId)??new Prisma.Decimal(0)).plus(c.amount));
 for(const [accountId,total] of byAccount)if((await accountBalance(tx,accountId)).lt(total))fail('INSUFFICIENT_FUNDS','La cuenta no tiene fondos suficientes para la devolución.');
 const reversed=[];
 for(const r of receipts){
  for(const c of r.paymentComponent_receipt)await tx.accountMovement.create({data:{accountId:c.accountId,componentId:c.id,amount:c.amount.negated(),postedAt:new Date(),originKey:`payment-reverse:${r.id}:component:${c.id}`,shiftId:c.method==='CASH'?shift?.id??null:null,authorId:actorId}});
  const reversedAt=new Date();await tx.paymentReceipt.update({where:{id:r.id},data:{reversedAt}});
  await tx.auditEvent.create({data:{actorId,action:'payment.reversed',entity:'PaymentReceipt',entityId:String(r.id),reason,changes:{originalTotal:r.total.toFixed(2),originalShiftId:r.shiftId?String(r.shiftId):null,correctionShiftId:shift?String(shift.id):null,allocations:r.paymentAllocation_receipt.map(a=>String(a.id)),...extra}}});
  const cash=r.paymentComponent_receipt.filter(c=>c.method==='CASH').reduce((s,c)=>s.plus(c.amount),new Prisma.Decimal(0));
  reversed.push({id:String(r.id),total:cents(r.total),cash:cents(cash),reversedAt:reversedAt.toISOString()});
 }
 return reversed;
}

/**
 * F1.5 (M-13, D-6, D-42): anula una venta en un paso. Si tiene cobros vigentes, en la MISMA transacción los revierte
 * (compensaciones de caja/banco/Payway) y después anula (compensación de stock). Los originales no se tocan.
 * Orden de bloqueo: cuentas → turno → SKU → venta → cobros → cobrable (como confirmar y revertir un cobro).
 */
export async function cancelSale(db:PrismaClient,value:string,input:CorrectionInput,actor:Actor){
 const saleId=id(value),reason=correctionReason(input.reason);
 return runOperation(db,actor,'sale.cancel',input.idempotencyKey,{id:value,...input},async(tx,ctx)=>{
  const before=await tx.sale.findUnique({where:{id:saleId},include:{saleLine_sale:true,collectible_sale:{include:{paymentAllocation_collectible:{where:{receipt:{reversedAt:null}}}}}}});
  if(!before)throw new CommerceError(404,'SALE_NOT_FOUND','Venta no encontrada.');
  const receiptIds=[...new Set((before.collectible_sale?.paymentAllocation_collectible??[]).map(a=>a.receiptId))].sort(byId);
  const receipts=receiptIds.length?await tx.paymentReceipt.findMany({where:{id:{in:receiptIds}},include:{paymentComponent_receipt:true,paymentAllocation_receipt:true},orderBy:{id:'asc'}}):[];
  // D-42: un cobro que también pagó otras deudas (otras ventas o saldos iniciales) no se revierte desde acá.
  const shared=receipts.find(r=>r.paymentAllocation_receipt.some(a=>a.collectibleId!==before.collectible_sale!.id));
  if(shared)fail('PAYMENT_SHARED_WITH_OTHER_SALES',`El cobro ${shared.id} también pagó otras ventas o saldos iniciales. Revertilo desde Cobros y después anulá esta venta.`);
  const shift=await lockForReversal(tx,receipts,input.shiftId);
  const skuIds=[...new Set(before.saleLine_sale.map(l=>l.skuId))].sort(byId);
  if(skuIds.length)await tx.$queryRaw`SELECT id FROM Sku WHERE id IN (${Prisma.join(skuIds)}) ORDER BY id FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM Sale WHERE id=${saleId} FOR UPDATE`;
  const sale=await tx.sale.findUniqueOrThrow({where:{id:saleId}});
  if(sale.cancelledAt)fail('SALE_ALREADY_CANCELLED','La venta ya está anulada.');
  if(sale.status!=='CONFIRMED')fail('SALE_NOT_CONFIRMED','Solo se corrigen ventas confirmadas.');
  if(receiptIds.length)await tx.$queryRaw`SELECT id FROM PaymentReceipt WHERE id IN (${Prisma.join(receiptIds)}) ORDER BY id FOR UPDATE`;
  const collectible=before.collectible_sale;
  if(collectible){
   await tx.$queryRaw`SELECT id FROM Collectible WHERE id=${collectible.id} FOR UPDATE`;
   // Con todo bloqueado, los cobros vigentes tienen que ser exactamente los leídos (ni uno nuevo ni uno ya revertido).
   const current=await tx.paymentAllocation.findMany({where:{collectibleId:collectible.id,receipt:{reversedAt:null}},select:{receiptId:true}});
   const now=[...new Set(current.map(a=>a.receiptId))].sort(byId);
   if(now.length!==receiptIds.length||now.some((r,i)=>r!==receiptIds[i]))fail('SALE_PAYMENTS_CHANGED','Los cobros de la venta cambiaron mientras se anulaba. Revisá la venta y volvé a intentar.');
  }
  const reversedPayments=await reverseLockedReceipts(tx,receipts,shift,reason,ctx.actor.id,{viaSaleCancel:value});
  const movements=await tx.stockMovement.findMany({where:{saleLine:{saleId}}});
  // F2.3: cada unidad vuelve a su lote (y lo reactiva si estaba agotado); a un lote dado de baja no vuelve (D-105).
  await compensateMovements(tx,movements,`sale-cancel:${saleId}`,new Date());
  const cancelledAt=new Date();await tx.sale.update({where:{id:saleId},data:{cancelledAt}});
  await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'sale.cancelled',entity:'Sale',entityId:value,reason,changes:{originalTotal:sale.total.toFixed(2),stockCompensations:movements.map(m=>String(m.id)),reversedPayments:reversedPayments.map(p=>p.id)}}});
  return{sale:{id:value,cancelledAt:cancelledAt.toISOString()},reversedPayments};
 },'sales.correct');
}
export async function reversePayment(db:PrismaClient,value:string,input:CorrectionInput,actor:Actor){
 const receiptId=id(value),reason=correctionReason(input.reason);
 return runOperation(db,actor,'payment.reverse',input.idempotencyKey,{id:value,...input},async(tx,ctx)=>{
  const before=await tx.paymentReceipt.findUnique({where:{id:receiptId},include:{paymentComponent_receipt:true,paymentAllocation_receipt:true}});
  if(!before)throw new CommerceError(404,'PAYMENT_NOT_FOUND','Cobro no encontrado.');
  // Un cobro ya revertido responde eso antes que los controles de M-13 (el control con bloqueo de más abajo sigue).
  if(before.reversedAt)fail('PAYMENT_ALREADY_REVERSED','El cobro ya está revertido.');
  // M-13 (D-6, P-1): solo se revierte aparte el cobro de un cliente con cuenta corriente. El de un consumidor final o de un
  // cliente sin cuenta corriente dejaría una venta de contado con saldo: se corrige anulando la venta.
  // F3.1 (decisión 6 de Agus, D-47, D-50): se mira solo `creditEnabled`, no `creditSuspended`. Una cuenta suspendida sigue
  // siendo cuenta corriente: revertir un cobro corrige un error, no es deuda nueva (RF-CLI-11), así que se permite.
  const credit=before.customerId===null?null:await tx.customer.findUnique({where:{id:before.customerId},select:{creditEnabled:true}});
  if(!credit?.creditEnabled)fail('CONSUMER_PAYMENT_NEEDS_CANCEL',before.customerId===null?'Este cobro es de un consumidor final: anulá la venta, que revierte el cobro en el mismo paso.':'Este cobro es de un cliente sin cuenta corriente: anulá la venta, que revierte el cobro en el mismo paso.');
  // D-51: una venta con descuento por medio de pago (D-5) no puede quedar a cuenta corriente con el precio de efectivo.
  // Como P-1, se controla antes de bloquear nada (el descuento confirmado no cambia).
  const paidCollectibles=before.paymentAllocation_receipt.map(a=>a.collectibleId);
  if(paidCollectibles.length&&await tx.priceAdjustment.count({where:{line:{sale:{collectible_sale:{id:{in:paidCollectibles}}}},ruleSnapshot:{path:'$.source',equals:'CASH_POLICY'}}}))fail('PAYMENT_METHOD_DISCOUNT_NEEDS_CANCEL','Este cobro pagó una venta con descuento por medio de pago: anulá la venta, que revierte el cobro en el mismo paso.');
  const shift=await lockForReversal(tx,[before],input.shiftId);
  // F3.1 PR B (`06` 4.8, decisión 5): a un cliente anonimizado no le cambia la cuenta corriente. Person → Customer se
  // bloquean después del turno y antes del cobro y los cobrables, el mismo orden que el cobro (postPayment) y la
  // anonimización (Person → Customer → Collectible), así no hay abrazo mortal y no se cuela una reversión mientras se anonimiza.
  const owner=await tx.customer.findUniqueOrThrow({where:{id:before.customerId!},select:{personId:true}});
  await tx.$queryRaw`SELECT id FROM Person WHERE id=${owner.personId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM Customer WHERE id=${before.customerId!} FOR UPDATE`;
  if((await tx.person.findUniqueOrThrow({where:{id:owner.personId},select:{anonymizedAt:true}})).anonymizedAt)fail('PERSON_ANONYMIZED','Este cliente fue anonimizado: su cuenta corriente ya no cambia, así que el cobro no se revierte.');
  await tx.$queryRaw`SELECT id FROM PaymentReceipt WHERE id=${receiptId} FOR UPDATE`;
  const receipt=await tx.paymentReceipt.findUniqueOrThrow({where:{id:receiptId}});
  if(receipt.reversedAt)fail('PAYMENT_ALREADY_REVERSED','El cobro ya está revertido.');
  const collectibleIds=before.paymentAllocation_receipt.map(a=>a.collectibleId).sort(byId);
  if(collectibleIds.length)await tx.$queryRaw`SELECT id FROM Collectible WHERE id IN (${Prisma.join(collectibleIds)}) ORDER BY id FOR UPDATE`;
  const [reversed]=await reverseLockedReceipts(tx,[before],shift,reason,ctx.actor.id);
  return{payment:{id:value,reversedAt:reversed!.reversedAt}};
 },'sales.correct');
}
