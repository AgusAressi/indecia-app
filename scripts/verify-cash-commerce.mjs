// Disposable local financial test database only. Never point at a user's development/production DB.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { createDatabase } from '../apps/api/src/database.ts';
import { assertLotConsistency } from './lot-consistency.mjs';
import { buildApp } from '../apps/api/src/app.ts';
import { hashPassword } from '../apps/api/src/auth/routes.ts';
import { prismaAuthStore } from '../apps/api/src/auth/store.ts';
import { prismaTreasuryStore } from '../apps/api/src/treasury/routes.ts';
import { prismaCommerceStore } from '../apps/api/src/commerce/index.ts';
import { prismaProductsStore } from '../apps/api/src/products.ts';
import { disablePaymentMethodDiscountRules } from '../apps/api/test/support/discount-rules.ts';
const url = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost','127.0.0.1'].includes(url.hostname) || !/^indecia_flow_[a-z0-9]+_dev$/.test(url.pathname.slice(1))) throw new Error('Use a fresh disposable indecia_flow_<id>_dev local database.');
const db = createDatabase();
const actors = {}; const origin = 'http://127.0.0.1:5173';
const password = randomBytes(24).toString('hex');
const key = () => 'flow-' + randomBytes(16).toString('hex');
const app = buildApp({ checkDatabase: async()=>{await db.role.count();}, auth:{store:prismaAuthStore(db),publicOrigin:origin,secureCookies:false},treasury:prismaTreasuryStore(db),commerce:prismaCommerceStore(db),products:prismaProductsStore(db) });
const accounts = {}; let server;
// D-27 (conteo a ciegas): primero se declara lo contado y se abre con el esperado que devolvió el servidor.
async function blindOpening(actor, accountId, openingCash) { const seen = await call('POST', '/cash/shifts/opening-count', actor, { accountId, openingCash, idempotencyKey: key() }); return { accountId, openingCash, expectedOpeningCash: seen.expectedOpeningCash, idempotencyKey: key() }; }
async function call(method, path, actor, body, expected = 200) {
 const response = await app.inject({method,url:path,remoteAddress:'127.60.61.62',headers:{origin,...(actor?{cookie:actor.cookie,'x-csrf-token':actor.csrfToken}:{})},...(body===undefined?{}:{payload:body})});
 if(response.statusCode!==expected)throw new Error(`${method} ${path}: expected ${expected}, received ${response.statusCode}, code ${response.json().code??'none'}`);
 return response.statusCode===204?null:response.json();
}
async function account(code,kind,openingBalance){const r=await call('POST','/accounts',actors.super,{code,name:code,kind,openingBalance,cutoff:new Date(Date.now()-60000).toISOString(),idempotencyKey:key()});accounts[code]=r.account;return r.account;}
async function quoteAndSell(body, shift, actor=actors.seller){const q=await call('POST','/sales/quote',actor,body);const input={...body,shiftId:shift.id,idempotencyKey:key(),quoteHash:q.quoteHash};return {q,input,result:await call('POST','/sales',actor,input)};}
// F3.8 (decisión 1): el cierre de caja cierra las sesiones de Vendedor y las de quien abrió, empezó y confirmó. Se
// comprueba el 401 y se vuelve a ingresar.
async function relogin(...names){for(const name of names){await call('GET','/auth/me',actors[name],undefined,401);const r=await app.inject({method:'POST',url:'/auth/login',remoteAddress:'127.60.61.62',headers:{origin},payload:{login:'flow_'+name,password}});assert.equal(r.statusCode,200);actors[name]={...r.json(),cookie:String(r.headers['set-cookie']).split(';')[0]};}}
try {
 assert.equal(await db.account.count(),0,'Test DB must have no business accounts');assert.equal(await db.sku.count(),0,'Test DB must have no catalogue');assert.equal(await db.person.count(),0,'Test DB must have no people');
 const hash=await hashPassword(password);
 for(const [name,code]of[['super','SUPERADMIN'],['admin','ADMIN'],['seller','SELLER']]){
  const role=await db.role.upsert({where:{code},create:{code},update:{}});const u=await db.user.create({data:{login:'flow_'+name,passwordHash:hash,roleId:role.id,mustChangePassword:false}});
  const r=await app.inject({method:'POST',url:'/auth/login',remoteAddress:'127.60.61.62',headers:{origin},payload:{login:u.login,password}});assert.equal(r.statusCode,200);actors[name]={...r.json(),cookie:String(r.headers['set-cookie']).split(';')[0]};
 }
 await call('GET','/accounts',actors.seller,undefined,403);await call('POST','/accounts',actors.admin,{code:'FORBIDDEN',name:'No',kind:'BANK',idempotencyKey:key()},403);
 await account('FLOW_PETTY','PETTY_CASH','10000.00');await account('FLOW_MAIN','MAIN_CASH','1000.00');await account('FLOW_MP','BANK','0.00');await account('FLOW_BICA','BANK','0.00');await account('FLOW_PAYWAY','PROCESSOR_PENDING','0.00');
 assert.equal(await db.accountMovement.count({where:{accountId:BigInt(accounts.FLOW_MP.id)}}),0,'Explicit zero opening creates no zero movement');
 await call('POST',`/accounts/${accounts.FLOW_MP.id}/opening`,actors.super,{amount:'0',cutoff:new Date().toISOString(),idempotencyKey:key()},409);
 const superOpen=await blindOpening(actors.super,accounts.FLOW_PETTY.id,'10000');const initial=await call('POST','/cash/shifts',actors.super,superOpen);assert.equal((await call('POST','/cash/shifts',actors.super,superOpen)).shift.id,initial.shift.id);
 await call('POST','/cash/shifts/opening-count',actors.seller,{accountId:accounts.FLOW_PETTY.id,openingCash:'10000',idempotencyKey:key()},409);
 // F1.2 (M-14): el cierre es en dos pasos: empezar (en cierre) y confirmar.
 await call('POST',`/cash/shifts/${initial.shift.id}/closing`,actors.super,{idempotencyKey:key()});
 await call('POST',`/cash/shifts/${initial.shift.id}/close`,actors.super,{countedCash:'10000',retainedCash:'10000',idempotencyKey:key()});
 await relogin('super','seller');
 const shift=(await call('POST','/cash/shifts',actors.seller,await blindOpening(actors.seller,accounts.FLOW_PETTY.id,'10000'))).shift;
 await call('POST','/cash/transfers',actors.seller,{fromAccountId:accounts.FLOW_PETTY.id,toAccountId:accounts.FLOW_MAIN.id,amount:'1',shiftId:shift.id,reason:'Forbidden withdrawal',idempotencyKey:key()},403);
 const list=await db.priceList.create({data:{name:'Flow 5%',discountPercent:'5',surchargePercent:'0'}});const person=await db.person.create({data:{name:'Flow Customer'}});const customer=await db.customer.create({data:{personId:person.id,creditEnabled:true,priceListId:list.id}});
 const unit=await db.sku.create({data:{code:'FLOW_UNIT',unit:'UNIT',sourceStock:'2.5000',sourceCost:'500',product:{create:{name:'Flow Unit Product'}},basePrice_sku:{create:{amount:'2000',validFrom:new Date(Date.now()-60000)}}}});
 const kg=await db.sku.create({data:{code:'FLOW_KG',unit:'KG',sourceStock:'10.0005',sourceCost:'8000',product:{create:{name:'Flow Bulk Product'}},basePrice_sku:{create:{amount:'12345',validFrom:new Date(Date.now()-60000)}}}});
 // F1.4 (D-5, D-43): el descuento fijo por efectivo se reemplazó por reglas por medio. La vendedora no ve ni cambia la configuración.
 await call('GET','/commerce/discount-rules',actors.seller,undefined,403);await call('GET','/admin/parameters',actors.seller,undefined,403);
 await call('POST','/commerce/discount-rules',actors.seller,{weekdays:[1],percent:'50',reason:'Regla no permitida',idempotencyKey:key()},403);
 // Las dos primeras reglas son la semilla de la migración. Esta prueba no depende del día: vende con fechas fijas (el
 // miércoles, jueves y lunes de hace una o dos semanas) o con reglas que ella misma deja explícitas. Una regla extra (por
 // ejemplo, la comprobación con una regla de todos los días) se apaga junto con la semilla. Que la migración siembre
 // exactamente esas dos lo controla `apps/api/test/migrations-db.test.ts`.
 const rulesAtStart=(await call('GET','/commerce/discount-rules',actors.admin)).rules,seeded=rulesAtStart.slice(0,2);
 assert.deepEqual(seeded.map(r=>[r.weekdays,r.percent,r.minGross,r.active]),[[[4,5],'5','0.00',true],[[3],'10','30000.00',true]],'Semilla de D-5');
 assert.equal((await call('GET','/admin/parameters',actors.admin)).parameters.find(p=>p.key==='sale.manualDiscount.sellerMaxPercent').value,'15','Semilla de D-40');
 // Para el flujo de siempre (independiente del día en que corre): semillas apagadas y 5 % todos los días.
 for(const r of rulesAtStart.filter(r=>r.active))await call('PATCH',`/commerce/discount-rules/${r.id}`,actors.admin,{active:false,reason:'Semilla apagada para la prueba',idempotencyKey:key()});
 const everyDay=(await call('POST','/commerce/discount-rules',actors.admin,{weekdays:[0,1,2,3,4,5,6],percent:'5',minGross:'0',reason:'Regla ficticia de todos los días',idempotencyKey:key()})).rule;
 await call('POST','/sales/quote',actors.seller,{lines:[{skuId:String(unit.id),quantity:'0.5'}],payments:[]},400);
 await call('POST','/sales/quote',actors.seller,{lines:[{skuId:String(kg.id),quantity:'0.0001'}],payments:[]},400);
 const mixed={customerId:String(customer.id),lines:[{skuId:String(unit.id),quantity:'1',manualDiscountPercent:'10'},{skuId:String(kg.id),quantity:'0.125'}],payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'1000'},{method:'QR',accountId:accounts.FLOW_PAYWAY.id,amount:'2265',reference:'FLOW-QR'}],discountReason:'Cliente ficticio frecuente'};
 const first=await quoteAndSell(mixed,shift);assert.equal(first.q.total,'3265.00');assert.equal(first.q.cashDiscountEligible,false);assert.equal(first.result.sale.pending,'0.00');
 const replay=await call('POST','/sales',actors.seller,first.input);assert.equal(replay.sale.id,first.result.sale.id);assert.equal(await db.sale.count(),1);assert.equal(await db.stockMovement.count(),2);assert.equal(await db.processorItem.count(),1);
 await call('POST','/sales',actors.seller,{...first.input,lines:[{skuId:String(unit.id),quantity:'2'}]},409);
 const prices=await db.basePrice.findFirstOrThrow({where:{skuId:unit.id}});const staleBody={lines:[{skuId:String(unit.id),quantity:'1'}],payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'1900'}]};const stale=await call('POST','/sales/quote',actors.seller,staleBody);
 await db.basePrice.update({where:{id:prices.id},data:{amount:'2100'}});await call('POST','/sales',actors.seller,{...staleBody,shiftId:shift.id,idempotencyKey:key(),quoteHash:stale.quoteHash},409);await db.basePrice.update({where:{id:prices.id},data:{amount:'2000'}});
 const debt1=await quoteAndSell({customerId:String(customer.id),lines:[{skuId:String(unit.id),quantity:'1'}],payments:[]},shift);const debt2=await quoteAndSell({customerId:String(customer.id),lines:[{skuId:String(kg.id),quantity:'1'}],payments:[]},shift);
 assert.equal(debt1.result.sale.pending,'1900.00');assert.equal(debt2.result.sale.pending,'11727.00');
 let pending=(await call('GET','/collections?customerId='+customer.id,actors.seller)).collectibles;const d1=pending.find(x=>x.number===debt1.result.sale.number),d2=pending.find(x=>x.number===debt2.result.sale.number);assert(d1&&d2);
 const collect={customerId:String(customer.id),shiftId:shift.id,idempotencyKey:key(),components:[{method:'TRANSFER',accountId:accounts.FLOW_MP.id,amount:'2000'},{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'900'}],allocations:[{collectibleId:d1.id,amount:'1900'},{collectibleId:d2.id,amount:'1000'}]};
 const collected=await call('POST','/payments',actors.seller,collect);assert.equal((await call('POST','/payments',actors.seller,collect)).payment.id,collected.payment.id);
 const payRemaining=()=>({customerId:String(customer.id),shiftId:shift.id,idempotencyKey:key(),components:[{method:'TRANSFER',accountId:accounts.FLOW_MP.id,amount:'10727'}],allocations:[{collectibleId:d2.id,amount:'10727'}]});
 const racing=await Promise.allSettled([call('POST','/payments',actors.seller,payRemaining()),call('POST','/payments',actors.seller,payRemaining())]);assert.equal(racing.filter(x=>x.status==='fulfilled').length,1,'Only one simultaneous remaining-balance collection succeeds'); assert.match(racing.find(x=>x.status==='rejected').reason.message,/OVERPAYMENT/);
 const balances=(await call('GET','/accounts',actors.admin)).accounts;assert.equal(balances.find(a=>a.id===accounts.FLOW_BICA.id).balance,'0.00');assert.equal(balances.find(a=>a.id===accounts.FLOW_PAYWAY.id).balance,'2265.00');
 const neg=await quoteAndSell({lines:[{skuId:String(unit.id),quantity:'10'}],payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'19000'}]},shift);assert(neg.result.stockWarnings.length>0);assert.equal((await db.sku.findUniqueOrThrow({where:{id:unit.id}})).sourceStock.toString(),'2.5');
 const stock=(await call('GET','/products?q=FLOW_UNIT',actors.seller)).products[0];assert.equal(stock.stockAvailable,'-9.5');assert.equal('cost'in stock,false);
 // RN-VEN-01 + RN-PRE-07: 0,1 kg (1234,50) con 5 % por efectivo = 1172,775 -> total 1172. Pagar exacto confirma; un peso más es sobrepago.
 const cashBoundary={lines:[{skuId:String(kg.id),quantity:'0.1'}],payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'1172'}]};
 const boundary=await quoteAndSell(cashBoundary,shift);assert.equal(boundary.q.total,'1172.00');assert.equal(boundary.q.cashDiscountEligible,true);assert.equal(boundary.result.sale.pending,'0.00');
 const overBody={...cashBoundary,payments:[{...cashBoundary.payments[0],amount:'1173'}]};const overQuote=await call('POST','/sales/quote',actors.seller,overBody);assert.equal(overQuote.overpaid,'1.00');
 await call('POST','/sales',actors.seller,{...overBody,shiftId:shift.id,idempotencyKey:key(),quoteHash:overQuote.quoteHash},400);
 // F1.3 · RF-COB-03 (D-7): la vendedora carga solo lo entregado; se aplica lo que falta, el resto es vuelto y a la caja entra solo lo aplicado.
 const centsOf=value=>BigInt(value.replace('.',''));const changeBody={lines:[{skuId:String(kg.id),quantity:'0.1'}],payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'2000'}]};
 const beforeChange=(await call('GET','/cash/shifts/current',actors.seller)).shift.expectedCash;
 const changeQuote=await call('POST','/sales/quote',actors.seller,changeBody);assert.equal(changeQuote.total,'1172.00');assert.equal(changeQuote.cashDiscountEligible,true);assert.equal(changeQuote.overpaid,'0.00');assert.equal(changeQuote.change,'828.00');
 const changeInput={...changeBody,shiftId:shift.id,idempotencyKey:key(),quoteHash:changeQuote.quoteHash};const changeSale=await call('POST','/sales',actors.seller,changeInput);
 assert.equal(changeSale.payment.change,'828.00');assert.deepEqual(changeSale.payment.components,[{method:'CASH',amount:'1172.00',tendered:'2000.00',change:'828.00'}]);
 assert.equal((await call('POST','/sales',actors.seller,changeInput)).payment.change,'828.00','El reintento devuelve el mismo vuelto');
 assert.equal(centsOf((await call('GET','/cash/shifts/current',actors.seller)).shift.expectedCash)-centsOf(beforeChange),117200n,'A la caja entra solo lo aplicado');
 const changeComponent=await db.paymentComponent.findFirstOrThrow({where:{receiptId:BigInt(changeSale.payment.id)}});assert.equal(changeComponent.amount.toFixed(2),'1172.00');assert.equal(changeComponent.tenderedAmount.toFixed(2),'2000.00');
 assert.deepEqual(changeSale.ticket.payments,[{method:'CASH',amount:'1172.00',tendered:'2000.00',change:'828.00'}]);
 await call('POST','/sales/quote',actors.seller,{...changeBody,payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'1172',tendered:'1000'}]},400);
 await assert.rejects(db.$executeRaw`UPDATE PaymentComponent SET tenderedAmount=1 WHERE id=${changeComponent.id}`,'El CHECK rechaza un entregado menor que lo aplicado');
 // Ajuste F1.3: sin "Entregó" queda NULL (se distingue de "pagó justo"); con solo "Entregó" que no alcanza, no se confirma.
 assert.equal((await db.paymentComponent.findFirstOrThrow({where:{receiptId:BigInt(boundary.result.payment.id)}})).tenderedAmount,null);
 await call('POST','/sales/quote',actors.seller,{customerId:String(customer.id),lines:[{skuId:String(unit.id),quantity:'1'}],payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'100'}]},400);
 // Umbral de la advertencia de vuelto: solo administración, con motivo; la vista previa advierte sin bloquear.
 await call('PATCH','/commerce/policy/change-warning',actors.seller,{changeWarningMultiple:'2',reason:'Umbral ficticio'},403);
 assert.equal((await call('PATCH','/commerce/policy/change-warning',actors.super,{changeWarningMultiple:'2',reason:'Umbral ficticio'})).changeWarningMultiple,'2');
 assert.equal((await call('POST','/sales/quote',actors.seller,{lines:[{skuId:String(unit.id),quantity:'1'}],payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'10000'}]})).changeWarning,true);
 await call('PATCH','/commerce/policy/change-warning',actors.super,{changeWarningMultiple:'5',reason:'Umbral ficticio por defecto'});
 // F1.3 · Mixto: efectivo 1.000 (entrega 5.000) + débito 1.000. Vuelto 4.000; a la caja entran solo los 1.000 del efectivo.
 const mixedBody={lines:[{skuId:String(unit.id),quantity:'1'}],payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'1000',tendered:'5000'},{method:'DEBIT',accountId:accounts.FLOW_PAYWAY.id,amount:'1000'}]};
 const beforeMixed=(await call('GET','/cash/shifts/current',actors.seller)).shift.expectedCash;const mixedChange=await quoteAndSell(mixedBody,shift);
 assert.equal(mixedChange.q.total,'2000.00');assert.equal(mixedChange.result.payment.change,'4000.00');assert.equal(centsOf((await call('GET','/cash/shifts/current',actors.seller)).shift.expectedCash)-centsOf(beforeMixed),100000n);
 // F1.3 · Cobro de una venta anterior solo con lo entregado: aplica lo que falta, el resto es vuelto.
 const debt3=await quoteAndSell({customerId:String(customer.id),lines:[{skuId:String(unit.id),quantity:'1'}],payments:[]},shift);const d3=(await call('GET','/collections?customerId='+customer.id,actors.seller)).collectibles.find(x=>x.number===debt3.result.sale.number);
 await call('POST','/payments',actors.seller,{customerId:String(customer.id),shiftId:shift.id,idempotencyKey:key(),components:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'1000'}],allocations:[{collectibleId:d3.id,amount:d3.pending}]},400);
 await call('POST','/payments',actors.seller,{customerId:String(customer.id),shiftId:shift.id,idempotencyKey:key(),components:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:1000}],allocations:[{collectibleId:d3.id,amount:d3.pending}]},400);
 const beforeCollect=(await call('GET','/cash/shifts/current',actors.seller)).shift.expectedCash;
 const tenderedCollect=await call('POST','/payments',actors.seller,{customerId:String(customer.id),shiftId:shift.id,idempotencyKey:key(),components:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'5000'}],allocations:[{collectibleId:d3.id,amount:d3.pending}]});
 assert.equal(tenderedCollect.payment.total,d3.pending);assert.equal(tenderedCollect.payment.change,(5000-Number(d3.pending)).toFixed(2));
 assert.equal(centsOf((await call('GET','/cash/shifts/current',actors.seller)).shift.expectedCash)-centsOf(beforeCollect),centsOf(d3.pending));
 assert.equal((await db.paymentComponent.findFirstOrThrow({where:{receiptId:BigInt(tenderedCollect.payment.id)}})).tenderedAmount.toFixed(2),'5000.00');
 // Desde 7fd89fa la vendedora ve lo que registró hoy, aunque la fecha del comprobante sea anterior (commerce/store.ts, sales-query.ts).
 const historical=await db.sale.update({where:{id:first.result.sale.id},data:{businessDate:new Date('2025-01-01T00:00:00Z')}});const detail=(await call('GET','/sales/'+historical.id,actors.seller,undefined,200)).sale;
 // F1.1: los renglones traen el descuento exacto (bruto − neto) en notación fija, para mostrar 2 decimales que cierran.
 assert.deepEqual(detail.lines.map(l=>[l.netAmount,l.discountAmount]).sort(),[['1465.96875','77.15625'],['1800','200']]);
 // Regression: 200 fully paid openings must not hide the 201st outstanding item.
 const rp=await db.person.create({data:{name:'Flow Regression Customer'}});const rc=await db.customer.create({data:{personId:rp.id,creditEnabled:true}});const openings=[];
 for(let n=0;n<201;n++){const o=await db.customerOpening.create({data:{customerId:rc.id,amount:n===200?'10':'1',cutoff:new Date(),sourceKey:'flow-regression-'+n}});const c=await db.collectible.create({data:{customerId:rc.id,amount:n===200?'10':'1',openingId:o.id}});openings.push(c);}
 await call('POST','/payments',actors.seller,{customerId:String(rc.id),shiftId:shift.id,idempotencyKey:key(),components:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'200'}],allocations:openings.slice(0,200).map(c=>({collectibleId:String(c.id),amount:'1'}))});
 const visible=await call('GET','/collections?customerId='+rc.id,actors.seller);assert.equal(visible.collectibles.length,1);assert.equal(visible.collectibles[0].id,String(openings[200].id));
 // ── F1.4 · reglas por día, tope, fecha por rol y mes pasado al contador (D-5, D-30, D-40, D-41) ──
 for(const r of seeded)await call('PATCH',`/commerce/discount-rules/${r.id}`,actors.admin,{active:true,reason:'Semilla ficticia activa',idempotencyKey:key()});
 await call('PATCH',`/commerce/discount-rules/${everyDay.id}`,actors.admin,{active:false,reason:'Fin de la regla ficticia',idempotencyKey:key()});
 assert.equal((await db.auditEvent.findFirstOrThrow({where:{action:'discount_rule.deactivated',entityId:everyDay.id}})).changes.from.active,true);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Cordoba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const daysAgo=n=>new Date(Date.parse(today+'T00:00:00Z')-n*86400000).toISOString().slice(0,10);
 const lastWeekday=w=>{for(let n=7;n<14;n++){const d=daysAgo(n);if(new Date(d+'T00:00:00Z').getUTCDay()===w)return d;}};
 const [WED,THU,MON]=[lastWeekday(3),lastWeekday(4),lastWeekday(1)];
 const dated=(date,quantity,extra={})=>({businessDate:date,businessDateReason:'Carga ficticia atrasada',lines:[{skuId:String(unit.id),quantity}],payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'100000'}],...extra});
 const totalOf=async(body,actor=actors.admin)=>(await call('POST','/sales/quote',actor,body)).total;
 assert.equal(await totalOf(dated(WED,'15')),'30000.00','Miércoles con $30.000 justos: sin descuento (D-5 dice "supera")');
 assert.equal(await totalOf(dated(WED,'16')),'28800.00','Miércoles con más de $30.000: 10 %');
 assert.equal(await totalOf(dated(THU,'1')),'1900.00','Jueves: 5 %');
 assert.equal(await totalOf(dated(MON,'1')),'2000.00','Lunes: sin descuento');
 // Caso abusivo: la vendedora no puede llevar una venta a un jueves pasado (ni cotizar ni confirmar).
 const salesBefore=await db.sale.count();
 assert.equal((await call('POST','/sales/quote',actors.seller,dated(THU,'1'),403)).code,'SALE_DATE_NOT_ALLOWED');
 assert.equal((await call('POST','/sales',actors.seller,{...dated(THU,'1'),shiftId:shift.id,idempotencyKey:key(),quoteHash:'0'.repeat(64)},403)).code,'SALE_DATE_NOT_ALLOWED');
 assert.equal(await db.sale.count(),salesBefore,'No se registró nada');
 assert.equal((await call('POST','/sales/quote',actors.seller,{...dated(daysAgo(1),'1'),businessDateReason:undefined},400)).code,'SALE_DATE_REASON_REQUIRED');
 await call('POST','/sales/quote',actors.seller,dated(daysAgo(1),'1'));
 // Tope de la vendedora (D-40) y motivo obligatorio (RF-PRE-04).
 const manual=(p,extra={})=>({lines:[{skuId:String(unit.id),quantity:'1',manualDiscountPercent:p}],payments:[],discountReason:'Cliente ficticio',...extra});
 assert.equal((await call('POST','/sales/quote',actors.seller,manual('16'),403)).code,'MANUAL_DISCOUNT_ABOVE_LIMIT');
 assert.equal((await call('POST','/sales/quote',actors.seller,{lines:[{skuId:String(unit.id),quantity:'1'}],saleDiscountPercent:'16',payments:[],discountReason:'Cliente ficticio'},403)).code,'MANUAL_DISCOUNT_ABOVE_LIMIT');
 assert.equal(await totalOf(manual('15'),actors.seller),'1700.00');assert.equal(await totalOf(manual('40')),'1200.00');
 assert.equal((await call('POST','/sales/quote',actors.seller,manual('5',{discountReason:undefined}),400)).code,'DISCOUNT_REASON_REQUIRED');
 await call('PATCH','/admin/parameters/sale.manualDiscount.sellerMaxPercent',actors.admin,{value:'10',reason:'Tope ficticio',idempotencyKey:key()});
 assert.equal((await call('POST','/sales/quote',actors.seller,manual('15'),403)).code,'MANUAL_DISCOUNT_ABOVE_LIMIT');
 await call('PATCH','/admin/parameters/sale.manualDiscount.sellerMaxPercent',actors.admin,{value:'15',reason:'Tope ficticio de vuelta',idempotencyKey:key()});
 assert.deepEqual((await db.auditEvent.findFirstOrThrow({where:{action:'parameter.updated'},orderBy:{id:'asc'}})).changes,{from:'15',to:'10'});
 // Esta venta y las de F1.5 llevan la fecha de hoy: corren sin reglas por medio de pago (regla de CLAUDE.md), y la
 // semilla vuelve para las ventas con fecha fija del jueves.
 const restoreSeed=await disablePaymentMethodDiscountRules(db);
 const manualSale=await quoteAndSell({...manual('10'),payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'5000'}]},shift);
 const manualAdjustment=await db.priceAdjustment.findFirstOrThrow({where:{line:{saleId:BigInt(manualSale.result.sale.id)}}});assert.equal(manualAdjustment.reason,'Cliente ficticio');
 await restoreSeed();
 // Mes ya pasado al contador (lo completará la exportación de F3): se rechaza la fecha.
 const superUser=await db.user.findFirstOrThrow({where:{login:'flow_super'}});await db.accountantExport.create({data:{month:'2020-01',exportedById:superUser.id}});
 assert.equal((await call('POST','/sales/quote',actors.admin,dated('2020-01-15','1'),409)).code,'SALE_MONTH_EXPORTED');
 await call('POST','/sales/quote',actors.admin,dated('2020-02-15','1'));
 // El medio y la regla entran en el quoteHash: cambiar el medio o desactivar la regla antes de confirmar da QUOTE_CHANGED.
 const thuCash={...dated(THU,'1'),payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'5000'}]};const thuQuote=await call('POST','/sales/quote',actors.admin,thuCash);
 assert.equal((await call('POST','/sales',actors.admin,{...thuCash,payments:[{method:'DEBIT',accountId:accounts.FLOW_PAYWAY.id,amount:'1900'}],shiftId:shift.id,idempotencyKey:key(),quoteHash:thuQuote.quoteHash},409)).code,'QUOTE_CHANGED');
 await call('PATCH',`/commerce/discount-rules/${seeded[0].id}`,actors.admin,{active:false,reason:'Apagado ficticio',idempotencyKey:key()});
 assert.equal((await call('POST','/sales',actors.admin,{...thuCash,shiftId:shift.id,idempotencyKey:key(),quoteHash:thuQuote.quoteHash},409)).code,'QUOTE_CHANGED');
 await call('PATCH',`/commerce/discount-rules/${seeded[0].id}`,actors.admin,{active:true,reason:'Encendido ficticio',idempotencyKey:key()});
 const thuSale=await quoteAndSell(thuCash,shift,actors.admin);assert.equal(thuSale.q.total,'1900.00');
 const thuAdjustment=await db.priceAdjustment.findFirstOrThrow({where:{line:{saleId:BigInt(thuSale.result.sale.id)}}});assert.equal(thuAdjustment.reason,'Descuento por medio de pago');assert.equal(thuAdjustment.ruleSnapshot.ruleId,seeded[0].id);
 const thuAudit=await db.auditEvent.findFirstOrThrow({where:{action:'sale.confirmed',entityId:thuSale.result.sale.id}});assert.equal(thuAudit.changes.businessDateReason,'Carga ficticia atrasada');assert.equal(thuAudit.changes.paymentMethodRule.id,seeded[0].id);
 // ── F1.5 · Anular una venta pagada en un paso (M-13, D-6, D-42) ──
 await disablePaymentMethodDiscountRules(db); // ventas con la fecha de hoy; D-51 enciende después solo la del jueves
 const expectedNow=async()=>centsOf((await call('GET','/cash/shifts/current',actors.seller)).shift.expectedCash);
 const consumer=(payments)=>({lines:[{skuId:String(unit.id),quantity:'1'}],payments});
 // Con vuelto: entregó $20.000; la caja devuelve solo lo aplicado.
 const withChange=await quoteAndSell(consumer([{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'20000'}]),shift);
 assert.equal((await call('POST',`/payments/${withChange.result.payment.id}/reverse`,actors.admin,{reason:'Devolución ficticia',idempotencyKey:key()},409)).code,'CONSUMER_PAYMENT_NEEDS_CANCEL');
 const beforeCancel=await expectedNow();const cancelBody={reason:'Anulación ficticia con vuelto',idempotencyKey:key(),shiftId:shift.id};
 await call('POST',`/sales/${withChange.result.sale.id}/cancel`,actors.seller,cancelBody,403);
 const cancelledChange=await call('POST',`/sales/${withChange.result.sale.id}/cancel`,actors.admin,cancelBody);
 assert.deepEqual(cancelledChange.reversedPayments.map(p=>[p.id,p.cash]),[[withChange.result.payment.id,withChange.q.total]]);
 assert.equal(beforeCancel-await expectedNow(),centsOf(withChange.q.total),'La caja devuelve lo aplicado, no lo entregado');
 assert.deepEqual(await call('POST',`/sales/${withChange.result.sale.id}/cancel`,actors.admin,cancelBody),cancelledChange,'El reintento no duplica');
 assert.equal(await db.accountMovement.count({where:{originKey:{startsWith:`payment-reverse:${withChange.result.payment.id}:`}}}),1);
 assert.equal((await db.stockMovement.aggregate({where:{saleLine:{saleId:BigInt(withChange.result.sale.id)}},_sum:{quantity:true}}))._sum.quantity.toString(),'0');
 // P-1 (M-13): el cobro de un cliente SIN cuenta corriente tampoco se revierte solo; se anula la venta.
 const noCreditPerson=await db.person.create({data:{name:'Flow Cash Customer'}});const noCredit=await db.customer.create({data:{personId:noCreditPerson.id,creditEnabled:false}});
 const noCreditSale=await quoteAndSell({customerId:String(noCredit.id),...consumer([{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'5000'}])},shift);
 const noCreditReverse=await call('POST',`/payments/${noCreditSale.result.payment.id}/reverse`,actors.admin,{reason:'Devolución ficticia sin cuenta',idempotencyKey:key()},409);
 assert.equal(noCreditReverse.code,'CONSUMER_PAYMENT_NEEDS_CANCEL');assert.match(noCreditReverse.message,/sin cuenta corriente/);
 assert.equal((await db.paymentReceipt.findUniqueOrThrow({where:{id:BigInt(noCreditSale.result.payment.id)}})).reversedAt,null,'El 409 no revierte nada');
 const noCreditCancel=await call('POST',`/sales/${noCreditSale.result.sale.id}/cancel`,actors.admin,{reason:'Anulación ficticia sin cuenta',idempotencyKey:key()});
 assert.deepEqual(noCreditCancel.reversedPayments.map(p=>p.id),[noCreditSale.result.payment.id]);
 // D-51: revertir solo el cobro de una venta con descuento por medio de pago (D-5) dejaría la cuenta corriente con el
 // precio de efectivo; se anula la venta. Reglas activas, explícitas: SOLO la del jueves (y viernes) sembrada.
 for(const r of (await call('GET','/commerce/discount-rules',actors.admin)).rules){const want=r.id===seeded[0].id;if(r.active!==want)await call('PATCH',`/commerce/discount-rules/${r.id}`,actors.admin,{active:want,reason:'Reglas ficticias de D-51',idempotencyKey:key()});}
 assert.deepEqual((await call('GET','/commerce/discount-rules',actors.admin)).rules.filter(r=>r.active).map(r=>r.weekdays),[[4,5]],'D-51: solo la regla del jueves');
 const creditPerson=await db.person.create({data:{name:'Flow Credit Customer'}});const credit=await db.customer.create({data:{personId:creditPerson.id,creditEnabled:true}});
 const reverseBody=()=>({reason:'Devolución ficticia con descuento',idempotencyKey:key()});
 const untouched=async(paymentId)=>{assert.equal((await db.paymentReceipt.findUniqueOrThrow({where:{id:BigInt(paymentId)}})).reversedAt,null,'El 409 no revierte nada');assert.equal(await db.accountMovement.count({where:{originKey:{startsWith:`payment-reverse:${paymentId}:`}}}),0,'El 409 no compensa ningún medio');};
 const thuCredit=await quoteAndSell({customerId:String(credit.id),...dated(THU,'1',{payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'5000'}]})},shift,actors.admin);
 assert.equal(thuCredit.q.total,'1900.00');
 assert.equal((await db.priceAdjustment.findFirstOrThrow({where:{line:{saleId:BigInt(thuCredit.result.sale.id)}}})).ruleSnapshot.source,'CASH_POLICY');
 assert.equal((await call('POST',`/payments/${thuCredit.result.payment.id}/reverse`,actors.admin,reverseBody(),409)).code,'PAYMENT_METHOD_DISCOUNT_NEEDS_CANCEL');
 await untouched(thuCredit.result.payment.id);
 assert.deepEqual((await call('POST',`/sales/${thuCredit.result.sale.id}/cancel`,actors.admin,{reason:'Anulación ficticia con descuento',idempotencyKey:key()})).reversedPayments.map(p=>p.id),[thuCredit.result.payment.id]);
 // Efectivo + transferencia: la venta con descuento se cobra completa al confirmar, en un solo cobro con dos medios.
 // Revertirlo da 409 y ninguno de los dos medios se compensa.
 const thuMixed=await quoteAndSell({customerId:String(credit.id),...dated(THU,'1',{payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'900'},{method:'TRANSFER',accountId:accounts.FLOW_MP.id,amount:'1000'}]})},shift,actors.admin);
 assert.equal(thuMixed.q.total,'1900.00');
 assert.equal((await call('POST',`/payments/${thuMixed.result.payment.id}/reverse`,actors.admin,reverseBody(),409)).code,'PAYMENT_METHOD_DISCOUNT_NEEDS_CANCEL');
 await untouched(thuMixed.result.payment.id);
 // Control negativo: un lunes no hay regla activa, y el cobro de un cliente con cuenta corriente se revierte solo.
 const monCredit=await quoteAndSell({customerId:String(credit.id),...dated(MON,'1',{payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'5000'}]})},shift,actors.admin);
 assert.equal(monCredit.q.total,'2000.00');
 assert((await call('POST',`/payments/${monCredit.result.payment.id}/reverse`,actors.admin,reverseBody())).payment.reversedAt,'Sin descuento por medio, el cobro se revierte');
 // Un cobro ya revertido (la venta del jueves se anuló) responde PAYMENT_ALREADY_REVERSED, no "anulá la venta".
 assert.equal((await call('POST',`/payments/${thuCredit.result.payment.id}/reverse`,actors.admin,reverseBody(),409)).code,'PAYMENT_ALREADY_REVERSED');
 // Lo que sigue vende con la fecha de hoy e importes fijos: sin reglas activas, vale cualquier día de la semana.
 await call('PATCH',`/commerce/discount-rules/${seeded[0].id}`,actors.admin,{active:false,reason:'Fin de las reglas ficticias de D-51',idempotencyKey:key()});
 // ── D-44 · Dejar a cuenta corriente: si queda saldo, no corresponde el descuento por medio (D-5) ──
 await call('PATCH',`/commerce/discount-rules/${seeded[0].id}`,actors.admin,{active:true,reason:'Regla del jueves para D-44',idempotencyKey:key()});
 const thuOnAccount=(payments)=>({customerId:String(credit.id),...dated(THU,'1',{payments})});
 const leaves=await quoteAndSell(thuOnAccount([{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'1000',tendered:'1000'}]),shift,actors.admin);
 assert.deepEqual([leaves.q.total,leaves.q.cashDiscountEligible,leaves.q.pending],['2000.00',false,'1000.00'],'Deja saldo: sin 5 %');
 assert.equal(await db.priceAdjustment.count({where:{line:{saleId:BigInt(leaves.result.sale.id)}}}),0);
 const paysAll=await call('POST','/sales/quote',actors.admin,thuOnAccount([{method:'CASH',accountId:accounts.FLOW_PETTY.id,tendered:'5000'}]));
 assert.deepEqual([paysAll.total,paysAll.cashDiscountEligible,paysAll.pending],['1900.00',true,'0.00'],'Cobra todo: con 5 %');
 // Importe aplicado 0: la pantalla no manda ningún cobro y la venta va entera a cuenta corriente.
 const allOnAccount=await quoteAndSell(thuOnAccount([]),shift,actors.admin);
 assert.deepEqual([allOnAccount.q.total,allOnAccount.q.cashDiscountEligible,allOnAccount.q.pending],['2000.00',false,'2000.00']);
 assert.equal(await db.paymentAllocation.count({where:{collectible:{saleId:BigInt(allOnAccount.result.sale.id)}}}),0,'Sin cobro');
 await call('PATCH',`/commerce/discount-rules/${seeded[0].id}`,actors.admin,{active:false,reason:'Fin de la regla del jueves de D-44',idempotencyKey:key()});
 // Pool (paso 2): la respuesta guardada sale ANTES de validar la cotización y la fecha. thuSale se confirmó con la regla
 // del jueves (5 %), que ahora está apagada: un reintento tardío con la misma clave devuelve la venta original, no 409.
 const salesBeforeReplay=await db.sale.count();
 assert.deepEqual(await call('POST','/sales',actors.admin,thuSale.input),thuSale.result,'Reintento tardío: la venta original, no QUOTE_CHANGED');
 assert.equal((await call('POST','/sales',actors.admin,{...thuSale.input,idempotencyKey:key()},409)).code,'QUOTE_CHANGED','Con otra clave, la cotización ya no coincide');
 // Fecha (D-30): si ese mismo usuario ya no pudiera cargar el jueves pasado (pasa a vendedora), el reintento igual devuelve lo
 // guardado; una venta nueva con esa fecha, no.
 const adminUser=await db.user.findUniqueOrThrow({where:{login:'flow_admin'}});const sellerRole=await db.role.findUniqueOrThrow({where:{code:'SELLER'}});
 await db.user.update({where:{id:adminUser.id},data:{roleId:sellerRole.id}});
 try{
  assert.deepEqual(await call('POST','/sales',actors.admin,thuSale.input),thuSale.result,'Reintento tardío fuera de la fecha permitida: la venta original');
  assert.equal((await call('POST','/sales',actors.admin,{...thuSale.input,idempotencyKey:key()},403)).code,'SALE_DATE_NOT_ALLOWED');
 }finally{await db.user.update({where:{id:adminUser.id},data:{roleId:adminUser.roleId}});}
 assert.equal(await db.sale.count(),salesBeforeReplay,'Los reintentos no registran ventas nuevas');
 // D-44: la defensa está en la API, no solo en que el botón no aparezca. Sin cobro, a un cliente sin cuenta corriente
 // o a consumidor final, la venta se rechaza y no registra nada.
 const counts=async()=>[await db.sale.count(),await db.stockMovement.count(),await db.paymentReceipt.count(),await db.accountMovement.count(),await db.auditEvent.count(),await db.operationRequest.count()];
 for(const [who,body,code] of [['sin cuenta corriente',{customerId:String(noCredit.id),...consumer([])},'CREDIT_NOT_ENABLED'],['consumidor final',consumer([]),'CUSTOMER_REQUIRED']]){
  const q=await call('POST','/sales/quote',actors.seller,body);assert.equal(q.pending,q.total,who);
  const before=await counts();
  for(const actor of [actors.seller,actors.admin])assert.equal((await call('POST','/sales',actor,{...body,shiftId:shift.id,idempotencyKey:key(),quoteHash:q.quoteHash},400)).code,code,who);
  assert.deepEqual(await counts(),before,`Nada registrado (${who})`);
 }
 // D-42: el cobro que también pagó un saldo inicial tampoco se revierte desde la anulación, y el mensaje lo dice.
 const opening=await db.customerOpening.create({data:{customerId:credit.id,amount:'500',cutoff:new Date(),sourceKey:'flow-d42-opening'}});const openingDebt=await db.collectible.create({data:{customerId:credit.id,amount:'500',openingId:opening.id}});
 const onCredit=await quoteAndSell({customerId:String(credit.id),...consumer([])},shift,actors.admin);
 const creditDebt=(await call('GET','/collections?customerId='+credit.id,actors.seller)).collectibles.find(x=>x.number===onCredit.result.sale.number);
 const withOpening=await call('POST','/payments',actors.seller,{customerId:String(credit.id),shiftId:shift.id,idempotencyKey:key(),components:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:String(Number(creditDebt.pending)+500)}],allocations:[{collectibleId:creditDebt.id,amount:creditDebt.pending},{collectibleId:String(openingDebt.id),amount:'500'}]});
 const openingShared=await call('POST',`/sales/${onCredit.result.sale.id}/cancel`,actors.admin,{reason:'Anulación ficticia con saldo inicial',idempotencyKey:key()},409);
 assert.equal(openingShared.code,'PAYMENT_SHARED_WITH_OTHER_SALES');
 assert.equal(openingShared.message,`El cobro ${withOpening.payment.id} también pagó otras ventas o saldos iniciales. Revertilo desde Cobros y después anulá esta venta.`);
 assert.equal((await db.paymentReceipt.findUniqueOrThrow({where:{id:BigInt(withOpening.payment.id)}})).reversedAt,null);
 assert.equal((await db.sale.findUniqueOrThrow({where:{id:BigInt(onCredit.result.sale.id)}})).cancelledAt,null);
 // Efectivo + débito: compensa la caja y el pendiente de Payway en la misma operación.
 const paywayBefore=(await call('GET','/accounts',actors.admin)).accounts.find(a=>a.id===accounts.FLOW_PAYWAY.id).balance;
 const cardSale=await quoteAndSell(consumer([{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'500'},{method:'DEBIT',accountId:accounts.FLOW_PAYWAY.id,amount:'1500'}]),shift);
 await call('POST',`/sales/${cardSale.result.sale.id}/cancel`,actors.admin,{reason:'Anulación ficticia con débito',idempotencyKey:key()});
 assert.equal((await call('GET','/accounts',actors.admin)).accounts.find(a=>a.id===accounts.FLOW_PAYWAY.id).balance,paywayBefore);
 // D-42: un cobro que también pagó otra venta no se revierte desde la anulación; nada cambia.
 const sharedA=await quoteAndSell({customerId:String(customer.id),lines:[{skuId:String(unit.id),quantity:'1'}],payments:[]},shift);const sharedB=await quoteAndSell({customerId:String(customer.id),lines:[{skuId:String(unit.id),quantity:'1'}],payments:[]},shift);
 const open=(await call('GET','/collections?customerId='+customer.id,actors.seller)).collectibles;const ca=open.find(x=>x.number===sharedA.result.sale.number),cb=open.find(x=>x.number===sharedB.result.sale.number);
 const sharedPayment=await call('POST','/payments',actors.seller,{customerId:String(customer.id),shiftId:shift.id,idempotencyKey:key(),components:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:String(Number(ca.pending)+Number(cb.pending))}],allocations:[{collectibleId:ca.id,amount:ca.pending},{collectibleId:cb.id,amount:cb.pending}]});
 const sharedCancel=await call('POST',`/sales/${sharedA.result.sale.id}/cancel`,actors.admin,{reason:'Anulación ficticia compartida',idempotencyKey:key()},409);assert.equal(sharedCancel.code,'PAYMENT_SHARED_WITH_OTHER_SALES');assert.match(sharedCancel.message,/^El cobro \d+ también pagó otras ventas o saldos iniciales\./);
 assert.equal((await db.sale.findUniqueOrThrow({where:{id:BigInt(sharedA.result.sale.id)}})).cancelledAt,null);assert.equal((await db.paymentReceipt.findUniqueOrThrow({where:{id:BigInt(sharedPayment.payment.id)}})).reversedAt,null);
 // Falla a mitad de camino (después de revertir el cobro, al compensar el stock): no queda nada aplicado.
 const midway=await quoteAndSell(consumer([{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'2000'}]),shift);
 const soldMovement=await db.stockMovement.findFirstOrThrow({where:{saleLine:{saleId:BigInt(midway.result.sale.id)}}});
 const planted=await db.stockMovement.create({data:{skuId:soldMovement.skuId,warehouseId:soldMovement.warehouseId,saleLineId:soldMovement.saleLineId,quantity:'0.001',postedAt:new Date(),originKey:`sale-cancel:${midway.result.sale.id}:movement:${soldMovement.id}`}});
 const auditsBefore=await db.auditEvent.count(),midwayBefore=await expectedNow(),midwayBody={reason:'Anulación ficticia que falla',idempotencyKey:key()};
 await call('POST',`/sales/${midway.result.sale.id}/cancel`,actors.admin,midwayBody,503);
 assert.equal((await db.paymentReceipt.findUniqueOrThrow({where:{id:BigInt(midway.result.payment.id)}})).reversedAt,null);
 assert.equal(await db.accountMovement.count({where:{originKey:{startsWith:`payment-reverse:${midway.result.payment.id}:`}}}),0);
 assert.equal((await db.sale.findUniqueOrThrow({where:{id:BigInt(midway.result.sale.id)}})).cancelledAt,null);
 assert.equal(await db.auditEvent.count(),auditsBefore);assert.equal(await expectedNow(),midwayBefore);
 await db.stockMovement.delete({where:{id:planted.id}});
 assert.equal((await call('POST',`/sales/${midway.result.sale.id}/cancel`,actors.admin,midwayBody)).reversedPayments.length,1,'Con la misma clave, después de la falla, se anula una sola vez');
 console.log('PASS: F1.4 reglas por día (borde exacto de $30.000), tope y motivo, fecha por rol y mes pasado al contador, cotización ligada al medio y a la regla; F1.5 anulación pagada en un paso (vuelto, débito, cobro compartido, falla a mitad de camino).');
 const current=(await call('GET','/cash/shifts/current',actors.seller)).shift;const counted=(BigInt(current.expectedCash.split('.')[0])-1n).toString();
 await call('POST',`/cash/shifts/${shift.id}/closing`,actors.seller,{idempotencyKey:key()});
 await call('POST',`/cash/shifts/${shift.id}/close`,actors.seller,{countedCash:counted,retainedCash:counted,idempotencyKey:key()},400);
 const closeInput={countedCash:counted,retainedCash:counted,reason:'Synthetic difference of one peso',idempotencyKey:key()};const closed=await call('POST',`/cash/shifts/${shift.id}/close`,actors.seller,closeInput);assert.equal(closed.shift.difference,'-1.00');await relogin('seller');assert.equal((await call('POST',`/cash/shifts/${shift.id}/close`,actors.seller,closeInput)).shift.id,shift.id);
 await call('POST','/sales',actors.seller,{...staleBody,shiftId:shift.id,idempotencyKey:key(),quoteHash:stale.quoteHash},409);
 const adminShift=(await call('POST','/cash/shifts',actors.admin,await blindOpening(actors.admin,accounts.FLOW_PETTY.id,counted))).shift;
 await call('POST',`/cash/shifts/${adminShift.id}/closing`,actors.admin,{idempotencyKey:key()});
 await call('POST',`/cash/shifts/${adminShift.id}/close`,actors.admin,{countedCash:counted,retainedCash:'100',transferToAccountId:accounts.FLOW_MAIN.id,reason:'Explicit synthetic withdrawal',idempotencyKey:key()});
 await relogin('admin','seller');
 const accountAfter=(await call('GET','/accounts',actors.admin)).accounts;assert.equal(accountAfter.find(a=>a.id===accounts.FLOW_PETTY.id).balance,'100.00');assert.equal(await db.transfer.count(),1);assert.equal(await db.accountMovement.count({where:{transferId:{not:null}}}),2);
 await assertLotConsistency(db, 'verify-cash-commerce.mjs');
 console.log('PASS: fresh MySQL financial flow, exact rounding, mixed/partial/multi-invoice collections, race, idempotence, stock, Payway pending, shared cash, differences and explicit withdrawal.');
 // Optional actual-browser flow uses already-built files; no external dependencies needed unless enabled.
 if(process.env.FINANCIAL_BROWSER_MODULE){
  assert.deepEqual((await call('GET','/commerce/discount-rules',actors.admin)).rules.filter(r=>r.active),[],'El paso del navegador corre sin reglas de descuento activas');
  const {chromium}=await import(process.env.FINANCIAL_BROWSER_MODULE);let apiBase='';
  const dist=resolve('apps/web/dist');server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;if(path.startsWith('/api/')){const chunks=[];for await(const c of req)chunks.push(c);const response=await fetch(apiBase+req.url.slice(4),{method:req.method,headers:{...req.headers,host:new URL(apiBase).host},...(chunks.length?{body:Buffer.concat(chunks)}:{})});res.statusCode=response.status;for(const[k,v]of response.headers)if(!['set-cookie','transfer-encoding','content-encoding','content-length'].includes(k))res.setHeader(k,v);const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('set-cookie',cookies);res.end(Buffer.from(await response.arrayBuffer()));return;}const file=resolve(dist,'.'+(path==='/'?'/index.html':decodeURIComponent(path)));if(!file.startsWith(dist+sep)){res.statusCode=403;res.end();return;}await stat(file);res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.css':'text/css'})[extname(file)]??'application/octet-stream');res.end(await readFile(file));}catch{res.statusCode=500;res.end('Test server failed');}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const browserOrigin='http://127.0.0.1:'+server.address().port;
  const browserApp=buildApp({checkDatabase:async()=>{},auth:{store:prismaAuthStore(db),publicOrigin:browserOrigin,secureCookies:false},treasury:prismaTreasuryStore(db),commerce:prismaCommerceStore(db),products:prismaProductsStore(db)});await browserApp.listen({host:'127.0.0.1',port:0});apiBase='http://127.0.0.1:'+browserApp.server.address().port;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const salesBefore=await db.sale.count();
  try{const page=await browser.newPage({viewport:{width:1440,height:1000}});await page.goto(browserOrigin);await page.getByLabel('Usuario',{exact:true}).fill('flow_seller');await page.getByLabel('Contraseña',{exact:true}).fill(password);await page.getByRole('button',{name:'Ingresar',exact:true}).click();await page.getByRole('button',{name:'Caja y turnos',exact:true}).click();
   await page.getByLabel('Caja menor',{exact:true}).selectOption(accounts.FLOW_PETTY.id);
   await page.getByLabel('Efectivo inicial contado',{exact:true}).fill('100');await page.getByRole('button',{name:'Ver diferencia',exact:true}).click();await page.getByText('Sin diferencia',{exact:true}).waitFor();await page.getByRole('button',{name:'Abrir turno',exact:true}).click();await page.getByRole('heading',{name:'Turno abierto de la caja'}).waitFor();
   // Vender (P2/P4 y Loguisoft, 11/2026): con 3 letras aparecen las coincidencias y se agrega desde la lista (Enter busca
   // por código de barras, y el producto de prueba no tiene); el cobro va en el panel lateral, el efectivo
   // completa solo lo que falta ("Entregó" da el vuelto) y la venta se revisa antes de confirmar.
   await page.getByRole('button',{name:'Ventas',exact:true}).click();await page.getByRole('button',{name:'Nueva venta',exact:true}).click();await page.getByLabel('Producto',{exact:true}).fill('FLOW_UNIT');await page.getByRole('listitem').filter({hasText:'Flow Unit Product'}).getByRole('button',{name:'Agregar Flow Unit Product',exact:true}).click();await page.getByRole('cell',{name:/Flow Unit Product/}).first().waitFor();
   await page.getByRole('button',{name:/^Cobrar \$/}).first().click();await page.getByRole('heading',{name:'Cobro de la venta'}).waitFor();await page.getByLabel('Entregó',{exact:true}).fill('2000');
   await page.getByRole('button',{name:'Calcular y revisar venta',exact:true}).click();await page.getByRole('heading',{name:'Revisar y confirmar venta'}).waitFor();await page.getByRole('button',{name:'Confirmar venta',exact:true}).click();await page.getByRole('heading',{name:'¡Gracias por tu compra!'}).waitFor();
   // Después de D-44 no queda ninguna regla de descuento activa (se controla antes de abrir el navegador): el total no
   // depende del día de la semana.
   const browserTotal='2000.00';
   assert.equal(await db.sale.count(),salesBefore+1,'Una sola venta desde el navegador');const browserSale=await db.sale.findFirstOrThrow({orderBy:{id:'desc'}});assert.equal(browserSale.total.toFixed(2),browserTotal);const browserReceipt=await db.paymentReceipt.findFirstOrThrow({orderBy:{id:'desc'}});assert.equal(browserReceipt.total.toFixed(2),browserTotal);
   await page.getByRole('button',{name:'Caja y turnos',exact:true}).click();await page.getByRole('button',{name:'Empezar cierre',exact:true}).click();await page.getByLabel('Efectivo contado al cerrar',{exact:true}).fill(String(100+Number(browserTotal)));await page.getByRole('button',{name:'Confirmar cierre',exact:true}).click();
   // F3.8 (CP-SEG-05): confirmar el cierre cierra la sesión de la vendedora y la web vuelve al ingreso con el motivo.
   await page.getByText('Cerraste la caja: tu sesión se cerró. Volvé a ingresar.',{exact:true}).waitFor();await page.getByLabel('Usuario',{exact:true}).waitFor();
   console.log(`PASS: Chromium opens shared cash, sells from Vender (search, cash with change, review), confirms once (${browserTotal}), closes seller turn and ends her session.`);
  }finally{await browser.close();await browserApp.close();await new Promise(r=>server.close(r));server=undefined;}
 }
} finally {await app.close();if(server)await new Promise(r=>server.close(r));await db.$disconnect();}
