// Disposable local financial test database only. Never point at a user's development/production DB.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { createDatabase } from '../apps/api/src/database.ts';
import { buildApp } from '../apps/api/src/app.ts';
import { hashPassword } from '../apps/api/src/auth/routes.ts';
import { prismaAuthStore } from '../apps/api/src/auth/store.ts';
import { prismaTreasuryStore } from '../apps/api/src/treasury/routes.ts';
import { prismaCommerceStore } from '../apps/api/src/commerce/index.ts';
import { prismaProductsStore } from '../apps/api/src/products.ts';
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
 const shift=(await call('POST','/cash/shifts',actors.seller,await blindOpening(actors.seller,accounts.FLOW_PETTY.id,'10000'))).shift;
 await call('POST','/cash/transfers',actors.seller,{fromAccountId:accounts.FLOW_PETTY.id,toAccountId:accounts.FLOW_MAIN.id,amount:'1',shiftId:shift.id,reason:'Forbidden withdrawal',idempotencyKey:key()},403);
 const list=await db.priceList.create({data:{name:'Flow 5%',discountPercent:'5',surchargePercent:'0'}});const person=await db.person.create({data:{name:'Flow Customer'}});const customer=await db.customer.create({data:{personId:person.id,creditEnabled:true,priceListId:list.id}});
 const unit=await db.sku.create({data:{code:'FLOW_UNIT',unit:'UNIT',sourceStock:'2.5000',sourceCost:'500',product:{create:{name:'Flow Unit Product'}},basePrice_sku:{create:{amount:'2000',validFrom:new Date(Date.now()-60000)}}}});
 const kg=await db.sku.create({data:{code:'FLOW_KG',unit:'KG',sourceStock:'10.0005',sourceCost:'8000',product:{create:{name:'Flow Bulk Product'}},basePrice_sku:{create:{amount:'12345',validFrom:new Date(Date.now()-60000)}}}});
 await call('PATCH','/commerce/policy',actors.super,{cashDiscountPercent:'5',reason:'Synthetic financial test policy'});
 await call('POST','/sales/quote',actors.seller,{lines:[{skuId:String(unit.id),quantity:'0.5'}],payments:[]},400);
 await call('POST','/sales/quote',actors.seller,{lines:[{skuId:String(kg.id),quantity:'0.0001'}],payments:[]},400);
 const mixed={customerId:String(customer.id),lines:[{skuId:String(unit.id),quantity:'1',manualDiscountPercent:'10'},{skuId:String(kg.id),quantity:'0.125'}],payments:[{method:'CASH',accountId:accounts.FLOW_PETTY.id,amount:'1000'},{method:'QR',accountId:accounts.FLOW_PAYWAY.id,amount:'2265',reference:'FLOW-QR'}]};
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
 const current=(await call('GET','/cash/shifts/current',actors.seller)).shift;const counted=(BigInt(current.expectedCash.split('.')[0])-1n).toString();
 await call('POST',`/cash/shifts/${shift.id}/closing`,actors.seller,{idempotencyKey:key()});
 await call('POST',`/cash/shifts/${shift.id}/close`,actors.seller,{countedCash:counted,retainedCash:counted,idempotencyKey:key()},400);
 const closeInput={countedCash:counted,retainedCash:counted,reason:'Synthetic difference of one peso',idempotencyKey:key()};const closed=await call('POST',`/cash/shifts/${shift.id}/close`,actors.seller,closeInput);assert.equal(closed.shift.difference,'-1.00');assert.equal((await call('POST',`/cash/shifts/${shift.id}/close`,actors.seller,closeInput)).shift.id,shift.id);
 await call('POST','/sales',actors.seller,{...staleBody,shiftId:shift.id,idempotencyKey:key(),quoteHash:stale.quoteHash},409);
 const adminShift=(await call('POST','/cash/shifts',actors.admin,await blindOpening(actors.admin,accounts.FLOW_PETTY.id,counted))).shift;
 await call('POST',`/cash/shifts/${adminShift.id}/closing`,actors.admin,{idempotencyKey:key()});
 await call('POST',`/cash/shifts/${adminShift.id}/close`,actors.admin,{countedCash:counted,retainedCash:'100',transferToAccountId:accounts.FLOW_MAIN.id,reason:'Explicit synthetic withdrawal',idempotencyKey:key()});
 const accountAfter=(await call('GET','/accounts',actors.admin)).accounts;assert.equal(accountAfter.find(a=>a.id===accounts.FLOW_PETTY.id).balance,'100.00');assert.equal(await db.transfer.count(),1);assert.equal(await db.accountMovement.count({where:{transferId:{not:null}}}),2);
 console.log('PASS: fresh MySQL financial flow, exact rounding, mixed/partial/multi-invoice collections, race, idempotence, stock, Payway pending, shared cash, differences and explicit withdrawal.');
 // Optional actual-browser flow uses already-built files; no external dependencies needed unless enabled.
 if(process.env.FINANCIAL_BROWSER_MODULE){
  const {chromium}=await import(process.env.FINANCIAL_BROWSER_MODULE);let apiBase='';
  const dist=resolve('apps/web/dist');server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;if(path.startsWith('/api/')){const chunks=[];for await(const c of req)chunks.push(c);const response=await fetch(apiBase+req.url.slice(4),{method:req.method,headers:{...req.headers,host:new URL(apiBase).host},...(chunks.length?{body:Buffer.concat(chunks)}:{})});res.statusCode=response.status;for(const[k,v]of response.headers)if(!['set-cookie','transfer-encoding','content-encoding','content-length'].includes(k))res.setHeader(k,v);const cookies=response.headers.getSetCookie();if(cookies.length)res.setHeader('set-cookie',cookies);res.end(Buffer.from(await response.arrayBuffer()));return;}const file=resolve(dist,'.'+(path==='/'?'/index.html':decodeURIComponent(path)));if(!file.startsWith(dist+sep)){res.statusCode=403;res.end();return;}await stat(file);res.setHeader('content-type',({'.html':'text/html','.js':'application/javascript','.css':'text/css'})[extname(file)]??'application/octet-stream');res.end(await readFile(file));}catch{res.statusCode=500;res.end('Test server failed');}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const browserOrigin='http://127.0.0.1:'+server.address().port;
  const browserApp=buildApp({checkDatabase:async()=>{},auth:{store:prismaAuthStore(db),publicOrigin:browserOrigin,secureCookies:false},treasury:prismaTreasuryStore(db),commerce:prismaCommerceStore(db),products:prismaProductsStore(db)});await browserApp.listen({host:'127.0.0.1',port:0});apiBase='http://127.0.0.1:'+browserApp.server.address().port;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  try{const page=await browser.newPage({viewport:{width:1440,height:1000}});await page.goto(browserOrigin);await page.getByLabel('Usuario',{exact:true}).fill('flow_seller');await page.getByLabel('Contraseña',{exact:true}).fill(password);await page.getByRole('button',{name:'Ingresar',exact:true}).click();await page.getByRole('button',{name:'Caja y turnos',exact:true}).click();
   await page.getByLabel('Caja menor',{exact:true}).selectOption(accounts.FLOW_PETTY.id);
   await page.getByLabel('Efectivo inicial contado',{exact:true}).fill('100');await page.getByRole('button',{name:'Ver diferencia',exact:true}).click();await page.getByText('Sin diferencia',{exact:true}).waitFor();await page.getByRole('button',{name:'Abrir turno',exact:true}).click();await page.getByRole('heading',{name:'Turno abierto de la caja'}).waitFor();
   await page.getByRole('button',{name:'Ventas',exact:true}).click();await page.getByLabel('Buscar producto o código',{exact:true}).fill('FLOW_UNIT');await page.getByRole('button',{name:'Buscar productos',exact:true}).click();await page.getByRole('button',{name:'Agregar',exact:true}).click();
   await page.getByRole('button',{name:'Calcular importe sin cobro',exact:true}).click();await page.getByText(/Importe calculado sin cobro/).waitFor();await page.getByRole('button',{name:'Agregar medio de pago',exact:true}).click();await page.getByRole('button',{name:/^Usar total calculado:/}).click();
   await page.getByRole('button',{name:'Calcular y revisar venta',exact:true}).click();await page.getByRole('heading',{name:'Revisar antes de confirmar'}).waitFor();await page.getByRole('button',{name:/^Usar total calculado:/}).click();await page.getByRole('button',{name:'Calcular y revisar venta',exact:true}).click();await page.getByRole('button',{name:'Confirmar venta',exact:true}).click();await page.getByText(/Venta .* confirmada\./).waitFor();
   assert.equal(await db.sale.count(),6);const browserReceipt=await db.paymentReceipt.findFirstOrThrow({orderBy:{id:'desc'}});assert.equal(browserReceipt.total.toFixed(2),'1900.00');
   await page.getByRole('button',{name:'Caja y turnos',exact:true}).click();await page.getByRole('button',{name:'Empezar cierre',exact:true}).click();await page.getByLabel('Efectivo contado al cerrar',{exact:true}).fill('2000');await page.getByRole('button',{name:'Confirmar cierre',exact:true}).click();await page.getByRole('heading',{name:'Abrir turno',exact:true}).waitFor();
   console.log('PASS: Chromium opens shared cash, calculates a sale, fills/requotes discounted full cash payment, confirms once and closes seller turn.');
  }finally{await browser.close();await browserApp.close();await new Promise(r=>server.close(r));server=undefined;}
 }
} finally {await app.close();if(server)await new Promise(r=>server.close(r));await db.$disconnect();}
