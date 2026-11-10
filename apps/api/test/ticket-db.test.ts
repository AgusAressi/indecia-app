import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createDatabase } from '../src/database.js';
import { prismaCommerceStore } from '../src/commerce/store.js';
import { readSales } from '../src/commerce/sales-query.js';

test('MySQL: confirmación y ticket atómicos, correlativo, destinatario congelado y reintento sin duplicar; rollback completo', {skip:process.env.TICKET_DB_TEST!=='1'},async()=>{
  const url=new URL(process.env.DATABASE_URL??'');
  assert.ok(['localhost','127.0.0.1'].includes(url.hostname)&&url.pathname.endsWith('_dev'),'Solo base local *_dev');
  const db=createDatabase(),marker=`ticket-${randomUUID().slice(0,12)}`,rollback=new Error('ROLLBACK_TICKET_FIXTURE');
  let saleId:bigint|undefined;
  try{
    await assert.rejects(db.$transaction(async tx=>{
      // D-30: una venta con fecha de hace años la carga administración, con motivo.
      const role=await tx.role.findUniqueOrThrow({where:{code:'ADMIN'}});
      const user=await tx.user.create({data:{login:marker,passwordHash:'not-an-authentication-credential',roleId:role.id,mustChangePassword:false}});
      const actor={id:user.id,role:{code:'ADMIN' as const}};
      const account=await tx.account.create({data:{code:marker,name:marker,kind:'PETTY_CASH'}});
      const shift=await tx.shift.create({data:{accountId:account.id,userId:user.id,openedAt:new Date(),openingCash:'0'}});
      const customer=await tx.customer.create({data:{creditEnabled:true,person:{create:{name:marker,email:'fixture@example.com'}}}});
      const sku=await tx.sku.create({data:{code:marker,unit:'UNIT',tracksStock:false,sourceStock:'0',product:{create:{name:'Producto sintético'}},basePrice_sku:{create:{amount:'100',validFrom:new Date(Date.now()-60000)}}}});
      const scoped={$transaction:(fn:(client:typeof tx)=>unknown)=>fn(tx),saleTicket:tx.saleTicket,sale:tx.sale,ticketEmail:tx.ticketEmail} as unknown as PrismaClient;
      const store=prismaCommerceStore(scoped,false);
      const body={customerId:String(customer.id),businessDate:'2000-01-01',businessDateReason:'Venta ficticia atrasada',saleDiscountPercent:'10',discountReason:'Cliente ficticio',lines:[{skuId:String(sku.id),quantity:'1'}],payments:[]};
      const quote=await store.quote(body,actor),input={...body,shiftId:String(shift.id),idempotencyKey:marker,quoteHash:quote.quoteHash};
      const first:any=await store.confirm(input,actor);saleId=BigInt(first.sale.id);
      assert.match(first.sale.number,/^0002-\d{8}$/);assert.equal(first.ticket.number,first.sale.number);assert.equal(first.ticket.customerName,marker);
      assert.equal(first.ticket.pending,'90.00');assert.equal(first.ticket.lines[0].discountPercent,'10');
      const list=await readSales(scoped,{page:1,pageSize:25,number:first.sale.number,from:'2000-01-01',to:'2000-12-31'},actor);
      assert.equal(list.total,1);assert.equal(list.sales[0].hasTicket,true);assert.equal(list.sales[0].businessDate,'2000-01-01');
      // D-44: sin período, administración encuentra la venta (de hace años) por su número, escrito de las tres formas; uno inexistente no trae nada.
      const sequence=BigInt(first.sale.number.slice(5)).toString();
      for(const typed of [sequence,`2-${sequence}`,first.sale.number]){const found=await readSales(scoped,{page:1,pageSize:25,number:typed},actor);assert.equal(found.total,1,typed);assert.equal(found.sales[0]!.id,first.sale.id,typed);}
      assert.equal((await readSales(scoped,{page:1,pageSize:25,number:'0002-99999999'},actor)).total,0);
      // D-52: con filtros que no coinciden, el número exacto igual aparece para administración, con el aviso de lo ignorado.
      const ignoring=await readSales(scoped,{page:1,pageSize:25,number:sequence,customer:'Cliente que no existe',seller:'Nadie',state:'cancelled'},actor);
      assert.equal(ignoring.total,1);assert.equal(ignoring.sales[0]!.id,first.sale.id);assert.deepEqual(ignoring.ignoredFilters,['customer','seller','state']);
      // La vendedora nunca: una venta registrada otro día no aparece, aunque escriba el número completo (ni siendo suya).
      const sellerActor={id:user.id,role:{code:'SELLER' as const}};
      assert.equal((await readSales(scoped,{page:1,pageSize:25,number:first.sale.number},sellerActor)).total,1,'Registrada hoy por ella: sí');
      await tx.sale.update({where:{id:saleId},data:{createdAt:new Date(Date.now()-3*86400000)}});
      assert.equal((await readSales(scoped,{page:1,pageSize:25,number:first.sale.number},sellerActor)).total,0,'De otro día: no');
      assert.equal((await readSales(scoped,{page:1,pageSize:25,number:first.sale.number},actor)).total,1,'Administración sí');
      await tx.person.update({where:{id:customer.personId},data:{name:'Nombre posterior',email:'posterior@example.com'}});
      const viewed:any=await store.ticket!(first.sale.id,actor);
      assert.equal(viewed.ticket.customerName,marker);assert.equal(viewed.email.recipient,'f•••@e•••.com','El ticket muestra el correo enmascarado');assert.equal(viewed.email.configured,false);
      // F1.6: sin pedido, el ticket no entra en la cola aunque el cliente tenga correo.
      assert.equal((await tx.ticketEmail.findUniqueOrThrow({where:{saleId}})).status,'NOT_REQUESTED');assert.equal(viewed.email.status,'NOT_REQUESTED');
      const replay:any=await store.confirm(input,actor);assert.equal(replay.sale.id,first.sale.id);
      // La misma clave con el pedido del correo es otro contenido: no se reutiliza la respuesta guardada.
      await assert.rejects(()=>store.confirm({...input,sendTicketEmail:true},actor),{code:'IDEMPOTENCY_CONFLICT'});
      assert.equal(await tx.saleTicket.count({where:{saleId}}),1);assert.equal(await tx.ticketEmail.count({where:{saleId}}),1);
      const secondBody={...body,businessDate:'2000-01-02'},secondQuote=await store.quote(secondBody,actor);
      const second:any=await store.confirm({...secondBody,shiftId:String(shift.id),idempotencyKey:`${marker}-second`,quoteHash:secondQuote.quoteHash,sendTicketEmail:true},actor);
      // F1.6: con el pedido en el momento, queda pendiente; la auditoría registra el pedido sin el correo (D-022).
      assert.equal((await tx.ticketEmail.findUniqueOrThrow({where:{saleId:BigInt(second.sale.id)}})).status,'PENDING');
      const secondAudit=await tx.auditEvent.findFirstOrThrow({where:{action:'sale.confirmed',entityId:second.sale.id}});
      assert.equal((secondAudit.changes as any).ticketEmailRequested,true);assert.ok(!JSON.stringify(secondAudit.changes).includes('@'),'La auditoría no guarda el correo');
      // Pedirlo después desde el ticket también funciona desde "no pedido", con el correo del cliente, auditado.
      assert.deepEqual(await store.requestTicketEmail!(first.sale.id,{},actor),{status:'PENDING'});
      assert.equal((await tx.ticketEmail.findUniqueOrThrow({where:{saleId}})).recipient,'fixture@example.com');
      assert.equal(await tx.auditEvent.count({where:{action:'sale.ticket.email.queued',entityId:first.sale.id}}),1);
      assert.equal(BigInt(second.sale.number.slice(5)),BigInt(first.sale.number.slice(5))+1n);
      await assert.rejects(()=>store.ticket!(first.sale.id,{id:user.id+1n,role:{code:'SELLER'}}),{code:'TICKET_NOT_FOUND'});
      await store.requestTicketEmail!(first.sale.id,{recipient:'redirect@example.com'},actor);
      assert.equal((await tx.ticketEmail.findUniqueOrThrow({where:{saleId}})).recipient,'fixture@example.com');
      await tx.ticketEmail.update({where:{saleId},data:{status:'NO_RECIPIENT',recipient:null}});
      await store.requestTicketEmail!(first.sale.id,{recipient:'solo-este-ticket@example.com'},actor);
      await store.requestTicketEmail!(first.sale.id,{recipient:'otro@example.com'},actor);
      assert.equal((await tx.ticketEmail.findUniqueOrThrow({where:{saleId}})).recipient,'solo-este-ticket@example.com');
      assert.equal((await tx.person.findUniqueOrThrow({where:{id:customer.personId}})).email,'posterior@example.com');
      assert.equal(await tx.accountMovement.count({where:{shiftId:shift.id}}),0);
      throw rollback;
    },{timeout:30000}),error=>error===rollback);
    assert.equal(await db.user.count({where:{login:marker}}),0);
    if(saleId)assert.equal(await db.saleTicket.count({where:{saleId}}),0);
  }finally{await db.$disconnect();}
});
