// Integration against a NEW disposable local database only. Never user/production data.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { buildApp } from '../apps/api/src/app.ts';
import { createDatabase } from '../apps/api/src/database.ts';
import { assertLotConsistency } from './lot-consistency.mjs';
import { runDailyReview } from '../apps/api/src/inventory/daily-review.ts';
import { openStock } from '../apps/api/src/inventory/stock.ts';
import { hashPassword } from '../apps/api/src/auth/routes.ts';
import { prismaAuthStore } from '../apps/api/src/auth/store.ts';
import { prismaPeopleStore } from '../apps/api/src/people.ts';
import { prismaTreasuryStore } from '../apps/api/src/treasury/routes.ts';
import { prismaProcurementStore } from '../apps/api/src/procurement/index.ts';
import { businessDate } from '../apps/api/src/commerce/calculation.ts';
// D-95: la vendedora solo recibe con fecha de hoy (o ayer con motivo).
const today = businessDate();
const url = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost','127.0.0.1'].includes(url.hostname) || !/^indecia_purchase_[a-z0-9]+_dev$/.test(url.pathname.slice(1))) throw new Error('Use a fresh disposable local indecia_purchase_<id>_dev database.');
const db = createDatabase();
const origin='http://127.0.0.1:5173';
const password=randomBytes(24).toString('hex');
const key=()=>`purchase-${randomBytes(12).toString('hex')}`;
const reason='Synthetic procurement integration verification';
const actors={};
const app=buildApp({checkDatabase:async()=>{},auth:{store:prismaAuthStore(db),publicOrigin:origin,secureCookies:false},people:prismaPeopleStore(db),treasury:prismaTreasuryStore(db),procurement:prismaProcurementStore(db),tasksDatabase:db});
async function response(method,path,actor,body,headers={}) {
 return app.inject({method,url:path,remoteAddress:'127.65.66.67',headers:{origin,...(actor?{cookie:actor.cookie,'x-csrf-token':actor.csrfToken}:{}),...headers},...(body===undefined?{}:{payload:body})});
}
// D-27 (conteo a ciegas): primero se declara lo contado y se abre con el esperado que devolvió el servidor.
async function blindOpening(actor, accountId, openingCash) { const seen = await call('POST', '/cash/shifts/opening-count', actor, { accountId, openingCash, idempotencyKey: key() }); return { accountId, openingCash, expectedOpeningCash: seen.expectedOpeningCash, idempotencyKey: key() }; }
async function call(method,path,actor,body,expected=200) {
 const r=await response(method,path,actor,body);
 assert.equal(r.statusCode,expected,`${method} ${path}: ${r.body}`);
 return expected===204?null:r.json();
}
async function account(code,kind,openingBalance='10000') {
 return (await call('POST','/accounts',actors.super,{code,name:code,kind,openingBalance,cutoff:new Date(Date.now()-60000).toISOString(),idempotencyKey:key()},200)).account;
}
const mutation=(extra={})=>({reason,idempotencyKey:key(),...extra});
async function document(supplierId,reference,total='1000.55') {
 return (await call('POST','/procurement/documents',actors.admin,mutation({supplierId,reference,issuedOn:'2026-11-01',dueOn:'2026-11-10',total}),201)).document;
}
async function stockSum(skuId){return (await db.stockMovement.aggregate({where:{skuId:BigInt(skuId)},_sum:{quantity:true}}))._sum.quantity?.toString()??'0';}
async function balance(accountId){return (await db.accountMovement.aggregate({where:{accountId:BigInt(accountId)},_sum:{amount:true}}))._sum.amount?.toFixed(2)??'0.00';}
async function payable(id){return (await call('GET','/procurement/payables?pageSize=100',actors.super)).payables.find(p=>p.id===String(id));}
try {
 assert.equal(await db.user.count(),0,'Disposable DB must have no users');
 assert.equal(await db.account.count(),0,'Disposable DB must have no accounts');
 assert.equal(await db.purchaseDocument.count(),0,'Disposable DB must have no business documents');
 const passwordHash=await hashPassword(password);
 for(const [name,code] of [['super','SUPERADMIN'],['admin','ADMIN'],['seller','SELLER']]) {
  const role=await db.role.upsert({where:{code},create:{code},update:{}});
  await db.user.create({data:{login:`purchase_${name}`,passwordHash,roleId:role.id,mustChangePassword:false}});
  const r=await response('POST','/auth/login',null,{login:`purchase_${name}`,password}); assert.equal(r.statusCode,200,r.body);
  actors[name]={...r.json(),cookie:String(r.headers['set-cookie']).split(';')[0]};
 }
 for(const path of ['/procurement/suppliers','/procurement/documents','/procurement/receipts','/procurement/payables','/procurement/payments','/expenses','/expenses/categories']) {
  await call('GET',path,null,undefined,401); await call('GET',path,actors.seller,undefined,403);
 }
 const person=(await call('POST','/people',actors.admin,{name:'Purchase supplier',isCustomer:false,isSupplier:true},201)).person;
 const supplier=await db.supplier.findUniqueOrThrow({where:{personId:BigInt(person.id)}}); const supplierId=String(supplier.id);
 const person2=await db.person.create({data:{name:'Second purchase supplier',supplier_person:{create:{}}},include:{supplier_person:true}}); const supplier2Id=String(person2.supplier_person.id);
 const bank=await account('PUR_BANK','BANK'); const cash=await account('PUR_CASH','PETTY_CASH','1000');
 const emptyBank=await account('PUR_EMPTY','BANK','0'); const processor=await account('PUR_PROCESSOR','PROCESSOR_PENDING');
 const shift1=(await call('POST','/cash/shifts',actors.super,await blindOpening(actors.super,cash.id,'1000'))).shift;
 const unit=await db.sku.create({data:{code:'PUR_UNIT',unit:'UNIT',sourceStock:'0',sourceCost:'1.123456',product:{create:{name:'Purchase unit product'}}}});
 const kg=await db.sku.create({data:{code:'PUR_KG',unit:'KG',sourceStock:'0',product:{create:{name:'Purchase bulk product'}}}});
 const docInput=mutation({supplierId,reference:'PUR-INVOICE-1',issuedOn:'2026-11-01',dueOn:'2026-11-10',total:'1000.55'});
 const beforeStock=await db.stockMovement.count(), beforeMoney=await db.accountMovement.count();
 const d1=(await call('POST','/procurement/documents',actors.admin,docInput,201)).document;
 assert.deepEqual(await call('POST','/procurement/documents',actors.admin,docInput,201),{document:d1});
 assert.equal(await db.stockMovement.count(),beforeStock,'Supplier debt does not receive physical goods');
 assert.equal(await db.accountMovement.count(),beforeMoney,'Supplier debt does not pay cash');
 await call('POST','/procurement/documents',actors.admin,{...docInput,total:'999'},409);
 await call('POST','/procurement/documents',actors.admin,{...docInput,idempotencyKey:key()},409);
 const d2=await document(supplierId,'PUR-INVOICE-2','500');
 const rawPayable1=await db.payable.findUniqueOrThrow({where:{purchaseDocumentId:BigInt(d1.id)}});
 const rawPayable2=await db.payable.findUniqueOrThrow({where:{purchaseDocumentId:BigInt(d2.id)}});
 const documentBad=mutation({supplierId,reference:'PUR-BAD',issuedOn:'2026-02-30',dueOn:'2026-11-10',total:'10'});
 await call('POST','/procurement/documents',actors.admin,documentBad,400);
 await call('POST','/procurement/documents',actors.seller,docInput,403);
 assert.equal((await response('POST','/procurement/documents',actors.admin,docInput,{origin:'https://wrong.invalid'})).statusCode,403);
 assert.equal((await response('POST','/procurement/documents',actors.admin,docInput,{'x-csrf-token':'invalid'})).statusCode,403);
 const receiptInput=mutation({supplierId,reference:'PUR-RECEIPT-1',receivedOn:'2026-11-01',lines:[{skuId:String(unit.id),quantity:'5',unitCost:'12.345678',lotCode:'LOT-EXPLICIT',expiresOn:'2027-01-01'},{skuId:String(kg.id),quantity:'1.125',unitCost:'100',expiresOn:'2027-01-01'}]});
 const r1=(await call('POST','/procurement/receipts',actors.admin,receiptInput,201)).receipt;
 assert.deepEqual(await call('POST','/procurement/receipts',actors.admin,receiptInput,201),{receipt:r1});
 // F2.2 (RF-VTO-02, RF-COM-08, RN-COM-04, D-89 a D-93): fecha obligatoria, la vendedora recibe sin costo y A/S cargan el costo pendiente.
 await call('POST','/procurement/receipts',actors.admin,mutation({supplierId,reference:'PUR-NO-EXPIRY',receivedOn:'2026-11-01',lines:[{skuId:String(kg.id),quantity:'1'}]}),400);
 await call('POST','/procurement/receipts',actors.seller,mutation({supplierId,reference:'PUR-SELLER-COST',receivedOn:today,lines:[{skuId:String(unit.id),quantity:'1',unitCost:'5',expiresOn:'2027-01-01'}]}),400);
 await call('POST','/procurement/receipts',actors.seller,mutation({supplierId,reference:'PUR-SELLER-OLD',receivedOn:'2026-11-01',lines:[{skuId:String(unit.id),quantity:'1',expiresOn:'2027-01-01'}]}),403);
 const sellerReceipt=(await call('POST','/procurement/receipts',actors.seller,mutation({supplierId,reference:null,noReference:true,receivedOn:today,lines:[{skuId:String(unit.id),quantity:'12',lotCode:'LOT-SELLER',expiresOn:'2027-01-01'},{skuId:String(kg.id),quantity:'0.5',expiresOn:'2027-02-01'}]}),201)).receipt;
 assert.equal(JSON.stringify(sellerReceipt).includes('unitCost'),false,'La vendedora no recibe costos');assert.equal(sellerReceipt.reference,null);
 assert(sellerReceipt.lines[1].internalLotCode.startsWith(`INT-${today.replaceAll('-','')}-`),'Lote interno sin código de proveedor');
 const sellerMine=await call('GET','/procurement/receipts/mine',actors.seller);assert.equal(JSON.stringify(sellerMine).includes('unitCost'),false);
 assert(sellerMine.receipts.some(r=>r.id===sellerReceipt.id));
 assert.deepEqual(Object.keys((await call('GET','/procurement/suppliers/options',actors.seller)).suppliers[0]).sort(),['id','name']);
 await call('GET','/procurement/receipts?pendingCost=true',actors.seller,undefined,403);
 assert((await call('GET','/procurement/receipts?pendingCost=true&pageSize=100',actors.admin)).receipts.some(r=>r.id===sellerReceipt.id&&r.pendingCost));
 const pendingLine=sellerReceipt.lines[0].id;
 await call('PATCH',`/procurement/receipts/${sellerReceipt.id}/lines/${pendingLine}/cost`,actors.seller,mutation({unitCost:'7'}),403);
 const costInput=mutation({unitCost:'7.5'});
 const costed=await call('PATCH',`/procurement/receipts/${sellerReceipt.id}/lines/${pendingLine}/cost`,actors.admin,costInput);
 assert.deepEqual(await call('PATCH',`/procurement/receipts/${sellerReceipt.id}/lines/${pendingLine}/cost`,actors.admin,costInput),costed);
 await call('PATCH',`/procurement/receipts/${sellerReceipt.id}/lines/${pendingLine}/cost`,actors.admin,mutation({unitCost:'8'}),409);
 assert.equal((await db.receiptLine.findUniqueOrThrow({where:{id:BigInt(pendingLine)}})).unitCost.toString(),'7.5');
 assert.equal(await db.stockMovement.count({where:{receiptLine:{receiptId:BigInt(sellerReceipt.id)}}}),2,'Cargar el costo no mueve stock');
 // Se anula (A/S) para que los saldos de stock de abajo sigan midiendo solo r1; la anulación compensa y conserva el costo cargado.
 await call('POST',`/procurement/receipts/${sellerReceipt.id}/cancel`,actors.seller,mutation(),403);
 await call('POST',`/procurement/receipts/${sellerReceipt.id}/cancel`,actors.admin,mutation());
 await call('PATCH',`/procurement/receipts/${sellerReceipt.id}/lines/${sellerReceipt.lines[1].id}/cost`,actors.admin,mutation({unitCost:'1'}),409);
 assert.equal(await db.purchaseDocument.count(),2,'Receiving goods creates no supplier debt');
 assert.equal(await db.accountMovement.count(),beforeMoney,'Receiving goods creates no payment');
 assert.equal(await stockSum(unit.id),'5');assert.equal(await stockSum(kg.id),'1.125');
 assert.equal((await db.sku.findUniqueOrThrow({where:{id:unit.id}})).sourceCost.toString(),'1.123456','Actual acquisition cost never overwrites imported source evidence');
 const originalLines=await db.receiptLine.findMany({where:{receiptId:BigInt(r1.id)},orderBy:{position:'asc'}});
 assert.equal(originalLines[0].unitCost.toString(),'12.345678');
 const lotRows=await db.lot.findMany({where:{skuId:{in:[unit.id,kg.id]}},orderBy:{id:'asc'}});
 // F2.2 (RF-VTO-02): sin código de proveedor, el lote lleva un código interno y la fecha de recepción; con código, no.
 assert(lotRows.some(l=>l.skuId===kg.id&&l.supplierCode===null&&/^INT-20261101-\d{6,}$/.test(l.internalCode??'')&&l.receivedOn!==null),'Lote interno con fecha de recepción');
 assert(lotRows.some(l=>l.skuId===unit.id&&l.supplierCode==='LOT-EXPLICIT'&&l.internalCode===null),'Con código de proveedor no se genera lote interno');
 await call('POST','/procurement/receipts',actors.admin,{...receiptInput,idempotencyKey:key()},409);
 await call('POST','/procurement/receipts',actors.admin,{...receiptInput,reference:'BAD-QUANTITY',idempotencyKey:key(),lines:[{skuId:String(unit.id),quantity:'0.5',unitCost:'1'}]},400);
 await call('POST','/procurement/receipts',actors.admin,{...receiptInput,reference:'BAD-PRECISION',idempotencyKey:key(),lines:[{skuId:String(kg.id),quantity:'0.0001',unitCost:'1'}]},400);
 const beforeLink=await db.stockMovement.count();
 const linked=await call('PATCH',`/procurement/receipts/${r1.id}/document`,actors.admin,mutation({purchaseDocumentId:d1.id}));
 assert.equal(linked.receipt.purchaseDocumentId,d1.id);assert.equal(await db.stockMovement.count(),beforeLink);assert.equal(await db.payable.count(),2);
 const otherDoc=await document(supplier2Id,'OTHER-SUPPLIER','20');
 await call('PATCH',`/procurement/receipts/${r1.id}/document`,actors.admin,mutation({purchaseDocumentId:otherDoc.id}),409);
 await call('POST',`/procurement/documents/${d1.id}/cancel`,actors.admin,mutation(),409);
 const payInput=mutation({supplierId,shiftId:shift1.id,components:[{method:'CASH',accountId:cash.id,amount:'100'},{method:'TRANSFER',accountId:bank.id,amount:'200',reference:'PUR-TRANSFER'}],allocations:[{payableId:String(rawPayable1.id),amount:'200'},{payableId:String(rawPayable2.id),amount:'100'}]});
 const payment=(await call('POST','/procurement/payments',actors.super,payInput,201)).payment;
 assert.deepEqual(await call('POST','/procurement/payments',actors.super,payInput,201),{payment});
 assert.equal(await balance(cash.id),'900.00');assert.equal(await balance(bank.id),'9800.00');
 const blockedDelete=await call('DELETE',`/accounts/${bank.id}`,actors.super,mutation(),409);assert.equal(blockedDelete.code,'ACCOUNT_HAS_LIVE_PAYMENTS');
 assert.equal((await db.account.findUniqueOrThrow({where:{id:BigInt(bank.id)}})).deletedAt,null);
 assert.equal((await payable(rawPayable1.id)).pending,'800.55');assert.equal((await payable(rawPayable2.id)).pending,'400.00');
 const ledger=await call('GET',`/procurement/suppliers/${supplierId}/ledger`,actors.super);assert.equal(ledger.balance,'1200.55');
 const due=await call('GET',`/procurement/payables?supplierId=${supplierId}&pendingOnly=true&dueBefore=2026-11-10`,actors.super);assert.equal(due.payables.length,2);
 await call('POST',`/procurement/documents/${d2.id}/cancel`,actors.admin,mutation(),409);
 const rollbackCounts={payments:await db.outgoingPayment.count(),movements:await db.accountMovement.count(),allocations:await db.payableAllocation.count()};
 await call('POST','/procurement/payments',actors.admin,mutation({supplierId,components:[{method:'TRANSFER',accountId:emptyBank.id,amount:'10'}],allocations:[{payableId:String(rawPayable1.id),amount:'10'}]}),409);
 assert.deepEqual({payments:await db.outgoingPayment.count(),movements:await db.accountMovement.count(),allocations:await db.payableAllocation.count()},rollbackCounts,'Insufficient funds rolls back the entire payment');
 await call('POST','/procurement/payments',actors.admin,mutation({supplierId,components:[{method:'TRANSFER',accountId:processor.id,amount:'10'}],allocations:[{payableId:String(rawPayable1.id),amount:'10'}]}),400);
 await call('POST','/cash/shifts/'+shift1.id+'/closing',actors.super,{idempotencyKey:key()}); // F1.2: cierre en dos pasos
 await call('POST','/cash/shifts/'+shift1.id+'/close',actors.super,{countedCash:'900',retainedCash:'900',idempotencyKey:key()});
 // F3.8 (decisión 1): el cierre cerró la sesión de quien abrió, empezó y confirmó (super) y las de Vendedor: se vuelve a ingresar.
 for(const name of ['super','seller']){await call('GET','/auth/me',actors[name],undefined,401);const r=await response('POST','/auth/login',null,{login:`purchase_${name}`,password});assert.equal(r.statusCode,200,r.body);actors[name]={...r.json(),cookie:String(r.headers['set-cookie']).split(';')[0]};}
 const closed=await db.shift.findUniqueOrThrow({where:{id:BigInt(shift1.id)}});
 // F1.2 (decisión de Agus): sin turno abierto la administración ya puede revertir efectivo; acá se revierte con el turno siguiente abierto.
 const shift2=(await call('POST','/cash/shifts',actors.super,await blindOpening(actors.super,cash.id,'900'))).shift;
 const reverse=mutation({shiftId:shift2.id});
 const reversed=await call('POST',`/procurement/payments/${payment.id}/reverse`,actors.super,reverse);
 assert.deepEqual(await call('POST',`/procurement/payments/${payment.id}/reverse`,actors.super,reverse),reversed);
 await call('POST',`/procurement/payments/${payment.id}/reverse`,actors.super,mutation({shiftId:shift2.id}),409);
 assert.equal(await balance(cash.id),'1000.00');assert.equal(await balance(bank.id),'10000.00');
 assert.deepEqual(await db.shift.findUniqueOrThrow({where:{id:BigInt(shift1.id)}}),closed,'Reversal leaves prior closed shift snapshot intact');
 assert.equal((await call('GET','/cash/shifts/current',actors.super)).shift.expectedCash,'1000.00');
 assert.equal((await payable(rawPayable1.id)).pending,'1000.55');
 const cancelledReceipt=await call('POST',`/procurement/receipts/${r1.id}/cancel`,actors.admin,mutation());assert(cancelledReceipt.receipt.cancelledAt);
 assert.equal(await stockSum(unit.id),'0');assert.equal(await stockSum(kg.id),'0');
 assert.deepEqual(await db.receiptLine.findMany({where:{receiptId:BigInt(r1.id)},orderBy:{position:'asc'}}),originalLines,'Receipt cancellation preserves quantities/costs/lot references');
 await call('POST',`/procurement/documents/${d1.id}/cancel`,actors.admin,mutation());
 assert.equal((await db.purchaseDocument.findUniqueOrThrow({where:{id:BigInt(d1.id)}})).total.toFixed(2),'1000.55');
 assert(!(await call('GET',`/procurement/payables?supplierId=${supplierId}&pendingOnly=true`,actors.super)).payables.some(p=>p.id===String(rawPayable1.id)));
 // Two administrators racing to settle the same balance must never overpay it.
 const racingDoc=await document(supplierId,'PUR-RACE','50');const racingDebt=await db.payable.findUniqueOrThrow({where:{purchaseDocumentId:BigInt(racingDoc.id)}});
 const bank2=await account('PUR_BANK2','BANK');
 const raceInput=(accountId)=>mutation({supplierId,components:[{method:'TRANSFER',accountId,amount:'50'}],allocations:[{payableId:String(racingDebt.id),amount:'50'}]});
 const race=await Promise.all([response('POST','/procurement/payments',actors.super,raceInput(bank.id)),response('POST','/procurement/payments',actors.admin,raceInput(bank2.id))]);
 assert.equal(race.filter(r=>r.statusCode===201).length,1,race.map(r=>r.body).join('\n'));assert(race.some(r=>r.statusCode>=400&&r.statusCode<500));
 assert.equal((await payable(racingDebt.id)).pending,'0.00');
 // Payment and document cancellation must serialize on the obligation, beyond account locks.
 const cancelRaceDoc=await document(supplierId,'PUR-CANCEL-RACE','25');const cancelRaceDebt=await db.payable.findUniqueOrThrow({where:{purchaseDocumentId:BigInt(cancelRaceDoc.id)}});
 const cancelRace=await Promise.all([response('POST',`/procurement/documents/${cancelRaceDoc.id}/cancel`,actors.super,mutation()),response('POST','/procurement/payments',actors.admin,mutation({supplierId,components:[{method:'TRANSFER',accountId:bank2.id,amount:'25'}],allocations:[{payableId:String(cancelRaceDebt.id),amount:'25'}]}))]);
 const cancelRaceState=await db.purchaseDocument.findUniqueOrThrow({where:{id:BigInt(cancelRaceDoc.id)}});
 const liveAllocationCount=await db.payableAllocation.count({where:{payableId:cancelRaceDebt.id,payment:{reversedAt:null}}});
 assert(!(cancelRaceState.cancelledAt&&liveAllocationCount),'A cancelled document must not retain a live payment');
 assert.equal(cancelRace.filter(r=>r.statusCode>=200&&r.statusCode<300).length,1,cancelRace.map(r=>r.body).join('\n'));
 assert(cancelRace.some(r=>r.statusCode===409));
 // Database uniqueness, rather than an actor/account lock, arbitrates simultaneous root categories.
 const categoryRace=await Promise.all([response('POST','/expenses/categories',actors.super,mutation({name:'Concurrent root category'})),response('POST','/expenses/categories',actors.admin,mutation({name:'concurrent ROOT category'}))]);
 assert.equal(categoryRace.filter(r=>r.statusCode===201).length,1,categoryRace.map(r=>r.body).join('\n'));assert.equal(categoryRace.filter(r=>r.statusCode===409).length,1);
 assert.equal(await db.expenseCategory.count({where:{nameKey:'0:concurrent root category'}}),1);
 // Expenses accrue independently, then use the same outgoing payment/application engine.
 const category=(await call('POST','/expenses/categories',actors.admin,mutation({name:'Utilities'}),201)).category;
 const child=(await call('POST','/expenses/categories',actors.admin,mutation({name:'Electricity',parentId:category.id}),201)).category;
 const expenseInput=mutation({categoryId:child.id,reference:'EXP-POWER-1',description:'Synthetic electricity invoice',incurredOn:'2026-11-01',dueOn:'2026-11-15',total:'123.45'});
 const moneyBeforeExpense=await db.accountMovement.count(), stockBeforeExpense=await db.stockMovement.count();
 const expense=(await call('POST','/expenses',actors.admin,expenseInput,201)).expense;
 assert.deepEqual(await call('POST','/expenses',actors.admin,expenseInput,201),{expense});
 assert.equal(await db.accountMovement.count(),moneyBeforeExpense);assert.equal(await db.stockMovement.count(),stockBeforeExpense);
 const expenseDebt=await db.payable.findUniqueOrThrow({where:{expenseId:BigInt(expense.id)}});
 const expensePayment=(await call('POST','/procurement/payments',actors.admin,mutation({components:[{method:'TRANSFER',accountId:bank.id,amount:'85'}],allocations:[{payableId:String(expenseDebt.id),amount:'85'}]}),201)).payment;
 assert.equal((await payable(expenseDebt.id)).pending,'38.45');
 await call('POST',`/expenses/${expense.id}/cancel`,actors.admin,mutation(),409);
 await call('POST',`/procurement/payments/${expensePayment.id}/reverse`,actors.admin,mutation());
 await call('POST',`/expenses/${expense.id}/cancel`,actors.admin,mutation());
 assert.equal((await db.expense.findUniqueOrThrow({where:{id:BigInt(expense.id)}})).total.toFixed(2),'123.45');
 assert(!(await call('GET','/procurement/payables?pendingOnly=true',actors.admin)).payables.some(p=>p.id===String(expenseDebt.id)));
 await call('PATCH',`/expenses/categories/${child.id}`,actors.admin,mutation({active:false}));
 await call('POST','/expenses',actors.admin,{...expenseInput,reference:'EXP-INACTIVE',idempotencyKey:key()},409);
 // Retiring a supplier must not strand an already-existing payable.
 const historic=await document(supplier2Id,'PUR-HISTORY','10');const historicDebt=await db.payable.findUniqueOrThrow({where:{purchaseDocumentId:BigInt(historic.id)}});
 const historicReceipt=(await call('POST','/procurement/receipts',actors.admin,mutation({supplierId:supplier2Id,purchaseDocumentId:historic.id,reference:'PUR-HISTORIC-RECEIPT',receivedOn:'2026-11-01',lines:[{skuId:String(unit.id),quantity:'1',unitCost:'1',expiresOn:'2027-01-01'}]}),201)).receipt;
 await call('DELETE',`/people/${person2.id}`,actors.admin,{reason},204);
 await call('PATCH',`/procurement/receipts/${historicReceipt.id}/document`,actors.admin,mutation({purchaseDocumentId:null}));
 assert.equal((await db.receipt.findUniqueOrThrow({where:{id:BigInt(historicReceipt.id)}})).purchaseDocumentId,null,'Retired suppliers still permit audited unlink corrections');
 await call('POST','/procurement/receipts',actors.admin,mutation({supplierId:supplier2Id,reference:'PUR-INACTIVE-NEW',receivedOn:'2026-11-01',lines:[{skuId:String(unit.id),quantity:'1',unitCost:'1'}]}),409);
 await call('POST',`/procurement/receipts/${historicReceipt.id}/cancel`,actors.admin,mutation());
 await call('POST','/procurement/payments',actors.admin,mutation({supplierId:supplier2Id,components:[{method:'TRANSFER',accountId:bank.id,amount:'10'}],allocations:[{payableId:String(historicDebt.id),amount:'10'}]}),201);
 assert.equal((await payable(historicDebt.id)).pending,'0.00');
 assert(await db.auditEvent.count({where:{reason}})>10,'Every business mutation has an auditable author/reason');
 // F2.4 (D-115): dos revisiones diarias a la vez sobre una base nueva: corre una sola y queda una sola ejecución del día.
 const reviewNow = new Date();
 const reviews = await Promise.all([runDailyReview(db, reviewNow, true), runDailyReview(db, reviewNow, true)]);
 assert.equal(reviews.filter(review => review.ran).length, 1, 'Solo una revisión corre');
 assert.equal(await db.scheduledRun.count({ where: { job: 'DAILY_REVIEW', result: 'OK' } }), 1);
 assert.deepEqual(await runDailyReview(db, reviewNow, true), { ran: false }, 'Con una OK de hoy, Reintentar no repite');
 // D-118: "Reintentar" por HTTP (A y S) queda en la auditoría con quien lo tocó; la vendedora recibe 403.
 await call('POST','/tasks/daily-review/run',actors.seller,undefined,403);
 await call('POST','/tasks/daily-review/run',actors.admin,undefined);
 assert.equal(await db.auditEvent.count({ where: { action: 'task.review.run', actorId: BigInt(actors.admin.user.id) } }), 1, 'Reintentar queda auditado con el autor');
 // D-120: la fecha de una tarea manual va de hoy a un año adelante.
 await call('POST','/tasks',actors.seller,{ title: 'Tarea con fecha pasada', taskDate: '2020-01-01', idempotencyKey: key() },400);
 await call('POST','/tasks',actors.seller,{ title: 'Tarea de hoy', idempotencyKey: key() },201);
 // F2.6: baja por merma y ajuste por conteo por HTTP, con permisos y concurrencia.
 const woReceipt=(await call('POST','/procurement/receipts',actors.admin,mutation({supplierId,reference:'PUR-WRITE-OFF',receivedOn:today,lines:[{skuId:String(unit.id),quantity:'5',unitCost:'200',expiresOn:'2027-02-01'}]}),201)).receipt;
 const woLot=String((await db.receiptLine.findFirstOrThrow({where:{receiptId:BigInt(woReceipt.id)}})).lotId);
 // CP-SEG-01: un costo mandado por la vendedora da 400; su respuesta no trae costos.
 await call('POST','/stock/write-offs',actors.seller,{lotId:woLot,quantity:'1',reason:'BROKEN',unitCost:'1',idempotencyKey:key()},400);
 // Dos bajas de 3 sobre un lote de 5, a la vez: una sola entra, la otra da 409 y el lote nunca queda negativo.
 const racing=await Promise.all([response('POST','/stock/write-offs',actors.seller,{lotId:woLot,quantity:'3',reason:'EXPIRED',idempotencyKey:key()}),response('POST','/stock/write-offs',actors.admin,{lotId:woLot,quantity:'3',reason:'BROKEN',idempotencyKey:key()})]);
 assert.deepEqual(racing.map(r=>r.statusCode).sort(),[201,409],racing.map(r=>r.body).join(' | '));
 if(racing[0].statusCode===201) assert.equal(/cost/i.test(racing[0].body),false,'La vendedora (racing[0]) no recibe costos'); else assert.match(racing[1].body,/unitCost/,'Administración sí recibe el costo');
 // CP-SEG-01 fuera de la carrera (`revisor` M-4): una baja de la vendedora nunca trae costos.
 const sellerLot=String((await db.receiptLine.findFirstOrThrow({where:{receiptId:BigInt((await call('POST','/procurement/receipts',actors.admin,mutation({supplierId,reference:'PUR-WRITE-OFF-2',receivedOn:today,lines:[{skuId:String(unit.id),quantity:'2',unitCost:'50',expiresOn:'2027-02-01'}]}),201)).receipt.id)}})).lotId);
 const sellerWriteOff=await response('POST','/stock/write-offs',actors.seller,{lotId:sellerLot,quantity:'1',reason:'BROKEN',idempotencyKey:key()});
 assert.equal(sellerWriteOff.statusCode,201,sellerWriteOff.body); assert.equal(/cost/i.test(sellerWriteOff.body),false,'La vendedora no recibe costos');
 for(const path of ['/stock/write-offs','/stock/control']) await call('GET',path,actors.seller,undefined,403);
 // D-126 por HTTP: completar el costo de una baja es de A y S; campos de más o un costo que no es texto dan 400; una baja
 // que ya tiene costo da 409.
 const costedId=JSON.parse(sellerWriteOff.body).writeOff.id;
 await call('POST',`/stock/write-offs/${costedId}/cost`,actors.seller,{unitCost:'1',reason:'Costo ficticio',idempotencyKey:key()},403);
 await call('POST',`/stock/write-offs/${costedId}/cost`,actors.admin,{unitCost:'1',reason:'Costo ficticio',totalCost:'1',idempotencyKey:key()},400);
 await call('POST',`/stock/write-offs/${costedId}/cost`,actors.admin,{unitCost:1,reason:'Costo ficticio',idempotencyKey:key()},400);
 await call('POST',`/stock/write-offs/${costedId}/cost`,actors.admin,{unitCost:'1',reason:'Costo ficticio',idempotencyKey:key()},409);
 assert.equal((await call('GET',`/stock/write-offs?month=${today.slice(0,7)}`,actors.admin)).writeOffs.length,2);
 // Antes de la apertura de stock, el conteo no se puede usar (D-103); la vendedora recibe 403.
 await call('POST','/stock/counts',actors.seller,{lines:[{skuId:String(unit.id),counted:'1'}],reason:'Conteo ficticio',idempotencyKey:key()},403);
 await call('POST','/stock/counts',actors.admin,{lines:[{skuId:String(unit.id),counted:'1'}],reason:'Conteo ficticio',idempotencyKey:key()},409);
 const warehouse=await db.warehouse.findUniqueOrThrow({where:{name:'Depósito principal'}});
 await db.$transaction(tx=>openStock(tx,{skuId:kg.id,quantity:'2.5',cutoff:new Date(Date.now()-60000),sourceKey:'verify-procurement:kg',warehouseId:warehouse.id}));
 // Un conteo y una baja del mismo producto a la vez: se serializan por el SKU y el total queda exacto.
 const kgLot=String((await db.lot.findFirstOrThrow({where:{skuId:kg.id,origin:'OPENING'}})).id);
 const both=await Promise.all([response('POST','/stock/counts',actors.admin,{lines:[{skuId:String(kg.id),counted:'2'}],reason:'Comparación semanal ficticia',idempotencyKey:key()}),response('POST','/stock/write-offs',actors.seller,{lotId:kgLot,quantity:'0.5',reason:'BROKEN',idempotencyKey:key()})]);
 assert.equal(both[0].statusCode,201,both[0].body);
 if(both[1].statusCode===201) assert.ok(['1.5','2'].includes(await stockSum(kg.id)),'Total después de conteo y baja'); else assert.equal(both[1].statusCode,409,both[1].body);
 assert.ok(await db.auditEvent.count({where:{action:'stock.adjusted'}})>=1);
 await assertLotConsistency(db, 'verify-procurement.mjs');
 console.log('PASS: MySQL purchases/receipts/payables/expenses, no double stock/debt/cash, exact costs and quantities, linking, partial mixed payments, due agenda and ledger, reversed payments across closed cash shifts, compensating cancellation, concurrent settlement, rollback, historical supplier references, role/Origin/CSRF controls.');
} finally {await app.close();await db.$disconnect();}
