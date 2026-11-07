import { Prisma, type PrismaClient } from '@prisma/client';
import { runOperation, lockAccounts, accountBalance, cashShiftOf, assertCashMovementAllowed } from '../treasury/operation.js';
import { CommerceError, id } from './calculation.js';
import type { Actor, CorrectionInput } from './types.js';
function fail(code:string,message:string):never {throw new CommerceError(409,code,message);}
export function correctionReason(value:unknown):string {
 if(typeof value!=='string'||value.trim().length<3||value.trim().length>255)throw new CommerceError(400,'REASON_REQUIRED','Ingresá un motivo de entre 3 y 255 caracteres.');
 return value.trim();
}
// Originals remain intact. Only a marker and compensating ledger entries are appended.
export async function cancelSale(db:PrismaClient,value:string,input:CorrectionInput,actor:Actor){
 const saleId=id(value),reason=correctionReason(input.reason);
 return runOperation(db,actor,'sale.cancel',input.idempotencyKey,{id:value,...input},async(tx,ctx)=>{
  const before=await tx.sale.findUnique({where:{id:saleId},include:{saleLine_sale:true}});
  if(!before)throw new CommerceError(404,'SALE_NOT_FOUND','Venta no encontrada.');
  const skuIds=[...new Set(before.saleLine_sale.map(l=>l.skuId))].sort((a,b)=>a<b?-1:a>b?1:0);
  if(skuIds.length)await tx.$queryRaw`SELECT id FROM Sku WHERE id IN (${Prisma.join(skuIds)}) ORDER BY id FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM Sale WHERE id=${saleId} FOR UPDATE`;
  const sale=await tx.sale.findUniqueOrThrow({where:{id:saleId}});
  if(sale.cancelledAt)fail('SALE_ALREADY_CANCELLED','La venta ya está anulada.');
  if(sale.status!=='CONFIRMED')fail('SALE_NOT_CONFIRMED','Solo se corrigen ventas confirmadas.');
  const collectible=await tx.collectible.findUnique({where:{saleId}});
  if(collectible){
   await tx.$queryRaw`SELECT id FROM Collectible WHERE id=${collectible.id} FOR UPDATE`;
   if(await tx.paymentAllocation.count({where:{collectibleId:collectible.id,receipt:{reversedAt:null}}}))fail('SALE_HAS_PAYMENTS','Revertí primero los cobros vinculados; después anulá la venta.');
  }
  const movements=await tx.stockMovement.findMany({where:{saleLine:{saleId}}});
  for(const m of movements)await tx.stockMovement.create({data:{skuId:m.skuId,warehouseId:m.warehouseId,lotId:m.lotId,saleLineId:m.saleLineId,quantity:m.quantity.negated(),postedAt:new Date(),originKey:`sale-cancel:${saleId}:movement:${m.id}`}});
  const cancelledAt=new Date();await tx.sale.update({where:{id:saleId},data:{cancelledAt}});
  await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'sale.cancelled',entity:'Sale',entityId:value,reason,changes:{originalTotal:sale.total.toFixed(2),stockCompensations:movements.map(m=>String(m.id))}}});
  return{sale:{id:value,cancelledAt:cancelledAt.toISOString()}};
 },'sales.correct');
}
export async function reversePayment(db:PrismaClient,value:string,input:CorrectionInput,actor:Actor){
 const receiptId=id(value),reason=correctionReason(input.reason);
 return runOperation(db,actor,'payment.reverse',input.idempotencyKey,{id:value,...input},async(tx,ctx)=>{
  const before=await tx.paymentReceipt.findUnique({where:{id:receiptId},include:{paymentComponent_receipt:true,paymentAllocation_receipt:true}});
  if(!before)throw new CommerceError(404,'PAYMENT_NOT_FOUND','Cobro no encontrado.');
  await lockAccounts(tx,before.paymentComponent_receipt.map(c=>c.accountId));
  // F1.2 (decisión de Agus): la administración devuelve efectivo sin turno propio. Si la caja tiene un turno abierto,
  // la devolución queda en ese turno; si no hay, queda en la caja sin turno y el turno siguiente la ve en el esperado.
  // Con la caja en cierre se rechaza (RT-29).
  let currentShift: Awaited<ReturnType<typeof cashShiftOf>> = null;
  const cashAccounts=[...new Set(before.paymentComponent_receipt.filter(c=>c.method==='CASH').map(c=>String(c.accountId)))];
  if(cashAccounts.length>1)fail('CASH_ACCOUNT_MISMATCH','El cobro tiene efectivo en más de una caja; requiere revisión.');
  if(cashAccounts.length){
   currentShift=await cashShiftOf(tx,BigInt(cashAccounts[0]!));assertCashMovementAllowed(currentShift);
   if(input.shiftId&&String(currentShift?.id)!==input.shiftId)fail('SHIFT_ACCOUNT_MISMATCH','El turno indicado no es el turno actual de la caja.');
  }
  await tx.$queryRaw`SELECT id FROM PaymentReceipt WHERE id=${receiptId} FOR UPDATE`;
  const receipt=await tx.paymentReceipt.findUniqueOrThrow({where:{id:receiptId}});
  if(receipt.reversedAt)fail('PAYMENT_ALREADY_REVERSED','El cobro ya está revertido.');
  const collectibleIds=before.paymentAllocation_receipt.map(a=>a.collectibleId).sort((a,b)=>a<b?-1:a>b?1:0);
  if(collectibleIds.length)await tx.$queryRaw`SELECT id FROM Collectible WHERE id IN (${Prisma.join(collectibleIds)}) ORDER BY id FOR UPDATE`;
  if(await tx.settlementAllocation.count({where:{item:{component:{receiptId}}}}))fail('PAYMENT_ALREADY_SETTLED','El cobro ya tiene acreditaciones; requiere conciliación compensatoria.');
  // Prevent taking cash out of a different period without funds. Closed shift snapshots never change.
  const byAccount=new Map<bigint,Prisma.Decimal>();
  for(const c of before.paymentComponent_receipt)byAccount.set(c.accountId,(byAccount.get(c.accountId)??new Prisma.Decimal(0)).plus(c.amount));
  for(const [accountId,total] of byAccount)if((await accountBalance(tx,accountId)).lt(total))fail('INSUFFICIENT_FUNDS','La cuenta no tiene fondos suficientes para la devolución.');
  for(const c of before.paymentComponent_receipt)await tx.accountMovement.create({data:{accountId:c.accountId,componentId:c.id,amount:c.amount.negated(),postedAt:new Date(),originKey:`payment-reverse:${receiptId}:component:${c.id}`,shiftId:c.method==='CASH'?currentShift?.id??null:null,authorId:ctx.actor.id}});
  const reversedAt=new Date();await tx.paymentReceipt.update({where:{id:receiptId},data:{reversedAt}});
  await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'payment.reversed',entity:'PaymentReceipt',entityId:value,reason,changes:{originalTotal:receipt.total.toFixed(2),originalShiftId:receipt.shiftId?String(receipt.shiftId):null,correctionShiftId:currentShift?String(currentShift.id):null,allocations:before.paymentAllocation_receipt.map(a=>String(a.id))}}});
  return{payment:{id:value,reversedAt:reversedAt.toISOString()}};
 },'sales.correct');
}
