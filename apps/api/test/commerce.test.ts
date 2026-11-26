import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { registerCommerce } from '../src/commerce/routes.js';
import { calculateQuote, CommerceError, businessDate, saleBusinessDate, saleDateRule, pickPaymentRule, registeredToday, type PricedSku, type PaymentRule } from '../src/commerce/calculation.js';
import type { AuthStore } from '../src/auth/store.js';
import { prismaCommerceStore } from '../src/commerce/store.js';
import { salesScope } from '../src/commerce/sales-query.js';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { CommerceStore, SaleInput } from '../src/commerce/types.js';

const skus:PricedSku[]=[{id:'1',name:'Synthetic granel',unit:'KG',price:'12345',stock:'0.1001'},{id:'2',name:'Synthetic unidad',unit:'UNIT',price:'2000',stock:'3.5'}];
// F1.4 (RF-PRE-04): el descuento manual siempre lleva motivo.
const base:SaleInput={lines:[{skuId:'1',quantity:'0.125',manualDiscountPercent:'10'},{skuId:'2',quantity:'2'}],payments:[],discountReason:'Motivo ficticio'};
const throwsCode=(code:string)=>(e:unknown)=>e instanceof CommerceError&&e.code===code;

test('fecha de comprobante admite pasado sin límite de antigüedad y rechaza futuro o días imposibles',()=>{
 for(const date of ['1000-01-01','1990-02-28','2024-02-29','2026-11-03']) assert.equal(saleBusinessDate(date,'2026-11-03'),date);
 for(const date of ['0999-01-01','2026-02-29','2026-11-04','2026-1-01','']) assert.throws(()=>saleBusinessDate(date,'2026-11-03'),throwsCode('INVALID_SALE_DATE'));
 assert.equal(saleBusinessDate(undefined,'2026-11-03'),'2026-11-03');
 assert.equal(registeredToday(new Date('2026-11-03T03:00:00Z'),'2026-11-03'),true);
 assert.equal(registeredToday(new Date('2026-11-03T02:59:59Z'),'2026-11-03'),false);
 const quote=calculateQuote({...base,businessDate:'2020-01-01'},skus,'0','0');
 assert.notEqual(quote.quoteHash,calculateQuote({...base,businessDate:'2020-01-02'},skus,'0','0').quoteHash);
});

test('descuento de venta compite con lista, manual y efectivo sin acumular y queda ligado a la cotización',()=>{
 const input={...base,saleDiscountPercent:'15'};
 const quote=calculateQuote(input,skus,'5','0');
 assert.ok(quote.lines.every(line=>line.discountPercent==='15'&&line.discountSource==='SALE_MANUAL'));
 assert.equal(quote.lines[1]!.netAmount,'3400');
 const best=calculateQuote({...input,lines:[{skuId:'2',quantity:'1',manualDiscountPercent:'20'}]},skus,'5','0');
 assert.equal(best.lines[0]!.discountPercent,'20');
 const cash=calculateQuote({...input,lines:[{skuId:'2',quantity:'1'}],payments:[{method:'CASH',accountId:'1',amount:'1600'}]},skus,'5','20');
 assert.equal(cash.lines[0]!.discountSource,'CASH_POLICY');assert.equal(cash.total,'1600.00');
 assert.notEqual(quote.quoteHash,calculateQuote({...input,saleDiscountPercent:'16'},skus,'5','0').quoteHash);
 for(const value of ['101','-1','1.0000001'])assert.throws(()=>calculateQuote({...base,saleDiscountPercent:value},skus,'0','0'),throwsCode('INVALID_PERCENT'));
});

// La ruta valida forma y tipos; el tope y la fecha según el rol (D-30, D-40) los controla el store y se prueban aparte.
test('ADMIN y SELLER: la ruta de cotización acepta fecha pasada con motivo y descuento puntual, y valida tipos',async()=>{
 for(const role of ['ADMIN','SELLER'] as const){
  const auth=authFixture(role),commerce=commerceFixture();
  const app=buildApp({checkDatabase:async()=>{},auth:{store:auth.store,publicOrigin:'https://indecia.test',secureCookies:true},commerce:commerce.store});
  try{
   const payload={...base,businessDate:'2020-01-01',businessDateReason:'Venta ficticia olvidada',saleDiscountPercent:'12'};
   const result=await app.inject({method:'POST',url:'/sales/quote',headers:auth.headers,payload});
   assert.equal(result.statusCode,200);assert.equal(result.json().lines[0].discountPercent,'12');
   for(const fields of [{businessDate:20200101},{saleDiscountPercent:12},{businessDate:'2099-01-01'},{businessDate:'2026-02-30'},{saleDiscountPercent:'101'}]) assert.equal((await app.inject({method:'POST',url:'/sales/quote',headers:auth.headers,payload:{...payload,...fields}})).statusCode,400);
   assert.equal((await app.inject({method:'POST',url:'/sales',headers:auth.headers,payload:{...payload,shiftId:'1',idempotencyKey:'date-discount-123',quoteHash:result.json().quoteHash}})).statusCode,200);
   // F1.6: el pedido del ticket por correo va al confirmar (booleano), nunca en la vista previa.
   assert.equal((await app.inject({method:'POST',url:'/sales',headers:auth.headers,payload:{...payload,shiftId:'1',idempotencyKey:'ticket-email-123',quoteHash:result.json().quoteHash,sendTicketEmail:true}})).statusCode,200);
   assert.equal((await app.inject({method:'POST',url:'/sales',headers:auth.headers,payload:{...payload,shiftId:'1',idempotencyKey:'ticket-email-124',quoteHash:result.json().quoteHash,sendTicketEmail:'true'}})).statusCode,400);
   assert.equal((await app.inject({method:'POST',url:'/sales/quote',headers:auth.headers,payload:{...payload,sendTicketEmail:true}})).statusCode,400);
  } finally {await app.close();}
 }
});

test('sales query routes validate filters and preserve authenticated seller scope',async()=>{
 for(const role of ['ADMIN','SELLER'] as const){
  const auth=authFixture(role),commerce=commerceFixture();
  commerce.store.sales=async(query,actor)=>{const scope=salesScope(query,actor,'2026-11-03');return{scope:{...scope,ownSellerId:scope.ownSellerId?.toString()},sales:[]};};
  const app=buildApp({checkDatabase:async()=>{},auth:{store:auth.store,publicOrigin:'https://indecia.test',secureCookies:true},commerce:commerce.store});
  try{
   assert.equal((await app.inject({method:'GET',url:'/sales'})).statusCode,401);
   const filtered=await app.inject({method:'GET',url:'/sales?from=2026-10-01&to=2026-11-30&state=active&page=2',headers:auth.headers});
   assert.equal(filtered.statusCode,200);
   const scope=filtered.json().scope;
   assert.equal(scope.page,2);
   assert.equal(scope.from,role==='SELLER'?'2026-11-03':'2026-10-01');
   assert.equal((await app.inject({method:'GET',url:'/sales?source=archive&from=2026-10-01&to=2026-11-30',headers:auth.headers})).statusCode,role==='SELLER'?403:200);
   assert.equal((await app.inject({method:'GET',url:'/sales',headers:auth.headers})).statusCode,role==='SELLER'?200:400,'D-36: administración sin período');
   for(const query of ['state=unknown','source=all','pageSize=101','from=2026-02-30','from=2026-11-03&to=2026-11-01'])assert.equal((await app.inject({method:'GET',url:`/sales?${query}`,headers:auth.headers})).statusCode,400,query);
   // AJV elimina campos extra; un sellerId inventado nunca reemplaza al actor.
   const extra=await app.inject({method:'GET',url:'/sales?sellerId=123&from=2026-10-01&to=2026-11-30',headers:auth.headers});
   assert.equal(extra.statusCode,200);
   assert.equal(extra.json().scope.sellerId,undefined);
  }finally{await app.close();}
 }
});

test('sale calculation uses exact granel quantities and greatest eligible per-line discount, then rounds total once',()=>{
 const quote=calculateQuote(base,skus,'5','0');
 assert.equal(quote.subtotal,'5188.8125');assert.equal(quote.total,'5188.00');assert.equal(quote.roundingAdjustment,'-0.8125');
 assert.equal(quote.lines[0]!.discountSource,'MANUAL');assert.equal(quote.lines[0]!.discountPercent,'10');
 assert.equal(quote.lines[1]!.discountSource,'CUSTOMER_LIST');assert.equal(quote.lines[1]!.netAmount,'3800');
 assert.equal(quote.lines[0]!.stockAfter,'-0.0249');assert.equal(quote.lines[0]!.negativeStock,true);
 assert.equal(quote.lines[1]!.stockAfter,'1.5');
 assert.equal(calculateQuote({lines:[{skuId:'2',quantity:'1'}],payments:[]},[{...skus[1]!,price:'10.50'}],'0','0').total,'10.00');
});

// CA-VEN-04 / RN-VEN-01: el total se redondea una sola vez y siempre hacia abajo, a favor del cliente.
test('CA-VEN-04: el total se redondea hacia abajo a pesos enteros',()=>{
 const priced=(price:string,quantity='1',unit:'UNIT'|'KG'='UNIT')=>calculateQuote({lines:[{skuId:'9',quantity}],payments:[]},[{id:'9',name:'Synthetic',unit,price,stock:'100'}],'0','0');
 for(const [price,total,adjustment] of [['12345.80','12345.00','-0.8'],['12345.50','12345.00','-0.5'],['12345.999','12345.00','-0.999'],['12345','12345.00','0']] as const){
  const quote=priced(price);
  assert.equal(quote.total,total,price);assert.equal(quote.roundingAdjustment,adjustment,price);
 }
 // Granel por debajo de $1: el total queda en $0 (caso límite aceptado en el plan de F1.1).
 const zero=priced('1','0.75','KG');assert.equal(zero.total,'0.00');assert.equal(zero.pending,'0.00');
 // Con total $0, cualquier pago es sobrepago; la confirmación lo rechaza con OVERPAYMENT.
 const zeroPaid=calculateQuote({lines:[{skuId:'9',quantity:'0.75'}],payments:[{method:'CASH',accountId:'1',amount:'1'}]},[{id:'9',name:'Synthetic',unit:'KG',price:'1',stock:'100'}],'0','0');
 assert.equal(zeroPaid.total,'0.00');assert.equal(zeroPaid.overpaid,'1.00');
});

test('descuento por medio: un pago igual al total truncado califica',()=>{
 // 1000,60 con 10 % = 900,54: hacia abajo da 900; con HALF_UP habría exigido 901 y perdía el descuento.
 const quote=calculateQuote({lines:[{skuId:'9',quantity:'1'}],payments:[{method:'CASH',accountId:'1',amount:'900'}]},[{id:'9',name:'Synthetic',unit:'UNIT',price:'1000.60',stock:'10'}],'0','10');
 assert.equal(quote.cashDiscountEligible,true);assert.equal(quote.total,'900.00');assert.equal(quote.pending,'0.00');assert.equal(quote.overpaid,'0.00');
 // Un centavo menos no alcanza: no califica, el total es el completo truncado (1000) y queda saldo.
 const short=calculateQuote({lines:[{skuId:'9',quantity:'1'}],payments:[{method:'CASH',accountId:'1',amount:'899.99'}]},[{id:'9',name:'Synthetic',unit:'UNIT',price:'1000.60',stock:'10'}],'0','10');
 assert.equal(short.cashDiscountEligible,false);assert.equal(short.total,'1000.00');assert.equal(short.pending,'100.01');
});

test('cash discount requires full qualifying payment and never stacks; mixed card or partial payments do not qualify',()=>{
 const lines=[{skuId:'2',quantity:'1'}];
 const cash=calculateQuote({lines,payments:[{method:'CASH',accountId:'1',amount:'900'},{method:'TRANSFER',accountId:'2',amount:'900'}]},skus,'5','10');
 assert.equal(cash.total,'1800.00');assert.equal(cash.cashDiscountEligible,true);assert.equal(cash.pending,'0.00');
 const mixed=calculateQuote({lines,payments:[{method:'CASH',accountId:'1',amount:'900'},{method:'DEBIT',accountId:'3',amount:'900'}]},skus,'5','10');
 assert.equal(mixed.total,'1900.00');assert.equal(mixed.cashDiscountEligible,false);assert.equal(mixed.pending,'100.00');
 const partial=calculateQuote({lines,payments:[{method:'CASH',accountId:'1',amount:'1000'}]},skus,'0','10');assert.equal(partial.total,'2000.00');assert.equal(partial.cashDiscountEligible,false);
 const overpaid=calculateQuote({lines,payments:[{method:'CASH',accountId:'1',amount:'2000'}]},skus,'0','10');assert.equal(overpaid.total,'1800.00');assert.equal(overpaid.overpaid,'200.00');
});

test('quote fingerprint excludes confirmation-only fields while detecting pricing and sale changes',()=>{
 const quote=calculateQuote(base,skus,'5','0');
 const confirmation={...base,quoteHash:quote.quoteHash,shiftId:'42',idempotencyKey:'synthetic-identity-123'};
 assert.equal(calculateQuote(confirmation,skus,'5','0').quoteHash,quote.quoteHash);
 assert.notEqual(calculateQuote(base,[{...skus[0]!,price:'12346'},skus[1]!],'5','0').quoteHash,quote.quoteHash);
 assert.notEqual(calculateQuote({...base,customerId:'2'},skus,'5','0').quoteHash,quote.quoteHash);
 assert.equal(calculateQuote(base,[{...skus[0]!,stock:'99'},skus[1]!],'5','0').quoteHash,quote.quoteHash);
});

test('invalid quantities, pending units, zero prices and unrepresentable intermediates fail before writes',()=>{
 assert.throws(()=>calculateQuote({lines:[{skuId:'2',quantity:'1.1'}],payments:[]},skus,'0','0'),throwsCode('INVALID_QUANTITY'));
 assert.throws(()=>calculateQuote({lines:[{skuId:'1',quantity:'0.0001'}],payments:[]},skus,'0','0'),throwsCode('INVALID_QUANTITY'));
 assert.throws(()=>calculateQuote(base,[{...skus[0]!,unit:'PENDING'},skus[1]!],'0','0'),throwsCode('PRODUCT_UNIT_PENDING'));
 assert.throws(()=>calculateQuote(base,[{...skus[0]!,price:'0'},skus[1]!],'0','0'),throwsCode('ZERO_PRICE'));
 assert.throws(()=>calculateQuote({lines:[{skuId:'2',quantity:'999999999999',manualDiscountPercent:'100'}],payments:[],discountReason:'Motivo ficticio'},[{...skus[1]!,price:'999999999999'}],'0','0'),throwsCode('SALE_LINE_TOO_LARGE'));
 assert.equal(businessDate(new Date('2026-11-02T01:00:00Z')),'2026-11-01');
});

function authFixture(role:'SELLER'|'ADMIN'='SELLER') {
 const token='1'.repeat(64),tokenHash=createHash('sha256').update(token).digest('hex'),csrf='2'.repeat(64);
 const user={id:1n,login:'synthetic',active:true,passwordHash:'not-used',mustChangePassword:false,role:{code:role}};
 const store:AuthStore={findUser:async()=>null,findSession:async h=>h===tokenHash?{tokenHash,csrfToken:csrf,id:1n,createdAt:new Date(),lastSeenAt:new Date(),expiresAt:new Date(Date.now()+60000),revokedAt:null,user}:null,createSession:async()=>false,revokeSession:async()=>{},changePassword:async()=>false,consumeLoginAttempt:async()=>true,listUsers:async()=>[],createUser:async()=>null,updateUser:async()=>null};
 return {store,headers:{origin:'https://indecia.test',cookie:`indecia_session=${token}`,'x-csrf-token':csrf}};
}
function commerceFixture(){
 const calls:{quote:number;confirm:number;collect:number}={quote:0,confirm:0,collect:0};
 const store:CommerceStore={quote:async input=>{calls.quote++;return calculateQuote(input,skus,'0','0');},confirm:async()=>{calls.confirm++;return{sale:{id:'1'}};},collect:async()=>{calls.collect++;return{payment:{id:'1'}};},sales:async()=>({sales:[]}),sale:async()=>({sale:null}),collections:async()=>({collectibles:[]}),payments:async()=>({payments:[]}),customers:async()=>({customers:[]}),options:async()=>({accounts:[]}),policy:async()=>({cashDiscountPercent:'0'}),setPolicy:async value=>({cashDiscountPercent:value})};
 return{store,calls};
}

test('tickets y correo requieren sesión, alcance del actor, CSRF y cuerpo estricto',async()=>{
 const auth=authFixture(),commerce=commerceFixture();let queued=0;
 commerce.store.ticket=async(id,actor)=>({ticket:{saleId:id},actor:String(actor.id)});
 commerce.store.requestTicketEmail=async()=>{queued++;return{status:'PENDING'};};
 const app=buildApp({checkDatabase:async()=>{},auth:{store:auth.store,publicOrigin:'https://indecia.test',secureCookies:true},commerce:commerce.store});
 try{
  assert.equal((await app.inject({method:'GET',url:'/sales/1/ticket'})).statusCode,401);
  const viewed=await app.inject({method:'GET',url:'/sales/1/ticket',headers:auth.headers});assert.equal(viewed.statusCode,200);assert.equal(viewed.json().actor,'1');
  assert.equal((await app.inject({method:'POST',url:'/sales/1/ticket/email',headers:{...auth.headers,'x-csrf-token':'bad'},payload:{}})).statusCode,403);
  for(const payload of [{recipient:123},{retry:'true'},{actorId:'7'},{from:'attacker@example.com'}])assert.equal((await app.inject({method:'POST',url:'/sales/1/ticket/email',headers:auth.headers,payload})).statusCode,400);
  assert.equal(queued,0);
  assert.equal((await app.inject({method:'POST',url:'/sales/1/ticket/email',headers:auth.headers,payload:{recipient:'a@example.com'}})).statusCode,200);assert.equal(queued,1);
 }finally{await app.close();}
});

test('commerce routes require session, Origin and CSRF before monetary operations',async()=>{
 const auth=authFixture(),commerce=commerceFixture();const app=buildApp({checkDatabase:async()=>{},auth:{store:auth.store,publicOrigin:'https://indecia.test',secureCookies:true}});
 registerCommerce(app,{store:commerce.store,currentUser:()=>({id:1n,role:{code:'SELLER'}})});
 try{
  assert.equal((await app.inject({method:'POST',url:'/sales/quote',payload:base})).statusCode,403);
  assert.equal((await app.inject({method:'POST',url:'/sales/quote',headers:{origin:auth.headers.origin},payload:base})).statusCode,401);
  assert.equal((await app.inject({method:'POST',url:'/sales/quote',headers:{...auth.headers,'x-csrf-token':'bad'},payload:base})).statusCode,403);
  const good=await app.inject({method:'POST',url:'/sales/quote',headers:auth.headers,payload:base});assert.equal(good.statusCode,200);assert.equal(commerce.calls.quote,1);
  // F1.4: el descuento fijo por efectivo se reemplazó por reglas por medio; la ruta vieja ya no existe.
  assert.equal((await app.inject({method:'PATCH',url:'/commerce/policy',headers:auth.headers,payload:{cashDiscountPercent:'5',reason:'synthetic'}})).statusCode,404);
 }finally{await app.close();}
});

test('commerce rejects numeric amounts/identities, coercible installments and unknown privileged fields before store calls',async()=>{
 const auth=authFixture(),commerce=commerceFixture();const app=buildApp({checkDatabase:async()=>{},auth:{store:auth.store,publicOrigin:'https://indecia.test',secureCookies:true}});
 registerCommerce(app,{store:commerce.store,currentUser:()=>({id:1n,role:{code:'SELLER'}})});
 try{
  for(const payload of [
   {...base,total:'0'},
   {...base,lines:[{skuId:1,quantity:'1'}]},
   {...base,lines:[{skuId:'1',quantity:1}]},
   {...base,payments:[{method:'CASH',accountId:'1',amount:100}]},
   {...base,payments:[{method:'CREDIT',accountId:'1',amount:'100',installments:'3'}]},
   {...base,lines:[{skuId:'1',quantity:'1',unitPrice:'1'}]},
  ])assert.equal((await app.inject({method:'POST',url:'/sales/quote',headers:auth.headers,payload})).statusCode,400);
  assert.equal(commerce.calls.quote,0);
  const payment=await app.inject({method:'POST',url:'/payments',headers:auth.headers,payload:{shiftId:'1',idempotencyKey:'synthetic-identity-123',components:[{method:'CASH',accountId:'1',amount:'10'}],allocations:[{collectibleId:'1',amount:10}]}});assert.equal(payment.statusCode,400);assert.equal(commerce.calls.collect,0);
 }finally{await app.close();}
});


test('discount configuration rejects blank audit reasons before writing configuration',async()=>{
 const store=prismaCommerceStore({} as PrismaClient);
 await assert.rejects(()=>store.createDiscountRule!({weekdays:[4],percent:'5',reason:'   ',idempotencyKey:'rule-blank-123'},{id:1n,role:{code:'ADMIN'}}),throwsCode('REASON_REQUIRED'));
 await assert.rejects(()=>store.setParameter!('sale.manualDiscount.sellerMaxPercent',{value:'10',reason:'  ',idempotencyKey:'param-blank-123'},{id:1n,role:{code:'ADMIN'}}),throwsCode('REASON_REQUIRED'));
});

test('financial corrections require privileged session and reject untrusted fields before store calls',async()=>{
 let calls=0;
 for(const role of ['SELLER','ADMIN'] as const){
  const auth=authFixture(role),commerce=commerceFixture();
  commerce.store.cancelSale=async()=>{calls++;return{sale:{id:'1'}};};
  commerce.store.reversePayment=async()=>{calls++;return{payment:{id:'1'}};};
  const app=buildApp({checkDatabase:async()=>{},auth:{store:auth.store,publicOrigin:'https://indecia.test',secureCookies:true},commerce:commerce.store});
  try{
   const payload={reason:'Error de carga',idempotencyKey:'test-correction-123'};
   for(const url of ['/sales/1/cancel','/payments/1/reverse']){
    const before=calls;
    assert.equal((await app.inject({method:'POST',url,headers:auth.headers,payload})).statusCode,role==='ADMIN'?200:403);
    assert.equal(calls,before+(role==='ADMIN'?1:0));
    if(role==='ADMIN'){
     assert.equal((await app.inject({method:'POST',url,headers:auth.headers,payload:{...payload,amount:'0'}})).statusCode,400);
     assert.equal((await app.inject({method:'POST',url,headers:auth.headers,payload:{...payload,shiftId:1}})).statusCode,400);
     assert.equal((await app.inject({method:'POST',url,headers:{...auth.headers,'x-csrf-token':'bad'},payload})).statusCode,403);
     assert.equal(calls,before+1);
    }
   }
  }finally{await app.close();}
 }
});

test('financial corrections reject blank audit reasons before database work',async()=>{
 const {cancelSale,reversePayment}=await import('../src/commerce/corrections.js');
 const {correctClosedShift}=await import('../src/treasury/corrections.js');
 const actor={id:1n,role:{code:'ADMIN' as const}},input={reason:'   ',idempotencyKey:'test-correction-123'};
 await assert.rejects(()=>cancelSale({} as PrismaClient,'1',input,actor),throwsCode('REASON_REQUIRED'));
 await assert.rejects(()=>reversePayment({} as PrismaClient,'1',input,actor),throwsCode('REASON_REQUIRED'));
 await assert.rejects(()=>correctClosedShift({} as PrismaClient,'1',{...input,shiftId:'2',amount:'1'},actor),throwsCode('REASON_REQUIRED'));
});

// F1.3 · RF-COB-03 (D-7): vuelto. Datos ficticios.
const changeSkus:PricedSku[]=[{id:'7',name:'Producto ficticio',unit:'UNIT',price:'12345',stock:'10'},{id:'8',name:'Producto ficticio mixto',unit:'UNIT',price:'5188',stock:'10'},{id:'9',name:'Producto ficticio D-5',unit:'UNIT',price:'1000',stock:'10'}];
const one=(skuId:string)=>({lines:[{skuId,quantity:'1'}]});
test('RF-COB-03: entrega 20.000 para 12.345 → vuelto 7.655 y se aplica solo 12.345',()=>{
 const quote=calculateQuote({...one('7'),payments:[{method:'CASH',accountId:'1',tendered:'20000'}]},changeSkus,'0','0');
 assert.equal(quote.total,'12345.00');assert.equal(quote.paid,'12345.00');assert.equal(quote.overpaid,'0.00');assert.equal(quote.pending,'0.00');
 assert.deepEqual(quote.payments,[{method:'CASH',amount:'12345.00',tendered:'20000.00',change:'7655.00',warning:false}]);assert.equal(quote.change,'7655.00');
 // Con el importe cargado a mano, mismo resultado.
 assert.equal(calculateQuote({...one('7'),payments:[{method:'CASH',accountId:'1',amount:'12345',tendered:'20000'}]},changeSkus,'0','0').change,'7655.00');
});
test('RF-COB-03: entregado vacío queda vacío (NULL, sin vuelto); entregado menor o fuera del efectivo se rechaza',()=>{
 const exact=calculateQuote({...one('7'),payments:[{method:'CASH',accountId:'1',amount:'12345'}]},changeSkus,'0','0');
 assert.deepEqual(exact.payments,[{method:'CASH',amount:'12345.00',tendered:null,change:null,warning:false}]);assert.equal(exact.change,'0.00');
 // Pagó justo declarado: entregado = importe, vuelto 0 (se distingue de "no se registró").
 assert.deepEqual(calculateQuote({...one('7'),payments:[{method:'CASH',accountId:'1',amount:'12345',tendered:'12345'}]},changeSkus,'0','0').payments,[{method:'CASH',amount:'12345.00',tendered:'12345.00',change:'0.00',warning:false}]);
 assert.throws(()=>calculateQuote({...one('7'),payments:[{method:'CASH',accountId:'1',amount:'12345',tendered:'10000'}]},changeSkus,'0','0'),throwsCode('TENDERED_INSUFFICIENT'));
 assert.throws(()=>calculateQuote({...one('7'),payments:[{method:'DEBIT',accountId:'2',amount:'12345',tendered:'20000'}]},changeSkus,'0','0'),throwsCode('TENDERED_NOT_CASH'));
 assert.throws(()=>calculateQuote({...one('7'),payments:[{method:'DEBIT',accountId:'2'}]},changeSkus,'0','0'),throwsCode('INVALID_AMOUNT'));
 assert.throws(()=>calculateQuote({...one('7'),payments:[{method:'CASH',accountId:'1',tendered:'100'},{method:'CASH',accountId:'1',tendered:'200'}]},changeSkus,'0','0'),throwsCode('MULTIPLE_AUTO_CASH'));
 assert.throws(()=>calculateQuote({...one('7'),payments:[{method:'TRANSFER',accountId:'3',amount:'12345'},{method:'CASH',accountId:'1',tendered:'500'}]},changeSkus,'0','0'),throwsCode('PAYMENT_ALREADY_COVERED'));
});
test('RF-COB-03: mixto efectivo 2.000 (entrega 5.000) + débito → vuelto 3.000 y la caja suma 2.000',()=>{
 const quote=calculateQuote({...one('8'),payments:[{method:'CASH',accountId:'1',amount:'2000',tendered:'5000'},{method:'DEBIT',accountId:'2',amount:'3188'}]},changeSkus,'0','5');
 assert.equal(quote.total,'5188.00');assert.equal(quote.paid,'5188.00');assert.equal(quote.change,'3000.00');
 assert.deepEqual(quote.payments.map(p=>[p.method,p.amount,p.tendered,p.change]),[['CASH','2000.00','5000.00','3000.00'],['DEBIT','3188.00',null,null]]);
});
test('D-5/F1.3: el descuento por medio se calcula sobre lo aplicado, no sobre lo entregado',()=>{
 // Todo en efectivo, entregando de más: aplica 950 (1.000 con 5 %) y el resto es vuelto.
 const all=calculateQuote({...one('9'),customerId:'5',payments:[{method:'CASH',accountId:'1',tendered:'2000'}]},changeSkus,'0','5');
 assert.equal(all.cashDiscountEligible,true);assert.equal(all.total,'950.00');assert.equal(all.paid,'950.00');assert.equal(all.change,'1050.00');
 // Lo aplicado no cubre el total con descuento: entregar mucho no lo vuelve elegible.
 const partial=calculateQuote({...one('9'),customerId:'5',payments:[{method:'CASH',accountId:'1',amount:'900',tendered:'2000'}]},changeSkus,'0','5');
 assert.equal(partial.cashDiscountEligible,false);assert.equal(partial.total,'1000.00');assert.equal(partial.paid,'900.00');assert.equal(partial.pending,'100.00');assert.equal(partial.change,'1100.00');
 // Lo entregado entra en el hash: si cambia, la vista previa vieja no confirma.
 assert.notEqual(all.quoteHash,calculateQuote({...one('9'),customerId:'5',payments:[{method:'CASH',accountId:'1',tendered:'3000'}]},changeSkus,'0','5').quoteHash);
});

// Ajuste de F1.3 (decisiones de Agus). Datos ficticios.
test('F1.3: con solo "Entregó", lo entregado tiene que cubrir lo que falta (dice cuánto falta)',()=>{
 assert.throws(()=>calculateQuote({...one('7'),customerId:'5',payments:[{method:'CASH',accountId:'1',tendered:'10000'}]},changeSkus,'0','0'),(e:unknown)=>e instanceof CommerceError&&e.code==='TENDERED_INSUFFICIENT'&&/faltan \$ 2\.345,00/.test(e.message));
 // Mixto: el efectivo sin importe tiene que cubrir lo que falta después de los otros medios.
 assert.throws(()=>calculateQuote({...one('7'),payments:[{method:'DEBIT',accountId:'2',amount:'2345'},{method:'CASH',accountId:'1',tendered:'9000'}]},changeSkus,'0','0'),throwsCode('TENDERED_INSUFFICIENT'));
 assert.equal(calculateQuote({...one('7'),payments:[{method:'DEBIT',accountId:'2',amount:'2345'},{method:'CASH',accountId:'1',tendered:'10000'}]},changeSkus,'0','0').change,'0.00');
});
test('F1.3: advierte (sin bloquear) si el vuelto supera N veces lo aplicado; N configurable',()=>{
 const sku=[{id:'1',name:'Producto ficticio',unit:'UNIT' as const,price:'2000',stock:'10'}];const sale=(tendered:string)=>({lines:[{skuId:'1',quantity:'1'}],payments:[{method:'CASH' as const,accountId:'1',tendered}]});
 assert.equal(calculateQuote(sale('12000'),sku,'0','0').changeWarning,false,'Vuelto 10.000 = 5 veces 2.000: no advierte');
 assert.equal(calculateQuote(sale('12000.01'),sku,'0','0').changeWarning,true,'Vuelto mayor que 5 veces: advierte');
 assert.equal(calculateQuote(sale('7000'),sku,'0','0',{changeWarningMultiple:'2'}).changeWarning,true,'Con umbral 2: vuelto 5.000 > 4.000');
 assert.equal(calculateQuote({lines:[{skuId:'1',quantity:'1'}],payments:[{method:'CASH',accountId:'1',amount:'2000'}]},sku,'0','0').changeWarning,false,'Sin entregado no hay vuelto ni advertencia');
});

// D-38 · Umbral de la advertencia de vuelto: solo administración activa, con motivo; audita valor anterior y nuevo.
test('D-38: el umbral de vuelto lo cambia solo administración, valida el valor y audita de/hacia',async()=>{
 const audits:any[]=[];let policy:any={id:'MAIN',cashDiscountPercent:new Prisma.Decimal('5'),changeWarningMultiple:new Prisma.Decimal('5')};let user:any={id:1n,active:true,mustChangePassword:false,role:{code:'ADMIN'}};
 const tx:any={$queryRaw:async()=>[],$executeRaw:async(_:unknown,...values:unknown[])=>{policy={...policy,changeWarningMultiple:values[1]};return 1;},user:{findUnique:async()=>user},commercePolicy:{findUnique:async()=>policy},auditEvent:{create:async({data}:any)=>{audits.push(data);return data;}}};
 const store=prismaCommerceStore({$transaction:async(fn:any)=>fn(tx)} as unknown as PrismaClient);
 await assert.rejects(()=>store.setChangeWarning!('3','   ',{id:1n,role:{code:'ADMIN'}}),throwsCode('REASON_REQUIRED'));
 for(const value of ['0','0.00','-1','1.234','abc'])await assert.rejects(()=>store.setChangeWarning!(value,'Motivo ficticio',{id:1n,role:{code:'ADMIN'}}),throwsCode('INVALID_CHANGE_WARNING'));
 user={...user,role:{code:'SELLER'}};await assert.rejects(()=>store.setChangeWarning!('3','Motivo ficticio',{id:1n,role:{code:'SELLER'}}),throwsCode('FORBIDDEN'));
 user={...user,role:{code:'ADMIN'},mustChangePassword:true};await assert.rejects(()=>store.setChangeWarning!('3','Motivo ficticio',{id:1n,role:{code:'ADMIN'}}),throwsCode('FORBIDDEN'));
 user={...user,mustChangePassword:false,active:false};await assert.rejects(()=>store.setChangeWarning!('3','Motivo ficticio',{id:1n,role:{code:'ADMIN'}}),throwsCode('FORBIDDEN'));
 assert.equal(audits.length,0);
 user={...user,active:true};assert.deepEqual(await store.setChangeWarning!('3','Motivo ficticio',{id:1n,role:{code:'ADMIN'}}),{changeWarningMultiple:'3'});
 assert.deepEqual(audits[0].changes,{changeWarningMultiple:{from:'5',to:'3'}});assert.equal(audits[0].reason,'Motivo ficticio');assert.equal(policy.cashDiscountPercent.toString(),'5');
});
test('D-38: la advertencia de vuelto se marca por medio de pago',()=>{
 const sku=[{id:'1',name:'Producto ficticio',unit:'UNIT' as const,price:'2000',stock:'10'}];
 const quote=calculateQuote({lines:[{skuId:'1',quantity:'1'}],payments:[{method:'CASH',accountId:'1',amount:'1000',tendered:'1500'},{method:'CASH',accountId:'1',tendered:'20000'}]},sku,'0','0');
 assert.deepEqual(quote.payments.map(p=>p.warning),[false,true]);assert.equal(quote.changeWarning,true);
});

// ── F1.4 · Descuentos (RF-PRE-04, RN-PRE-01/07, CA-PRE-01, D-5, D-30, D-40, D-41) ──
// Semilla de D-5: jueves y viernes 5 % sin mínimo; miércoles 10 % si la compra SUPERA $30.000. Bits: miércoles 8, jueves 16, viernes 32.
const seedRules:PaymentRule[]=[{id:'1',weekdayMask:48,percent:'5',minGross:'0'},{id:'2',weekdayMask:8,percent:'10',minGross:'30000'}];
const WED='2026-11-04',THU='2026-11-05',MON='2026-11-02';
const oneSku=(price:string):PricedSku[]=>[{id:'7',name:'Producto ficticio',unit:'UNIT',price,stock:'100'}];
const cashSale=(date:string,price:string,extra:Partial<SaleInput>={}):[SaleInput,PricedSku[]]=>[{businessDate:date,lines:[{skuId:'7',quantity:'1'}],payments:[{method:'CASH',accountId:'1',tendered:'99999999'}],...extra},oneSku(price)];
test('CA-PRE-01: lista 10 %, manual 15 % y por medio 5 % → se aplica el mayor (15 %), sin acumular',()=>{
 const quote=calculateQuote({businessDate:THU,lines:[{skuId:'7',quantity:'1',manualDiscountPercent:'15'}],payments:[{method:'CASH',accountId:'1',tendered:'2000'}],discountReason:'Cliente ficticio'},oneSku('1000'),'10',seedRules);
 assert.equal(quote.lines[0]!.discountPercent,'15');assert.equal(quote.lines[0]!.discountSource,'MANUAL');assert.equal(quote.total,'850.00');
 assert.equal(quote.paymentMethodRule?.percent,'5');assert.equal(quote.paymentGroup,'CASH_OR_TRANSFER');
});
test('D-5: miércoles 10 % solo si el bruto SUPERA $30.000 (borde exacto sin descuento); jueves 5 %; lunes nada',()=>{
 const pct=(date:string,price:string)=>calculateQuote(...cashSale(date,price),'0',seedRules).lines[0]!.discountPercent;
 assert.equal(pct(WED,'29999'),'0');
 assert.equal(pct(WED,'30000'),'0','$30.000 justos no superan el mínimo');
 assert.equal(pct(WED,'30001'),'10');
 assert.equal(pct(THU,'1000'),'5');assert.equal(pct('2026-11-06','1000'),'5');
 assert.equal(pct(MON,'50000'),'0');
 // El mínimo se mide antes de otros descuentos: con 15 % manual, $30.001 brutos siguen habilitando la regla del miércoles.
 assert.equal(pickPaymentRule(seedRules,WED,new Prisma.Decimal('30000.01'))?.ruleId,'2');
 assert.equal(pickPaymentRule(seedRules,WED,new Prisma.Decimal('30000'))?.ruleId,undefined);
});
test('D-41: cuenta el día de la fecha del comprobante, no el de la carga',()=>{
 const monday=calculateQuote(...cashSale(MON,'1000',{businessDateReason:'Venta ficticia del lunes'}),'0',seedRules);
 assert.equal(monday.paymentMethodRule,null);assert.equal(monday.total,'1000.00');
});
test('D-5: efectivo + transferencia califica; con débito o QR, no; lo aplicado tiene que cubrir el total',()=>{
 const lines=[{skuId:'7',quantity:'1'}];
 const mixed=calculateQuote({businessDate:THU,lines,payments:[{method:'CASH',accountId:'1',amount:'500'},{method:'TRANSFER',accountId:'2',amount:'450'}]},oneSku('1000'),'0',seedRules);
 assert.equal(mixed.lines[0]!.discountSource,'CASH_POLICY');assert.equal(mixed.total,'950.00');
 for(const method of ['DEBIT','QR'] as const){const q=calculateQuote({businessDate:THU,lines,payments:[{method:'CASH',accountId:'1',amount:'500'},{method,accountId:'3',amount:'500'}]},oneSku('1000'),'0',seedRules);assert.equal(q.cashDiscountEligible,false);assert.equal(q.paymentGroup,'OTHER');assert.equal(q.total,'1000.00');}
 const short=calculateQuote({businessDate:THU,lines,payments:[{method:'CASH',accountId:'1',amount:'400'}],customerId:'5'},oneSku('1000'),'0',seedRules);
 assert.equal(short.cashDiscountEligible,false,'Lo aplicado no cubre el total: no califica (F1.3)');
});
test('D-40: la vendedora tiene tope de 15 % (por renglón y a toda la venta); administración no; siempre con motivo',()=>{
 const lines=(p:string)=>[{skuId:'7',quantity:'1',manualDiscountPercent:p}];
 const why={discountReason:'Cliente ficticio frecuente'};
 assert.throws(()=>calculateQuote({lines:lines('16'),payments:[],...why},oneSku('1000'),'0',seedRules,{manualCap:'15'}),throwsCode('MANUAL_DISCOUNT_ABOVE_LIMIT'));
 assert.throws(()=>calculateQuote({lines:[{skuId:'7',quantity:'1'}],saleDiscountPercent:'16',payments:[],...why},oneSku('1000'),'0',seedRules,{manualCap:'15'}),throwsCode('MANUAL_DISCOUNT_ABOVE_LIMIT'));
 assert.equal(calculateQuote({lines:lines('15'),payments:[],...why},oneSku('1000'),'0',seedRules,{manualCap:'15'}).lines[0]!.discountPercent,'15');
 assert.equal(calculateQuote({lines:lines('40'),payments:[],...why},oneSku('1000'),'0',seedRules,{manualCap:null}).lines[0]!.discountPercent,'40');
 for(const reason of [undefined,'','  ','ab'])assert.throws(()=>calculateQuote({lines:lines('5'),payments:[],discountReason:reason},oneSku('1000'),'0',seedRules,{manualCap:null}),throwsCode('DISCOUNT_REASON_REQUIRED'));
 // El motivo entra en la cotización: cambiarlo cambia el quoteHash.
 assert.notEqual(calculateQuote({lines:lines('5'),payments:[],...why},oneSku('1000'),'0',seedRules).quoteHash,calculateQuote({lines:lines('5'),payments:[],discountReason:'Otro motivo'},oneSku('1000'),'0',seedRules).quoteHash);
});
test('D-30: fecha del comprobante según el rol',()=>{
 const today='2026-11-09';// lunes
 assert.deepEqual(saleDateRule(undefined,'SELLER',undefined,today),{date:today,backdated:false});
 assert.throws(()=>saleDateRule('2026-11-08','SELLER',undefined,today),throwsCode('SALE_DATE_REASON_REQUIRED'));
 assert.deepEqual(saleDateRule('2026-11-08','SELLER','Venta ficticia de ayer',today),{date:'2026-11-08',backdated:true});
 assert.throws(()=>saleDateRule('2026-11-07','SELLER','Venta ficticia',today),throwsCode('SALE_DATE_NOT_ALLOWED'));
 assert.deepEqual(saleDateRule('2026-08-09','ADMIN','Carga ficticia tardía',today),{date:'2026-08-09',backdated:true});
 assert.throws(()=>saleDateRule('2026-08-09','ADMIN',undefined,today),throwsCode('SALE_DATE_REASON_REQUIRED'));
 for(const role of ['SELLER','ADMIN','SUPERADMIN'] as const)assert.throws(()=>saleDateRule('2026-11-10',role,'Futura',today),throwsCode('INVALID_SALE_DATE'));
});
test('caso abusivo (D-30 + D-41): un lunes, la vendedora no puede cargar una venta con fecha del jueves anterior',()=>{
 // Lunes 09/11: el jueves anterior es el 05/11, día con 5 % por efectivo. Se rechaza aunque traiga motivo: no hay cotización ni descuento.
 assert.throws(()=>saleDateRule(THU,'SELLER','Me olvidé de cargarla',`2026-11-09`),throwsCode('SALE_DATE_NOT_ALLOWED'));
});
test('cotización: el medio de pago y la regla aplicada entran en el quoteHash',()=>{
 const input:SaleInput={businessDate:THU,lines:[{skuId:'7',quantity:'1'}],payments:[{method:'CASH',accountId:'1',amount:'950'}]};
 const cash=calculateQuote(input,oneSku('1000'),'0',seedRules);assert.equal(cash.total,'950.00');
 const debit=calculateQuote({...input,payments:[{method:'DEBIT',accountId:'3',amount:'1000'}]},oneSku('1000'),'0',seedRules);
 assert.notEqual(cash.quoteHash,debit.quoteHash);assert.equal(debit.total,'1000.00');
 // Regla desactivada entre la vista previa y la confirmación: otro descuento, otro hash (la confirmación responde QUOTE_CHANGED).
 assert.notEqual(cash.quoteHash,calculateQuote(input,oneSku('1000'),'0',[seedRules[1]!]).quoteHash);
 assert.notEqual(cash.quoteHash,calculateQuote(input,oneSku('1000'),'0',[{...seedRules[0]!,percent:'6'}]).quoteHash);
 assert.equal(calculateQuote({...input,payments:[]},oneSku('1000'),'0',seedRules).paymentGroup,'NONE');
});
test('F1.4: el store controla fecha y tope con el rol de la base, y el mes pasado al contador',async()=>{
 let role='SELLER',exported:any=null;const writes:string[]=[];
 const tx:any={user:{findUnique:async()=>({id:1n,active:true,mustChangePassword:false,role:{code:role}})},accountantExport:{findUnique:async()=>exported},
  commercePolicy:{findUnique:async()=>null},sku:{findMany:async()=>[{id:7n,unit:'UNIT',sourceStock:new Prisma.Decimal(5),tracksStock:true,product:{name:'Producto ficticio'},basePrice_sku:[{amount:new Prisma.Decimal(1000)}]}]},
  stockMovement:{groupBy:async()=>[]},stockOpening:{findMany:async()=>[],findFirst:async()=>null},lot:{findMany:async()=>[]},paymentMethodDiscountRule:{findMany:async()=>[]},parameter:{findUnique:async()=>({value:'15'})},
  auditEvent:{create:async()=>{writes.push('audit');}}};
 const store=prismaCommerceStore({$transaction:async(fn:any)=>fn(tx)} as unknown as PrismaClient);
 const daysAgo=(n:number)=>new Date(Date.parse(`${businessDate()}T00:00:00Z`)-n*86400000).toISOString().slice(0,10);
 const sale=(extra:Partial<SaleInput>):SaleInput=>({lines:[{skuId:'7',quantity:'1'}],payments:[],...extra});
 // El rol del token dice ADMIN pero la base dice SELLER: manda la base.
 await assert.rejects(()=>store.quote(sale({businessDate:daysAgo(3),businessDateReason:'Me olvidé'}),{id:1n,role:{code:'ADMIN'}}),throwsCode('SALE_DATE_NOT_ALLOWED'));
 await assert.rejects(()=>store.quote(sale({lines:[{skuId:'7',quantity:'1',manualDiscountPercent:'16'}],discountReason:'Cliente ficticio'}),{id:1n,role:{code:'ADMIN'}}),throwsCode('MANUAL_DISCOUNT_ABOVE_LIMIT'));
 assert.equal((await store.quote(sale({businessDate:daysAgo(1),businessDateReason:'Venta ficticia de ayer'}),{id:1n,role:{code:'SELLER'}})).total,'1000.00');
 role='ADMIN';
 assert.equal((await store.quote(sale({lines:[{skuId:'7',quantity:'1',manualDiscountPercent:'40'}],discountReason:'Cliente ficticio'}),{id:1n,role:{code:'ADMIN'}})).total,'600.00');
 exported={month:daysAgo(40).slice(0,7)};
 await assert.rejects(()=>store.quote(sale({businessDate:daysAgo(40),businessDateReason:'Carga ficticia tardía'}),{id:1n,role:{code:'ADMIN'}}),throwsCode('SALE_MONTH_EXPORTED'));
 assert.equal(writes.length,0);
});
test('F1.4: reglas y parámetros solo para administración, con validación y auditoría del antes y el después',async()=>{
 for(const role of ['ADMIN','SELLER'] as const){
  const auth=authFixture(role),commerce=commerceFixture();
  commerce.store.discountRules=async()=>({rules:[]});commerce.store.parameters=async()=>({parameters:[]});
  commerce.store.createDiscountRule=async()=>({rule:{id:'3'}});commerce.store.updateDiscountRule=async()=>({rule:{id:'1'}});commerce.store.setParameter=async()=>({parameter:{}});
  const app=buildApp({checkDatabase:async()=>{},auth:{store:auth.store,publicOrigin:'https://indecia.test',secureCookies:true},commerce:commerce.store});
  try{
   const expected=role==='SELLER'?403:200;
   assert.equal((await app.inject({method:'GET',url:'/commerce/discount-rules',headers:auth.headers})).statusCode,expected);
   assert.equal((await app.inject({method:'GET',url:'/admin/parameters',headers:auth.headers})).statusCode,expected);
   assert.equal((await app.inject({method:'POST',url:'/commerce/discount-rules',headers:auth.headers,payload:{weekdays:[4],percent:'5',minGross:'0',reason:'Regla ficticia',idempotencyKey:'rule-create-123'}})).statusCode,expected);
   assert.equal((await app.inject({method:'PATCH',url:'/commerce/discount-rules/1',headers:auth.headers,payload:{active:false,reason:'Baja ficticia',idempotencyKey:'rule-update-123'}})).statusCode,expected);
   assert.equal((await app.inject({method:'PATCH',url:'/admin/parameters/sale.manualDiscount.sellerMaxPercent',headers:auth.headers,payload:{value:'10',reason:'Tope ficticio',idempotencyKey:'param-update-123'}})).statusCode,expected);
   if(role==='ADMIN')for(const payload of [{weekdays:[7],percent:'5',reason:'Regla ficticia',idempotencyKey:'rule-bad-1234'},{weekdays:[4],percent:5,reason:'Regla ficticia',idempotencyKey:'rule-bad-1234'},{weekdays:[4],percent:'5',reason:'Regla ficticia',idempotencyKey:'rule-bad-1234',id:'9'}])assert.equal((await app.inject({method:'POST',url:'/commerce/discount-rules',headers:auth.headers,payload})).statusCode,400);
  }finally{await app.close();}
 }
 // Store real con doble de persistencia: valida, audita de/hacia y nunca borra (desactivar).
 const audits:any[]=[];let rule:any={id:1n,weekdayMask:48,percent:new Prisma.Decimal(5),minGross:new Prisma.Decimal(0),active:true,updatedAt:new Date()};let param:any={key:'sale.manualDiscount.sellerMaxPercent',value:'15',updatedAt:new Date()};let op:any;
 const tx:any={$queryRaw:async(strings:TemplateStringsArray)=>strings.join('').includes('Parameter')?[{value:param.value}]:[],$executeRaw:async()=>1,
  user:{findUnique:async()=>({id:1n,active:true,mustChangePassword:false,role:{code:'ADMIN'}})},
  operationRequest:{findUniqueOrThrow:async()=>op??={id:1n,requestHash:null,result:null},update:async()=>{}},
  paymentMethodDiscountRule:{findUnique:async()=>rule,update:async({data}:any)=>rule={...rule,...data}},
  parameter:{update:async({data}:any)=>param={...param,...data}},auditEvent:{create:async({data}:any)=>{audits.push(data);}}};
 const store=prismaCommerceStore({$transaction:async(fn:any)=>fn(tx)} as unknown as PrismaClient);
 const admin={id:1n,role:{code:'ADMIN' as const}};
 for(const bad of [{weekdays:[]},{weekdays:[1,1]},{weekdays:[9]},{percent:'0'},{minGross:'-1'},{}])await assert.rejects(()=>store.updateDiscountRule!('1',{...bad,reason:'Cambio ficticio',idempotencyKey:'rule-x-12345'} as any,admin),(e:any)=>e instanceof CommerceError&&e.statusCode===400);
 const { requestDigest } = await import('../src/treasury/operation.js');
 const upd={active:false,reason:'Baja ficticia',idempotencyKey:'rule-off-12345'};op={id:1n,requestHash:requestDigest({id:'1',...upd}),result:null};
 assert.equal(((await store.updateDiscountRule!('1',upd,admin)) as any).rule.active,false);
 assert.equal(audits[0].action,'discount_rule.deactivated');assert.deepEqual(audits[0].changes.from.active,true);assert.deepEqual(audits[0].changes.to.active,false);assert.deepEqual(audits[0].changes.to.weekdays,[4,5]);
 const set={value:'10',reason:'Tope ficticio',idempotencyKey:'param-set-12345'};op={id:2n,requestHash:requestDigest({key:'sale.manualDiscount.sellerMaxPercent',...set}),result:null};
 await store.setParameter!('sale.manualDiscount.sellerMaxPercent',set,admin);
 assert.deepEqual(audits[1].changes,{from:'15',to:'10'});assert.equal(audits[1].reason,'Tope ficticio');
 await assert.rejects(()=>store.setParameter!('otro.parametro',set,admin),throwsCode('PARAMETER_NOT_FOUND'));
 await assert.rejects(()=>store.setParameter!('sale.manualDiscount.sellerMaxPercent',{...set,value:'101'},admin),throwsCode('INVALID_PERCENT'));
});
