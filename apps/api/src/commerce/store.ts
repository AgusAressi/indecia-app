import { createHash } from 'node:crypto';
import { readSales } from './sales-query.js';
import { ticketNumber, makeTicket, validTicketEmail, maskEmail, ticketEmailStatus } from './ticket.js';
import { Prisma, type PrismaClient } from '@prisma/client';
import { cancelSale, reversePayment } from './corrections.js';
import { runOperation, lockAccounts, assertInitializedAccount } from '../treasury/operation.js';
import { CommerceError, amount, bad, businessDate, resolvePayments, saleBusinessDate, saleDateRule, registeredToday, calculateQuote, cents, id, percent, exactProduct, type PricedSku } from './calculation.js';
import { discountConfig, SELLER_MAX_DISCOUNT } from './discount-config.js';
import { activeLots, allocateFefo, fefoCompare, nearDaysBySku, planFefo, skusWithStockBase, stockBase, stockOf } from '../inventory/stock.js';
import { isRole, type RoleCode } from '../auth/policy.js';
import { normalizeDocumentKey } from '../imports/document-key.js';
import { documentHint } from '../contact-hints.js';
import type { Actor, CommerceStore, SaleInput, ComponentInput, Quote, PaymentInput } from './types.js';
type Tx=Prisma.TransactionClient;
const methods=['CASH','TRANSFER','DEBIT','CREDIT','QR'] as const;
function fail(status:number,code:string,message:string):never {throw new CommerceError(status,code,message);}
const dateValue=(s:string)=>new Date(s+'T00:00:00.000Z');
// People ABM locks Person before Customer; use the same order while checking eligibility.
async function lockCustomerPerson(tx:Tx,customerId:string){
 const customer=await tx.customer.findUnique({where:{id:id(customerId)},select:{personId:true}});
 if(!customer)bad('CUSTOMER_UNAVAILABLE','Cliente no disponible.');
 await tx.$queryRaw`SELECT id FROM Person WHERE id=${customer!.personId} FOR UPDATE`;
 await tx.$queryRaw`SELECT id FROM Customer WHERE id=${id(customerId)} FOR UPDATE`;
}
/**
 * Lo que todavía se debe de cada cobrable en pesos: el de una venta no anulada o un saldo inicial, menos lo aplicado por
 * cobros no revertidos. Lo usan `GET /collections` y la deuda del límite (F3.1, RF-CLI-09), así las dos cuentan igual.
 */
const pendingCollectible=()=>[Prisma.sql`(c.saleId IS NULL OR EXISTS(SELECT 1 FROM Sale s WHERE s.id=c.saleId AND s.cancelledAt IS NULL))`,Prisma.sql`c.currency='ARS'`];
const appliedToCollectible=Prisma.sql`COALESCE((SELECT SUM(a.amount) FROM PaymentAllocation a JOIN PaymentReceipt r ON r.id=a.receiptId WHERE a.collectibleId=c.id AND r.reversedAt IS NULL),0)`;
/** F3.1 (RF-CLI-09): deuda actual del cliente en cuenta corriente, con `Decimal` (la suma vuelve como texto). */
async function customerDebt(tx:Tx,customerId:bigint):Promise<Prisma.Decimal>{
 const rows=await tx.$queryRaw<{debt:string|null}[]>(Prisma.sql`SELECT CAST(COALESCE(SUM(c.amount-${appliedToCollectible}),0) AS CHAR) AS debt FROM Collectible c WHERE ${Prisma.join([...pendingCollectible(),Prisma.sql`c.customerId=${customerId}`],' AND ')}`);
 return new Prisma.Decimal(rows[0]?.debt??'0');
}
/**
 * `preview`: la vista previa suma el aviso del límite (RF-CLI-09); al confirmar no hace falta, porque no bloquea.
 * La cuenta suspendida (RF-CLI-11) se controla siempre: al confirmar, `quoteData` corre con el cliente ya bloqueado
 * (`lockCustomerPerson`), en la misma transacción que la venta.
 */
async function quoteData(tx:Tx,input:SaleInput,role:RoleCode,dateRule=saleDateRule(input.businessDate,role,input.businessDateReason),preview=true):Promise<Quote>{
 // D-30: la fecha según el rol, y nunca en un mes ya pasado al contador. Al confirmar se valida una sola vez (mismo "hoy" para la auditoría).
 const {date}=dateRule;
 if(await tx.accountantExport.findUnique({where:{month:date.slice(0,7)}}))fail(409,'SALE_MONTH_EXPORTED',`Las ventas de ${date.slice(5,7)}/${date.slice(0,4)} ya se pasaron al contador: elegí otra fecha.`);
 let list='0',account:{id:bigint;creditEnabled:boolean;creditSuspended:boolean;debtLimit:Prisma.Decimal|null}|null=null;
 if(input.customerId){const customer=await tx.customer.findUnique({where:{id:id(input.customerId)},include:{person:true,priceList:true}});if(!customer||!customer.person.active)fail(400,'CUSTOMER_UNAVAILABLE','Cliente no disponible.');account=customer;if(customer.priceList?.active){if(customer.priceList.surchargePercent.gt(0))fail(409,'SURCHARGE_NOT_CONFIGURED','Esta lista tiene un recargo que requiere configuración antes de vender.');list=customer.priceList.discountPercent.toString();}}
 const policy=await tx.commercePolicy.findUnique({where:{id:'MAIN'}});
 const now=new Date();
 const skus=await tx.sku.findMany({where:{id:{in:input.lines.map(l=>id(l.skuId))},active:true,product:{active:true}},include:{product:true,basePrice_sku:{where:{validFrom:{lte:now},OR:[{validUntil:null},{validUntil:{gt:now}}]},orderBy:[{validFrom:'desc'},{id:'desc'}],take:1}}});
 // F2.3 (D-103): el stock sale de stockOf. Antes de la apertura, sourceStock + movimientos; desde la apertura, solo
 // movimientos y un SKU no contado arranca en 0 (se puede vender: el faltante queda sin lote).
 const base=await stockBase(tx);
 if(base==='SOURCE_STOCK'){const openings = await tx.stockOpening.findMany({ where: { skuId: { in: skus.filter(s=>s.tracksStock&&s.sourceStock===null).map(s=>s.id) } }, select: { skuId: true } });
 const initialized = new Set(openings.map(row=>String(row.skuId)));
 if(skus.some(s=>s.tracksStock&&s.sourceStock===null&&!initialized.has(String(s.id)))) fail(409,'STOCK_NOT_INITIALIZED','Primero registrá o conciliá el stock inicial del producto.');}
 const stock=await stockOf(tx,skus);
 const prices:PricedSku[]=skus.map(s=>({id:String(s.id),name:s.product.name,unit:s.unit,price:s.basePrice_sku[0]?.amount.toString()??'0',stock:(stock.get(String(s.id))??new Prisma.Decimal(0)).toString()}));
 // F1.4: reglas por medio activas (D-5, D-41) y tope de la vendedora (D-40). Sin el parámetro, la vendedora no tiene descuento manual.
 const rules=(await tx.paymentMethodDiscountRule.findMany({where:{active:true},orderBy:{id:'asc'}})).map(r=>({id:String(r.id),weekdayMask:r.weekdayMask,percent:r.percent.toString(),minGross:r.minGross.toString()}));
 let manualCap:string|null=null;
 if(role==='SELLER'){const raw=(await tx.parameter.findUnique({where:{key:SELLER_MAX_DISCOUNT}}))?.value??'0';try{manualCap=percent(raw).toString();}catch{fail(503,'CONFIG_INVALID','El tope de descuento está mal configurado. Avisale a administración.');}}
 const quote=calculateQuote(input,prices,list,rules,{changeWarningMultiple:policy?.changeWarningMultiple.toString()??'5',manualCap});
 // F2.3 (RF-VTO-09): vista previa de las advertencias del FEFO. Es informativa (fuera del quoteHash): la confirmación
 // recalcula con el SKU bloqueado.
 const tracked=new Set(skus.filter(s=>s.tracksStock).map(s=>String(s.id)));const nearDays=await nearDaysBySku(tx,skus.filter(s=>s.tracksStock).map(s=>s.id));
 // D-109/D-112: sin ninguna base de stock (ni apertura ni lote recibido), no se avisa "no alcanza el stock de los lotes".
 const opened=await skusWithStockBase(tx,skus.filter(s=>s.tracksStock).map(s=>s.id));
 const pending=new Map<string,Prisma.Decimal>();
 const lines=[];for(const line of quote.lines){if(!tracked.has(line.skuId)){lines.push({...line,lotWarnings:[] as string[]});continue;}
  const before=pending.get(line.skuId)??new Prisma.Decimal(0);const lots=(await activeLots(tx,id(line.skuId))).map(l=>({...l}));
  // Varios renglones del mismo producto: se descuenta lo ya asignado a los anteriores, en orden FEFO.
  let used=before;for(const lot of [...lots].sort(fefoCompare)){const take=Prisma.Decimal.min(lot.balance,used);lot.balance=lot.balance.minus(take);used=used.minus(take);}
  const plan=planFefo(lots,new Prisma.Decimal(line.quantity),date,nearDays.get(line.skuId)??null,opened.has(line.skuId));pending.set(line.skuId,before.plus(line.quantity));
  lines.push({...line,lotWarnings:[...new Set(plan.map(take=>take.warning).filter((w):w is NonNullable<typeof w>=>w!==null))]});}
 // F3.1: la cuenta corriente solo importa si la venta deja saldo (sin cliente, CUSTOMER_REQUIRED lo da la confirmación).
 let creditLimitExceeded=false,creditLimit:Quote['creditLimit']=null;
 const onAccount=new Prisma.Decimal(quote.pending);
 if(account&&onAccount.gt(0)){
  // RF-CLI-11: suspendida, compra al contado y paga, pero no suma deuda. Si la cuenta corriente ni siquiera está
  // habilitada, la confirmación responde CREDIT_NOT_ENABLED, que es lo que corresponde.
  // B1 del `revisor`: solo al confirmar. La vista previa del carrito manda `payments: []` mientras no hay cobro (todo
  // queda pendiente): fallar ahí escondería el total de un cliente que sí puede comprar al contado.
  if(!preview&&account.creditEnabled&&account.creditSuspended)fail(409,'CREDIT_SUSPENDED','La cuenta corriente de este cliente está suspendida: puede comprar al contado y pagar lo que debe, pero no sumar deuda.');
  // RF-CLI-09 (CA-CLI-09): advierte sin bloquear si la deuda actual más lo nuevo a cuenta supera el límite.
  // Solo con la cuenta corriente utilizable: sin ella la venta a cuenta no se confirma y el aviso confundiría.
  if(preview&&account.creditEnabled&&!account.creditSuspended&&account.debtLimit!==null){const currentDebt=await customerDebt(tx,account.id),after=currentDebt.plus(onAccount);creditLimitExceeded=after.gt(account.debtLimit);creditLimit={limit:cents(account.debtLimit),currentDebt:cents(currentDebt),after:cents(after)};}
 }
 // RF-CLI-07, RN-COM-04: la vendedora recibe solo el aviso, nunca los importes de la cuenta corriente.
 return {...quote,lines,creditLimitExceeded,...(role==='ADMIN'||role==='SUPERADMIN'?{creditLimit}:{})};
}
// F1.2 (RF-CAJ-04, M-14): el turno es de la caja; cualquier usuario vende y cobra en el turno abierto o en cierre.
// Quién cobró queda en el autor de la venta, del cobro y de cada movimiento de cuenta, no en el dueño del turno.
async function lockShift(tx:Tx,shiftId:string,_actor:Actor){
 await tx.$queryRaw`SELECT id FROM Shift WHERE id=${id(shiftId)} FOR UPDATE`;
 const shift=await tx.shift.findUnique({where:{id:id(shiftId)}});
 if(!shift||(shift.status!=='OPEN'&&shift.status!=='CLOSING'))fail(409,'OPEN_SHIFT_REQUIRED','No hay un turno abierto en la caja. Abrilo en Caja y turnos para registrar esta operación.');
 return shift!;
}
async function paymentAccounts(tx:Tx,components:ComponentInput[],shift:{accountId:bigint;status:string}){
 for(const c of components){
  if(!methods.includes(c.method))bad('INVALID_METHOD','Medio de pago no válido.');amount(c.amount);if(c.tendered!==undefined&&c.method!=='CASH')bad('TENDERED_NOT_CASH','El importe entregado solo se registra en efectivo.');
  const account=await tx.account.findUnique({where:{id:id(c.accountId)}});if(!account?.active||account.currency!=='ARS')bad('ACCOUNT_UNAVAILABLE','Cuenta no disponible.');await assertInitializedAccount(tx,account);
  if(c.method==='CASH'&&(account.kind!=='PETTY_CASH'||account.id!==shift.accountId))bad('CASH_ACCOUNT_MISMATCH','El efectivo debe ingresar a la caja menor del turno abierto.');
  // RT-29: mientras se cuenta la caja no entra efectivo; los otros medios se aceptan.
  if(c.method==='CASH'&&shift.status==='CLOSING')fail(409,'SHIFT_CLOSING','La caja está cerrando: cobrá con otro medio o esperá a que se confirme o se cancele el cierre.');
  if(c.method==='TRANSFER'&&account.kind!=='BANK')bad('TRANSFER_ACCOUNT_MISMATCH','La transferencia debe ingresar a una cuenta bancaria.');
  if(['DEBIT','CREDIT','QR'].includes(c.method)&&account.kind!=='PROCESSOR_PENDING')bad('PROCESSOR_ACCOUNT_MISMATCH','Tarjetas y QR deben registrarse pendientes de acreditación.');
  if(c.installments!==undefined&&(c.method!=='CREDIT'||!Number.isInteger(c.installments)||c.installments<1||c.installments>36))bad('INVALID_INSTALLMENTS','Cuotas no válidas.');
 }
}
export async function postPayment(tx:Tx,input:Omit<PaymentInput,'idempotencyKey'>,actor:Actor,operationKey:string){
 if(!input.components.length||!input.allocations.length)bad('EMPTY_PAYMENT','Ingresá medios de pago y ventas a cancelar.');
 if(new Set(input.allocations.map(a=>a.collectibleId)).size!==input.allocations.length)bad('DUPLICATE_ALLOCATION','No repitas una venta en el cobro.');
 const applied=input.allocations.reduce((s,a)=>s.plus(amount(a.amount)),new Prisma.Decimal(0));
 // F1.3: un efectivo sin importe aplica lo que falta; el vuelto es entregado - aplicado y no entra a la caja.
 const resolution=resolvePayments(input.components,applied),components=resolution.resolved,total=resolution.paid;
if(!total.eq(applied))bad('PAYMENT_NOT_ALLOCATED','El cobro debe aplicarse completo, sin anticipos ni sobrantes.');
 const shift=await lockShift(tx,input.shiftId,actor);await paymentAccounts(tx,components.map(r=>r.input),shift);
 if(input.customerId)await lockCustomerPerson(tx,input.customerId);
 const ids=input.allocations.map(a=>id(a.collectibleId)).sort((a,b)=>a<b?-1:a>b?1:0);await tx.$queryRaw`SELECT id FROM Collectible WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
 for(const allocation of input.allocations){const collectible=await tx.collectible.findUnique({where:{id:id(allocation.collectibleId)},include:{paymentAllocation_collectible:{where:{receipt:{reversedAt:null}}},sale:true}});if(!collectible||collectible.sale?.cancelledAt)bad('COLLECTIBLE_UNAVAILABLE','Venta pendiente no disponible.');
  if(collectible!.currency!=='ARS'||(input.customerId?collectible!.customerId!==id(input.customerId):collectible!.customerId!==null))bad('CUSTOMER_MISMATCH','Las ventas del cobro deben pertenecer al mismo cliente.');
  if(!input.customerId&&(!collectible!.sale||collectible!.sale.sellerId!==actor.id||!registeredToday(collectible!.sale.createdAt)))fail(403,'ANONYMOUS_COLLECTION_SCOPE','No podés cobrar esa venta sin cliente identificado.');
  const previous=collectible!.paymentAllocation_collectible.reduce((s,a)=>s.plus(a.amount),new Prisma.Decimal(0));if(amount(allocation.amount).gt(collectible!.amount.minus(previous)))bad('OVERPAYMENT','El cobro supera el saldo pendiente.');
 }
 if(input.customerId){const customer=await tx.customer.findUnique({where:{id:id(input.customerId)},include:{person:true}});if(!customer?.person.active)bad('CUSTOMER_UNAVAILABLE','Cliente no disponible.');}
 const receipt=await tx.paymentReceipt.create({data:{receivedAt:new Date(),total,currency:'ARS',idempotencyKey:operationKey,requestHash:createHash('sha256').update(JSON.stringify(input)).digest('hex'),customerId:input.customerId?id(input.customerId):null,authorId:actor.id,shiftId:shift.id}});
 for(let index=0;index<components.length;index++){const r=components[index]!,c=r.input;const component=await tx.paymentComponent.create({data:{receiptId:receipt.id,method:c.method,amount:r.applied,tenderedAmount:r.tendered,accountId:id(c.accountId),externalReference:c.reference??null,installments:c.installments??null}});await tx.accountMovement.create({data:{amount:component.amount,postedAt:new Date(),originKey:`payment:${receipt.id}:component:${index}`,accountId:component.accountId,shiftId:shift.id,componentId:component.id,authorId:actor.id}});if(['DEBIT','CREDIT','QR'].includes(c.method))await tx.processorItem.create({data:{gross:component.amount,componentId:component.id,currency:'ARS'}});}
 for(const a of input.allocations)await tx.paymentAllocation.create({data:{receiptId:receipt.id,collectibleId:id(a.collectibleId),amount:amount(a.amount)}});
 await tx.auditEvent.create({data:{actorId:actor.id,action:'payment.created',entity:'PaymentReceipt',entityId:String(receipt.id),changes:{total:cents(total),change:cents(resolution.change),components:components.length,allocations:input.allocations.length}}});
 return {id:String(receipt.id),total:cents(total),change:cents(resolution.change),customerId:input.customerId??null,receivedAt:receipt.receivedAt.toISOString(),components:components.map(r=>({method:r.input.method,amount:cents(r.applied),tendered:r.tendered?cents(r.tendered):null,change:r.change?cents(r.change):null})),allocations:input.allocations};
}
// F1.4: el motivo real de cada descuento (antes era fijo, "Mayor descuento elegible").
function adjustmentReason(source:string,input:SaleInput){return source==='MANUAL'||source==='SALE_MANUAL'?input.discountReason!.trim():source==='CASH_POLICY'?'Descuento por medio de pago':source==='CUSTOMER_LIST'?'Lista de precios del cliente':'Descuento';}
function saleDto(s:any){const paid=s.collectible_sale?.paymentAllocation_collectible.reduce((sum:Prisma.Decimal,p:{amount:Prisma.Decimal})=>sum.plus(p.amount),new Prisma.Decimal(0))??new Prisma.Decimal(0);return{id:String(s.id),number:s.number,businessDate:s.businessDate.toISOString().slice(0,10),createdAt:s.createdAt.toISOString(),customerId:s.customerId?String(s.customerId):null,customerName:s.customer?.person.name??'Consumidor final',sellerId:String(s.sellerId),shiftId:String(s.shiftId),total:cents(s.total),paid:cents(paid),pending:s.cancelledAt?'0.00':cents(s.total.minus(paid)),cancelledAt:s.cancelledAt?.toISOString()??null,lines:s.saleLine_sale?.map((l:any)=>({skuId:String(l.skuId),name:l.nameSnapshot,unit:l.unitSnapshot,quantity:l.quantity.toString(),unitPrice:l.unitPrice.toString(),netAmount:l.netAmount.toFixed(),discountAmount:l.quantity.mul(l.unitPrice).minus(l.netAmount).toFixed()}))??[]};}
const saleInclude={customer:{include:{person:true}},saleLine_sale:true,collectible_sale:{include:{paymentAllocation_collectible:{where:{receipt:{reversedAt:null}}}}}} as const;
export function prismaCommerceStore(db:PrismaClient, ticketMailConfigured = false):CommerceStore{return{
 cancelSale:(value,input,actor)=>cancelSale(db,value,input,actor),
 reversePayment:(value,input,actor)=>reversePayment(db,value,input,actor),
 // La vista previa valida con el rol de la base (tope y fecha), igual que la confirmación.
 quote:(input,actor)=>db.$transaction(async tx=>{const user=await tx.user.findUnique({where:{id:actor.id},include:{role:true}});if(!user?.active||user.mustChangePassword||!isRole(user.role.code))fail(403,'ACCOUNT_NOT_ALLOWED','La cuenta no puede realizar esta operación.');return quoteData(tx,input,user!.role.code as RoleCode);}),
 async confirm(input,actor){return runOperation(db,actor,'sale.confirm',input.idempotencyKey,input,async(tx,ctx)=>{
  if(input.sendTicketEmail===true&&!ticketMailConfigured)fail(409,'TICKET_EMAIL_DISABLED','El envío por email todavía no está activo.');
  const shiftRead=await tx.shift.findUnique({where:{id:id(input.shiftId)}});if(!shiftRead)fail(409,'OPEN_SHIFT_REQUIRED','No hay un turno abierto en la caja. Abrilo en Caja y turnos.');await lockAccounts(tx,[shiftRead!.accountId,...input.payments.map(p=>id(p.accountId))]);const shift=await lockShift(tx,input.shiftId,ctx.actor);
  // Receipt writers lock dual customer/supplier people before their SKUs.
  if(input.customerId)await lockCustomerPerson(tx,input.customerId);
  const skuIds=input.lines.map(l=>id(l.skuId)).sort((a,b)=>a<b?-1:a>b?1:0);await tx.$queryRaw`SELECT id FROM Sku WHERE id IN (${Prisma.join(skuIds)}) ORDER BY id FOR UPDATE`;
  const dateRule=saleDateRule(input.businessDate,ctx.actor.role.code,input.businessDateReason);
  const quote=await quoteData(tx,input,ctx.actor.role.code,dateRule,false);if(quote.quoteHash!==input.quoteHash)fail(409,'QUOTE_CHANGED','Los precios o condiciones cambiaron. Revisá la venta nuevamente.');if(new Prisma.Decimal(quote.overpaid).gt(0))bad('OVERPAYMENT','El pago supera el total. Ajustá los medios de pago.');
  if(new Prisma.Decimal(quote.pending).gt(0)){if(!input.customerId)bad('CUSTOMER_REQUIRED','Seleccioná un cliente habilitado para dejar saldo pendiente.');const customer=await tx.customer.findUnique({where:{id:id(input.customerId!)},include:{person:true}});if(!customer?.creditEnabled||!customer.person.active)bad('CREDIT_NOT_ENABLED','El cliente no tiene cuenta corriente habilitada.');}
  // F1.3: los medios con lo aplicado ya resuelto por el cálculo (el efectivo sin importe aplica lo que falta).
  const payments=input.payments.map((p,index)=>({...p,amount:quote.payments[index]!.amount}));
  await paymentAccounts(tx,payments,shift);
  await tx.$executeRaw`INSERT INTO SaleSequence (id,lastValue) VALUES ('MAIN',0) ON DUPLICATE KEY UPDATE id=id`;
  const sequence=await tx.saleSequence.update({where:{id:'MAIN'},data:{lastValue:{increment:1}}});
  const sale=await tx.sale.create({data:{number:ticketNumber(sequence.lastValue),businessDate:dateValue(saleBusinessDate(input.businessDate)),status:'CONFIRMED',currency:'ARS',subtotal:new Prisma.Decimal(quote.subtotal),roundingAdjustment:new Prisma.Decimal(quote.roundingAdjustment),total:new Prisma.Decimal(quote.total),idempotencyKey:ctx.operationKey,requestHash:input.quoteHash,customerId:input.customerId?id(input.customerId):null,sellerId:ctx.actor.id,shiftId:shift.id}});
  await tx.$executeRaw`INSERT INTO Warehouse (name) VALUES ('Depósito principal') ON DUPLICATE KEY UPDATE id=id`;
  const warehouse=await tx.warehouse.findUniqueOrThrow({where:{name:'Depósito principal'}});
  const fefoNearDays=await nearDaysBySku(tx,skuIds),fefoOpened=await skusWithStockBase(tx,skuIds);
  for(let position=0;position<quote.lines.length;position++){const l=quote.lines[position]!;const line=await tx.saleLine.create({data:{saleId:sale.id,position,skuId:id(l.skuId),nameSnapshot:l.name,unitSnapshot:l.unit,quantity:new Prisma.Decimal(l.quantity),unitPrice:new Prisma.Decimal(l.unitPrice),netAmount:new Prisma.Decimal(l.netAmount)}});if(new Prisma.Decimal(l.discountPercent).gt(0))await tx.priceAdjustment.create({data:{lineId:line.id,authorId:ctx.actor.id,kind:'DISCOUNT',percent:new Prisma.Decimal(l.discountPercent),baseAmount:exactProduct(l.quantity,l.unitPrice),amount:new Prisma.Decimal(l.discountAmount),ruleSnapshot:{source:l.discountSource,percent:l.discountPercent,...(l.discountSource==='CASH_POLICY'&&quote.paymentMethodRule?{ruleId:quote.paymentMethodRule.ruleId}:{})},reason:adjustmentReason(l.discountSource,input)}});const sku=await tx.sku.findUniqueOrThrow({where:{id:id(l.skuId)},select:{tracksStock:true}});
  // F2.3 (RF-VTO-08/09, M-03): FEFO por lote, con el SKU ya bloqueado (orden de bloqueo en inventory/stock.ts).
  if(sku.tracksStock)await allocateFefo(tx,{skuId:id(l.skuId),warehouseId:warehouse.id,quantity:new Prisma.Decimal(l.quantity),saleDate:dateRule.date,nearDays:fefoNearDays.get(l.skuId)??null,originKey:`sale:${sale.id}:line:${line.id}`,saleLineId:line.id,postedAt:new Date(),hasOpening:fefoOpened.has(l.skuId)});}
  const collectible=await tx.collectible.create({data:{saleId:sale.id,customerId:input.customerId?id(input.customerId):null,amount:new Prisma.Decimal(quote.total),currency:'ARS'}});
  const payment=input.payments.length?await postPayment(tx,{customerId:input.customerId,shiftId:input.shiftId,components:payments,allocations:[{collectibleId:String(collectible.id),amount:quote.paid}]},ctx.actor,`${ctx.operationKey}:payment`):null;
  const contact=input.customerId?await tx.customer.findUnique({where:{id:id(input.customerId)},include:{person:true}}):null;
  const recipient=contact?.person.email?.trim(),recipientValid=validTicketEmail(recipient);
  // F3.1 (RF-CLI-10, D-18): con el envío activo, el consentimiento de mensajes encola el ticket sin la casilla. Con el
  // envío apagado no encola nada (D-29, D-57): queda NOT_REQUESTED, sin el 409, que es solo para el pedido explícito.
  const emailStatus=ticketEmailStatus(recipientValid,input.sendTicketEmail===true,{consent:contact?.messagingConsent===true,enabled:ticketMailConfigured});
  const byConsent=emailStatus==='PENDING'&&input.sendTicketEmail!==true;
  await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'sale.confirmed',entity:'Sale',entityId:String(sale.id),changes:{businessDate:sale.businessDate.toISOString().slice(0,10),registeredAt:sale.createdAt.toISOString(),saleDiscountPercent:input.saleDiscountPercent??'0',total:quote.total,negativeStock:quote.lines.some(l=>l.negativeStock),...(input.sendTicketEmail===true?{ticketEmailRequested:true}:{}),...(byConsent?{ticketEmailByConsent:true}:{}),...(dateRule.backdated?{businessDateReason:input.businessDateReason!.trim()}:{}),...(input.discountReason!==undefined&&(Number(input.saleDiscountPercent??'0')>0||input.lines.some(l=>Number(l.manualDiscountPercent??'0')>0))?{discountReason:input.discountReason.trim(),manualDiscountRequested:{sale:input.saleDiscountPercent??'0',lines:input.lines.map(l=>l.manualDiscountPercent??'0')}}:{}),...(quote.paymentMethodRule&&quote.cashDiscountEligible?{paymentMethodRule:{id:quote.paymentMethodRule.ruleId,percent:quote.paymentMethodRule.percent}}:{})}}});
  const ticket=makeTicket(sale,contact?.person.name??'Consumidor final',quote,input);
  await tx.saleTicket.create({data:{saleId:sale.id,payload:ticket as unknown as Prisma.InputJsonValue,email:{create:{recipient:recipientValid?recipient:null,saleRecipient:recipientValid?recipient:null,status:emailStatus}}}});
  return{ticket,sale:saleDto(await tx.sale.findUniqueOrThrow({where:{id:sale.id},include:saleInclude})),payment,stockWarnings:quote.lines.filter(l=>l.negativeStock).map(l=>({skuId:l.skuId,stockAfter:l.stockAfter}))};
 },'sales.write');},
 async collect(input,actor){return runOperation(db,actor,'payment.create',input.idempotencyKey,input,async(tx,ctx)=>{const shift=await tx.shift.findUnique({where:{id:id(input.shiftId)}});if(!shift)fail(409,'OPEN_SHIFT_REQUIRED','No hay un turno abierto en la caja. Abrilo en Caja y turnos.');await lockAccounts(tx,[shift!.accountId,...input.components.map(c=>id(c.accountId))]);await lockShift(tx,input.shiftId,ctx.actor);return{payment:await postPayment(tx,input,ctx.actor,ctx.operationKey)};},'payments.write');},
 sales:(query,actor)=>readSales(db,query,actor),
 async sale(value,actor){const sale=await db.sale.findUnique({where:{id:id(value)},include:saleInclude});if(!sale||(actor.role.code==='SELLER'&&(sale.sellerId!==actor.id||!registeredToday(sale.createdAt))))fail(404,'SALE_NOT_FOUND','Venta no encontrada.');return{sale:saleDto(sale)};},
 async ticket(value,actor){
  const saleId=id(value);const row=await db.saleTicket.findUnique({where:{saleId},include:{sale:true,email:true}});
  if(!row||(actor.role.code==='SELLER'&&(row.sale.sellerId!==actor.id||!registeredToday(row.sale.createdAt))))fail(404,'TICKET_NOT_FOUND','Ticket no disponible.');
  return{ticket:row.payload,cancelledAt:row.sale.cancelledAt?.toISOString()??null,email:{recipient:maskEmail(row.email?.recipient),status:row.email?.status??'NO_RECIPIENT',sentAt:row.email?.sentAt?.toISOString()??null,configured:ticketMailConfigured}};
 },
 async requestTicketEmail(value,input,actor){
  const saleId=id(value);
  return db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM User WHERE id=${actor.id} FOR UPDATE`;
   const user=await tx.user.findUnique({where:{id:actor.id},include:{role:true}});
   if(!user?.active||user.mustChangePassword||!['ADMIN','SUPERADMIN','SELLER'].includes(user.role.code))fail(403,'FORBIDDEN','No tenés permiso para enviar el ticket.');
   await tx.$queryRaw`SELECT saleId FROM TicketEmail WHERE saleId=${saleId} FOR UPDATE`;
   const row=await tx.ticketEmail.findUnique({where:{saleId},include:{ticket:{include:{sale:true}}}});
   if(!row||row.ticket.sale.cancelledAt||(user.role.code==='SELLER'&&(row.ticket.sale.sellerId!==actor.id||!registeredToday(row.ticket.sale.createdAt))))fail(404,'TICKET_NOT_FOUND','Ticket no disponible.');
   if(['SENT','PENDING','SENDING'].includes(row.status))return{status:row.status};
   // Decisión de Agus: con el envío apagado (D-29) no se acepta el pedido; quedaría pendiente hasta que se encienda.
   if(!ticketMailConfigured)fail(409,'TICKET_EMAIL_DISABLED','El envío por email todavía no está activo.');
   if(row.status==='UNKNOWN'&&!input.retry)fail(409,'EMAIL_UNCERTAIN','Revisá el correo antes de reintentar un envío incierto.');
   const recipient=input.recipient?.trim()??row.recipient;
   if(!validTicketEmail(recipient))bad('EMAIL_RECIPIENT_REQUIRED','Ingresá un correo válido para enviar el ticket.');
   // Decisión de Agus (D-56, D-59): a un correo que no es el del cliente, el ticket sale sin datos del cliente. Es del cliente
   // solo el correo guardado al vender (`saleRecipient`, inmutable); el actual de la ficha no cuenta, aunque coincida. El
   // destino de cada envío va en `recipient`, así que un envío a otro correo no borra la referencia.
   const saleEmail=row.saleRecipient?.trim().toLowerCase();
   const redacted=!!row.ticket.sale.customerId&&recipient.trim().toLowerCase()!==saleEmail;
   await tx.ticketEmail.update({where:{saleId},data:{recipient,redacted,status:'PENDING',errorCode:null,nextAttemptAt:new Date(),attemptToken:null,leaseUntil:null}});
   // Auditoría: quién y cuándo (el evento) y el destino enmascarado, nunca el correo completo (D-022).
   await tx.auditEvent.create({data:{actorId:actor.id,action:'sale.ticket.email.queued',entity:'Sale',entityId:String(saleId),changes:{previousStatus:row.status,recipientChanged:recipient.trim().toLowerCase()!==(row.recipient?.trim().toLowerCase()??null),recipientHint:maskEmail(recipient),redacted}}});
   return{status:'PENDING'};
  });
 },
 async collections(query){
  if(!query.customerId&&!query.number)bad('COLLECTION_FILTER_REQUIRED','Elegí un cliente o ingresá el número exacto de venta.');
  return db.$transaction(async tx=>{
   const clauses:Prisma.Sql[]=[...pendingCollectible(),Prisma.sql`c.amount > ${appliedToCollectible}`];
   if(query.customerId)clauses.push(Prisma.sql`c.customerId=${id(query.customerId)}`);
   if(query.number)clauses.push(Prisma.sql`EXISTS(SELECT 1 FROM Sale s WHERE s.id=c.saleId AND s.number=${query.number} AND s.status='CONFIRMED')`);
   if(query.afterId)clauses.push(Prisma.sql`c.id>${id(query.afterId)}`);
   // Filter pending amounts before limiting: settled historical rows must not hide later debt.
   const selected=await tx.$queryRaw<{id:bigint}[]>(Prisma.sql`SELECT c.id FROM Collectible c WHERE ${Prisma.join(clauses,' AND ')} ORDER BY c.id ASC LIMIT 201`);
   const wanted=selected.slice(0,200).map(row=>row.id);
   const rows=await tx.collectible.findMany({where:{id:{in:wanted}},include:{sale:true,customer:{include:{person:true}},paymentAllocation_collectible:{where:{receipt:{reversedAt:null}}}},orderBy:{id:'asc'}});
   const collectibles=rows.map(r=>{const paid=r.paymentAllocation_collectible.reduce((sum,allocation)=>sum.plus(allocation.amount),new Prisma.Decimal(0));return{id:String(r.id),number:r.sale?.number??'Saldo inicial',customerId:r.customerId?String(r.customerId):null,name:r.customer?.person.name??'Consumidor final',amount:cents(r.amount),pending:cents(r.amount.minus(paid))};});
   return{collectibles,hasMore:selected.length>200,nextCursor:selected.length>200&&wanted.length?String(wanted[wanted.length-1]):null};
  },{isolationLevel:'RepeatableRead'});
 },
 async payments(query,actor){let where:Prisma.PaymentReceiptWhereInput={};if(actor.role.code==='SELLER'){const date=businessDate();const start=new Date(date+'T03:00:00.000Z'),end=new Date(start.getTime()+86400000);where={authorId:actor.id,receivedAt:{gte:start,lt:end}};}const[rows,total]=await db.$transaction([db.paymentReceipt.findMany({where,orderBy:{id:'desc'},skip:(query.page-1)*query.pageSize,take:query.pageSize,include:{paymentComponent_receipt:true,paymentAllocation_receipt:{include:{collectible:{include:{sale:true}}}}}}),db.paymentReceipt.count({where})]);return{payments:rows.map(r=>({id:String(r.id),total:cents(r.total),reversedAt:r.reversedAt?.toISOString()??null,receivedAt:r.receivedAt.toISOString(),customerId:r.customerId?String(r.customerId):null,components:r.paymentComponent_receipt.map(c=>({method:c.method,amount:cents(c.amount)})),allocations:r.paymentAllocation_receipt.map(a=>({collectibleId:String(a.collectibleId),number:a.collectible.sale?.number??'Saldo inicial',amount:cents(a.amount)}))})),total,...query};},
 // F3.1 (RF-CLI-05): por nombre o por documento exacto y normalizado ("20.123.456" = "20123456"). Nunca devuelve el
 // documento ni el correo: solo las pistas enmascaradas (D-022, D-19 (dudas)). Sin importes de la cuenta corriente.
 async customers(q){const key=q?normalizeDocumentKey(q):null;const rows=await db.customer.findMany({where:{person:{active:true,...(q?{OR:[{name:{contains:q}},...(key?[{documentKey:key}]:[])]}:{})}},include:{person:true,priceList:true},orderBy:{person:{name:'asc'}},take:50});return{customers:rows.map(c=>({id:String(c.id),personId:String(c.personId),name:c.person.name,creditEnabled:c.creditEnabled,creditSuspended:c.creditSuspended,messagingConsent:c.messagingConsent,discountPercent:c.priceList?.active?c.priceList.discountPercent.toString():'0',emailHint:maskEmail(c.person.email),documentHint:documentHint(c.person.documentKey)}))};},
 async options(){const rows=await db.account.findMany({where:{active:true,currency:'ARS',kind:{in:['PETTY_CASH','BANK','PROCESSOR_PENDING']}},include:{accountOpening_account:{select:{id:true},take:1}},orderBy:{name:'asc'}});return{accounts:rows.filter(a=>a.accountOpening_account.length>0).map(a=>({id:String(a.id),code:a.code,name:a.name,kind:a.kind,methods:a.kind==='PETTY_CASH'?['CASH']:a.kind==='BANK'?['TRANSFER']:['DEBIT','CREDIT','QR']})),ticketEmailEnabled:ticketMailConfigured};},
 async policy(){const p=await db.commercePolicy.findUnique({where:{id:'MAIN'}});return{changeWarningMultiple:p?.changeWarningMultiple.toString()??'5'};},
 ...discountConfig(db),
 // Ajuste F1.3: umbral de la advertencia de vuelto (veces lo aplicado). Solo administración, con motivo y auditoría.
 async setChangeWarning(value,reason,actor){if(typeof reason!=='string'||reason.trim().length<3||reason.trim().length>255)bad('REASON_REQUIRED','Ingresá un motivo de entre 3 y 255 caracteres.');reason=reason.trim();if(typeof value!=='string'||!/^\d{1,5}(?:\.\d{1,2})?$/.test(value)||!new Prisma.Decimal(value).gt(0))bad('INVALID_CHANGE_WARNING','Ingresá cuántas veces lo aplicado puede ser el vuelto antes de advertir (mayor que cero).');const parsed=new Prisma.Decimal(value);return db.$transaction(async tx=>{await tx.$queryRaw`SELECT id FROM User WHERE id=${actor.id} FOR UPDATE`;const current=await tx.user.findUnique({where:{id:actor.id},include:{role:true}});if(!current?.active||current.mustChangePassword||!['ADMIN','SUPERADMIN'].includes(current.role.code))fail(403,'FORBIDDEN','No tenés permiso para configurar la caja.');const before=await tx.commercePolicy.findUnique({where:{id:'MAIN'}});const now=new Date();await tx.$executeRaw`INSERT INTO CommercePolicy (id,cashDiscountPercent,changeWarningMultiple,updatedAt) VALUES ('MAIN',0,${parsed},${now}) ON DUPLICATE KEY UPDATE changeWarningMultiple=${parsed},updatedAt=${now}`;await tx.auditEvent.create({data:{actorId:actor.id,action:'commerce.change_warning.updated',entity:'CommercePolicy',entityId:'MAIN',reason,changes:{changeWarningMultiple:{from:before?.changeWarningMultiple.toString()??'5',to:parsed.toString()}}}});return{changeWarningMultiple:parsed.toString()};});},
};}
