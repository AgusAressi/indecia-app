import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { createDatabase } from '../src/database.js';
import { prismaCommerceStore } from '../src/commerce/store.js';
import { readSales } from '../src/commerce/sales-query.js';

test('MySQL: confirmación y ticket atómicos, correlativo, destinatario congelado y reintento sin duplicar; rollback completo', {skip:process.env.TICKET_DB_TEST!=='1'},async()=>{
  const url=new URL(process.env.DATABASE_URL??'');
  const name=decodeURIComponent(url.pathname.slice(1)).toLowerCase();
  assert.ok(['localhost','127.0.0.1'].includes(url.hostname)&&/^[a-z0-9_]+_dev$/.test(name)&&name!=='indecia_dev','Solo base local *_dev de prueba, nunca indecia_dev');
  const db=createDatabase(),marker=`ticket-${randomUUID().slice(0,12)}`,rollback=new Error('ROLLBACK_TICKET_FIXTURE');
  let saleId:bigint|undefined;
  try{
    await assert.rejects(db.$transaction(async tx=>{
      // D-30: una venta con fecha de hace años la carga administración, con motivo.
      // Autónomo: crea lo que necesita dentro de la transacción que se revierte (corre solo sobre una base recién migrada).
      const role=await tx.role.upsert({where:{code:'ADMIN'},create:{code:'ADMIN'},update:{}});
      const user=await tx.user.create({data:{login:marker,passwordHash:'not-an-authentication-credential',roleId:role.id,mustChangePassword:false}});
      const actor={id:user.id,role:{code:'ADMIN' as const}};
      const account=await tx.account.create({data:{code:marker,name:marker,kind:'PETTY_CASH'}});
      const shift=await tx.shift.create({data:{accountId:account.id,userId:user.id,openedAt:new Date(),openingCash:'0'}});
      const customer=await tx.customer.create({data:{creditEnabled:true,person:{create:{name:marker,email:'fixture@example.com'}}}});
      const sku=await tx.sku.create({data:{code:marker,unit:'UNIT',tracksStock:false,sourceStock:'0',product:{create:{name:'Producto sintético'}},basePrice_sku:{create:{amount:'100',validFrom:new Date(Date.now()-60000)}}}});
      const scoped={$transaction:(fn:(client:typeof tx)=>unknown)=>fn(tx),saleTicket:tx.saleTicket,sale:tx.sale,ticketEmail:tx.ticketEmail} as unknown as PrismaClient;
      // F1.6: `store` con el envío apagado (D-29); `storeOn` con el envío activo.
      const store=prismaCommerceStore(scoped,false),storeOn=prismaCommerceStore(scoped,true);
      // 01/01/2000 sábado y 02/01 domingo, sin pagos y por debajo de $30.000: ninguna regla por medio de pago aplica (D-41).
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
      // Con el envío apagado, pedirlo al confirmar se rechaza (y no se registra la venta).
      await assert.rejects(()=>store.confirm({...secondBody,shiftId:String(shift.id),idempotencyKey:`${marker}-off`,quoteHash:secondQuote.quoteHash,sendTicketEmail:true},actor),{code:'TICKET_EMAIL_DISABLED'});
      const second:any=await storeOn.confirm({...secondBody,shiftId:String(shift.id),idempotencyKey:`${marker}-second`,quoteHash:secondQuote.quoteHash,sendTicketEmail:true},actor);
      // F1.6: con el pedido en el momento, queda pendiente; la auditoría registra el pedido sin el correo (D-022).
      assert.equal((await tx.ticketEmail.findUniqueOrThrow({where:{saleId:BigInt(second.sale.id)}})).status,'PENDING');
      const secondAudit=await tx.auditEvent.findFirstOrThrow({where:{action:'sale.confirmed',entityId:second.sale.id}});
      assert.equal((secondAudit.changes as any).ticketEmailRequested,true);assert.ok(!JSON.stringify(secondAudit.changes).includes('@'),'La auditoría no guarda el correo');
      // Pedirlo después desde el ticket también funciona desde "no pedido", con el correo del cliente, auditado.
      await assert.rejects(()=>store.requestTicketEmail!(first.sale.id,{},actor),{code:'TICKET_EMAIL_DISABLED'},'Con el envío apagado no se acepta el pedido');
      assert.deepEqual(await storeOn.requestTicketEmail!(first.sale.id,{},actor),{status:'PENDING'});
      const own=await tx.ticketEmail.findUniqueOrThrow({where:{saleId}});
      assert.equal(own.recipient,'fixture@example.com');assert.equal(own.redacted,false,'Al correo del cliente sale completo');
      assert.equal(await tx.auditEvent.count({where:{action:'sale.ticket.email.queued',entityId:first.sale.id}}),1);
      assert.equal(BigInt(second.sale.number.slice(5)),BigInt(first.sale.number.slice(5))+1n);
      await assert.rejects(()=>store.ticket!(first.sale.id,{id:user.id+1n,role:{code:'SELLER'}}),{code:'TICKET_NOT_FOUND'});
      await storeOn.requestTicketEmail!(first.sale.id,{recipient:'redirect@example.com'},actor);
      assert.equal((await tx.ticketEmail.findUniqueOrThrow({where:{saleId}})).recipient,'fixture@example.com');
      await tx.ticketEmail.update({where:{saleId},data:{status:'NO_RECIPIENT',recipient:null}});
      await storeOn.requestTicketEmail!(first.sale.id,{recipient:'solo-este-ticket@example.com'},actor);
      await storeOn.requestTicketEmail!(first.sale.id,{recipient:'otro@example.com'},actor);
      const other=await tx.ticketEmail.findUniqueOrThrow({where:{saleId}});
      assert.equal(other.recipient,'solo-este-ticket@example.com');assert.equal(other.redacted,true,'A otro correo sale sin datos del cliente');
      // Auditoría: quién y cuándo (el evento) y el destino enmascarado, sin el correo completo.
      const queued=await tx.auditEvent.findFirstOrThrow({where:{action:'sale.ticket.email.queued',entityId:first.sale.id},orderBy:{id:'desc'}});
      assert.equal(queued.actorId,user.id);assert.equal((queued.changes as any).recipientHint,'s•••@e•••.com');assert.equal((queued.changes as any).redacted,true);
      assert.ok(!JSON.stringify(queued.changes).includes('solo-este-ticket'),'Sin el correo completo');
      // Un reintento sin correo nuevo (envío incierto) mantiene la marca: sigue saliendo sin datos del cliente.
      await tx.ticketEmail.update({where:{saleId},data:{status:'UNKNOWN'}});
      await storeOn.requestTicketEmail!(first.sale.id,{retry:true},actor);
      const retried=await tx.ticketEmail.findUniqueOrThrow({where:{saleId}});
      assert.equal(retried.status,'PENDING');assert.equal(retried.recipient,'solo-este-ticket@example.com');assert.equal(retried.redacted,true);
      // D-59: el correo guardado al vender es inmutable. Después de un envío a otro correo (arriba), sigue siendo la referencia.
      assert.equal((await tx.ticketEmail.findUniqueOrThrow({where:{saleId}})).saleRecipient,'fixture@example.com');
      // El cliente sigue recibiendo el ticket completo en su correo, aunque antes se haya mandado a otro.
      await tx.ticketEmail.update({where:{saleId},data:{status:'FAILED'}});
      await storeOn.requestTicketEmail!(first.sale.id,{recipient:' Fixture@Example.com '},actor);
      const back=await tx.ticketEmail.findUniqueOrThrow({where:{saleId}});
      assert.equal(back.redacted,false,'Al correo guardado al vender sale completo');assert.equal(back.saleRecipient,'fixture@example.com');
      // El correo actual de la ficha (cambiado después de la venta) no cuenta, aunque coincida: sale sin datos del cliente.
      await tx.ticketEmail.update({where:{saleId},data:{status:'FAILED'}});
      await storeOn.requestTicketEmail!(first.sale.id,{recipient:'Posterior@Example.com'},actor);
      const fromFile=await tx.ticketEmail.findUniqueOrThrow({where:{saleId}});
      assert.equal(fromFile.redacted,true,'El correo nuevo de la ficha no cuenta');assert.equal(fromFile.saleRecipient,'fixture@example.com','La referencia no cambia');
      // Si el cliente no tenía correo al vender, cualquier correo cuenta como otro.
      await tx.ticketEmail.update({where:{saleId},data:{status:'NO_RECIPIENT',recipient:null,saleRecipient:null,redacted:false}});
      await storeOn.requestTicketEmail!(first.sale.id,{recipient:'posterior@example.com'},actor);
      assert.equal((await tx.ticketEmail.findUniqueOrThrow({where:{saleId}})).redacted,true);
      assert.equal((await tx.person.findUniqueOrThrow({where:{id:customer.personId}})).email,'posterior@example.com');
      assert.equal(await tx.accountMovement.count({where:{shiftId:shift.id}}),0);
      throw rollback;
    },{timeout:30000}),error=>error===rollback);
    assert.equal(await db.user.count({where:{login:marker}}),0);
    if(saleId)assert.equal(await db.saleTicket.count({where:{saleId}}),0);
  }finally{await db.$disconnect();}
});
