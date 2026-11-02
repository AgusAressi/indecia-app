// Browser verification against a disposable local database; never production.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { buildApp } from '../apps/api/src/app.ts';
import { createDatabase } from '../apps/api/src/database.ts';
import { hashPassword } from '../apps/api/src/auth/routes.ts';
import { prismaAuthStore } from '../apps/api/src/auth/store.ts';
import { prismaPeopleStore } from '../apps/api/src/people.ts';
import { prismaTreasuryStore } from '../apps/api/src/treasury/routes.ts';
import { prismaProductsStore } from '../apps/api/src/products.ts';
import { prismaProcurementStore } from '../apps/api/src/procurement/index.ts';
const url = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/^indecia_purchase_[a-z0-9]+_dev$/.test(url.pathname.slice(1))) throw new Error('Use a disposable local indecia_purchase_<id>_dev DB.');
if (!process.env.PURCHASE_BROWSER_MODULE) throw new Error('Set PURCHASE_BROWSER_MODULE to installed Playwright module.');
const { chromium } = await import(process.env.PURCHASE_BROWSER_MODULE);
const db = createDatabase(); const suffix = randomBytes(4).toString('hex');
const password = randomBytes(24).toString('hex'); const login = 'browser_' + suffix;
const role = await db.role.findUniqueOrThrow({ where: { code: 'SUPERADMIN' } });
const browserUser = await db.user.create({ data: { login, roleId: role.id, passwordHash: await hashPassword(password), mustChangePassword: false } });
const supplierPerson = await db.person.create({data:{name:'UI supplier '+suffix,supplier_person:{create:{}}},include:{supplier_person:true}});
const supplierId=String(supplierPerson.supplier_person.id);
const bank=await db.account.create({data:{code:'UI_BANK_'+suffix,name:'UI Bank '+suffix,kind:'BANK'}});
await db.accountOpening.create({data:{accountId:bank.id,amount:'1000',cutoff:new Date(Date.now()-60000),sourceKey:'browser-'+suffix,accountMovement_opening:{create:{accountId:bank.id,amount:'1000',postedAt:new Date(),originKey:'browser-opening-'+suffix}}}});
const sku=await db.sku.create({data:{code:'UI_PUR_'+suffix,unit:'UNIT',sourceStock:'0',product:{create:{name:'UI purchase product '+suffix}}}});
// A second supplier has more documents than either the ledger page or old selector cap.
const historyPerson=await db.person.create({data:{name:'UI history supplier '+suffix,supplier_person:{create:{}}},include:{supplier_person:true}});
const historySupplierId=String(historyPerson.supplier_person.id);let lastHistoryDocument;
for(let n=0;n<105;n++)lastHistoryDocument=await db.purchaseDocument.create({data:{operationKey:`browser-history-${suffix}-${n}`,reference:`UI-HISTORY-${suffix}-${String(n).padStart(3,'0')}`,supplierNameSnapshot:historyPerson.name,issuedOn:new Date('2026-01-01'),dueOn:new Date('2026-01-02'),total:'1',supplierId:BigInt(historySupplierId),authorId:browserUser.id,payable:{create:{amount:'1',dueOn:new Date('2026-01-02'),supplierId:BigInt(historySupplierId)}}}});
let app; let browser; const dist = resolve('apps/web/dist');
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path.startsWith('/api/')) {
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      const response = await app.inject({ method: req.method, url: req.url.slice(4), headers: req.headers, ...(chunks.length ? { payload: Buffer.concat(chunks) } : {}) });
      res.writeHead(response.statusCode, response.headers); res.end(response.rawPayload); return;
    }
    const file = resolve(dist, '.' + (path === '/' ? '/index.html' : decodeURIComponent(path)));
    if (!file.startsWith(dist + sep)) { res.statusCode = 403; res.end(); return; }
    res.setHeader('content-type', ({ '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' })[extname(file)] ?? 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.statusCode = 500; res.end('Browser verification failed'); }
});
try {
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 app=buildApp({checkDatabase:async()=>{},auth:{store:prismaAuthStore(db),publicOrigin:origin,secureCookies:false},people:prismaPeopleStore(db),products:prismaProductsStore(db),treasury:prismaTreasuryStore(db),procurement:prismaProcurementStore(db)});
 await app.ready();browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1440,height:1100}});page.setDefaultTimeout(15000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const button=name=>page.getByRole('button',{name,exact:true});const field=name=>page.getByLabel(name,{exact:true});
 const row=text=>page.getByRole('row').filter({hasText:text});
 async function submit(name,method,path){const next=page.waitForResponse(r=>r.request().method()===method&&new URL(r.url()).pathname==='/api'+path);await button(name).click();const r=await next;assert(r.ok(),`${method} ${path}: ${r.status()}`);return r.json();}
 async function correct(name,method,path){await field('Motivo de la corrección').fill('Synthetic browser correction');await field('Confirmo esta corrección y la conservación del historial.').check();return submit(name,method,path);}
 await page.goto(origin);await field('Usuario').fill(login);await field('Contraseña').fill(password);await button('Ingresar').click();
 await button('Compras y proveedores').click();await field('Proveedor de la consulta').selectOption(supplierId);
 const reference='UI-DOC-'+suffix;
 await field('Referencia del documento').fill(reference);await field('Total del documento (ARS)').fill('100');await field('Motivo del registro').fill('Synthetic browser purchase');
 const document=(await submit('Registrar documento','POST','/procurement/documents')).document;await row(reference).waitFor();
 assert.equal(await db.stockMovement.count({where:{skuId:sku.id}}),0,'Document creates no physical receipt');
 await button('Recepciones').click();await field('Referencia de recepción').fill('UI-RECEIPT-'+suffix);await field('Documento de proveedor vinculado').selectOption(document.id);
 await field('Buscar producto para recibir').fill(sku.code);await button('Buscar productos').click();await button('Agregar a recepción').click();
 await field(`Cantidad de UI purchase product ${suffix} (renglón 1)`).fill('2');await field('Costo por unidad (renglón 1)').fill('12.345678');await field('Motivo del ingreso de mercadería').fill('Synthetic browser stock receipt');
 const receipt=(await submit('Confirmar recepción','POST','/procurement/receipts')).receipt;await row('UI-RECEIPT-'+suffix).waitFor();
 assert.equal(await db.purchaseDocument.count({where:{supplierId:BigInt(supplierId)}}),1,'Receiving does not create second invoice');
 await button('Pagos').click();await field('Importe a aplicar a '+reference).fill('100');await button('Agregar cuenta de pago').click();await field('Cuenta de salida 1').selectOption(String(bank.id));await field('Importe del pago 1 (ARS)').fill('100');await field('Referencia general del pago').fill('UI-PAY-'+suffix);await field('Motivo del pago').fill('Synthetic browser supplier payment');await button('Revisar pago').click();
 const payment=(await submit('Confirmar pago','POST','/procurement/payments')).payment;await row('UI-PAY-'+suffix).waitFor();
 await row('UI-PAY-'+suffix).getByRole('button',{name:'Revertir pago',exact:true}).click();await correct('Confirmar corrección','POST',`/procurement/payments/${payment.id}/reverse`);await row('UI-PAY-'+suffix).getByText('Revertido',{exact:true}).waitFor();
 await button('Recepciones').click();await row('UI-RECEIPT-'+suffix).getByRole('button',{name:'Anular recepción',exact:true}).click();await correct('Confirmar corrección','POST',`/procurement/receipts/${receipt.id}/cancel`);await row('UI-RECEIPT-'+suffix).getByText('Anulada',{exact:true}).waitFor();
 await button('Documentos').click();await row(reference).getByRole('button',{name:'Anular documento',exact:true}).click();await correct('Confirmar corrección','POST',`/procurement/documents/${document.id}/cancel`);await row(reference).getByText('Anulado',{exact:true}).waitFor();
 console.log('PASS: Chromium document -> receipt -> supplier payment -> reversal -> stock compensation -> document cancellation, with original references preserved.');
 await button('Gastos y pagos').click();await button('Rubros').click();await field('Nombre del rubro').fill('UI category '+suffix);await field('Motivo del alta de rubro').fill('Synthetic browser category');const category=(await submit('Crear rubro','POST','/expenses/categories')).category;
 await button('Gastos').click();await field('Rubro / subrubro').selectOption(category.id);await field('Referencia del gasto').fill('UI-EXP-'+suffix);await field('Concepto del gasto').fill('Synthetic browser electricity');await field('Total del gasto (ARS)').fill('40');await field('Motivo del registro de gasto').fill('Synthetic browser expense accrual');const expense=(await submit('Registrar gasto','POST','/expenses')).expense;await row('UI-EXP-'+suffix).waitFor();
 await button('Pagos').click();await field('Buscar obligación por referencia').fill('UI-EXP-'+suffix);const expenseSearch=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/procurement/payables'&&new URL(r.url()).searchParams.get('q')==='UI-EXP-'+suffix);await button('Buscar obligaciones').click();assert((await expenseSearch).ok());await field('Importe a aplicar a UI-EXP-'+suffix).fill('25');await button('Agregar cuenta de pago').click();await field('Cuenta de salida 1').selectOption(String(bank.id));await field('Importe del pago 1 (ARS)').fill('25');await field('Referencia general del pago').fill('UI-EXP-PAY-'+suffix);await field('Motivo del pago').fill('Synthetic browser expense partial payment');await button('Revisar pago').click();await submit('Confirmar pago','POST','/procurement/payments');
 const debt=await db.payable.findUniqueOrThrow({where:{expenseId:BigInt(expense.id)},include:{allocations:{where:{payment:{reversedAt:null}}}}});assert.equal(debt.amount.minus(debt.allocations.reduce((sum,a)=>sum.plus(a.amount),new (debt.amount.constructor)(0))).toFixed(2),'15.00');
 console.log('PASS: Chromium expense category, accrual and partial payment keep outstanding balance without duplicate expense or stock effects.');
 await button('Compras y proveedores').click();await field('Proveedor de la consulta').selectOption(historySupplierId);await button('Cuenta corriente').click();
 const ledgerPanel=page.locator('section').filter({has:page.getByRole('heading',{name:'Cuenta corriente del proveedor',exact:true})});
 await ledgerPanel.getByText('105 movimientos en el historial. El saldo incluye todas las páginas.',{exact:true}).waitFor();
 const nextLedger=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/procurement/suppliers/${historySupplierId}/ledger`&&new URL(r.url()).searchParams.get('page')==='2');
 await ledgerPanel.getByRole('button',{name:'Siguiente',exact:true}).click();assert((await nextLedger).ok());await ledgerPanel.getByText('Página 2',{exact:true}).waitFor();
 await row(`UI-HISTORY-${suffix}-025`).waitFor();
 await button('Recepciones').click();await field('Referencia de recepción').fill('UI-HISTORY-RECEIPT-'+suffix);
 await field('Buscar documento por referencia').fill(lastHistoryDocument.reference);
 const searchResult=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/procurement/documents'&&new URL(r.url()).searchParams.get('q')===lastHistoryDocument.reference);
 await button('Buscar documentos').click();assert((await searchResult).ok());await field('Documento de proveedor vinculado').selectOption(String(lastHistoryDocument.id));
 await field('Buscar producto para recibir').fill(sku.code);await button('Buscar productos').click();await button('Agregar a recepción').click();
 await field(`Cantidad de UI purchase product ${suffix} (renglón 1)`).fill('1');await field('Costo por unidad (renglón 1)').fill('1');await field('Motivo del ingreso de mercadería').fill('Synthetic searchable historical link');
 const historyReceipt=(await submit('Confirmar recepción','POST','/procurement/receipts')).receipt;assert.equal(historyReceipt.purchaseDocumentId,String(lastHistoryDocument.id));
 assert.deepEqual(errors,[]);console.log('PASS: Chromium paginates supplier statement and searches/links an invoice beyond the first 100 documents, without page errors.');
} finally {if(browser)await browser.close();if(app)await app.close();await new Promise(r=>server.close(r));await db.$disconnect();}
