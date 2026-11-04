import test from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import { calculateQuote } from '../src/commerce/calculation.js';
import { ticketNumber, validTicketEmail, makeTicket, ticketEmailContent, type Ticket } from '../src/commerce/ticket.js';
import { createTicketMailer, mailFailure, ticketEmailWorker } from '../src/commerce/ticket-mail.js';

function fixture(): Ticket {
  const input={lines:[{skuId:'1',quantity:'0.125',manualDiscountPercent:'10'}],payments:[{method:'CASH' as const,accountId:'9',amount:'1125.00'}]};
  const quote=calculateQuote(input,[{id:'1',name:'Almendras <script>alert(1)</script>',unit:'KG',price:'10000',stock:'5'}],'0','0');
  return makeTicket({id:12n,number:ticketNumber(1n),businessDate:new Date('2020-01-01'),createdAt:new Date('2026-11-04T12:00:00Z')},'Cliente <img src=x>',quote,input);
}
test('numeración independiente de IDs: correlativos con ancho fijo y sin wrap al agotar la serie',()=>{
  assert.equal(ticketNumber(1n),'0001-00000001');assert.equal(ticketNumber(42n),'0001-00000042');assert.equal(ticketNumber(99999999n),'0001-99999999');
  assert.throws(()=>ticketNumber(0n));assert.throws(()=>ticketNumber(100000000n));
});
test('ticket usa snapshots exactos y correo HTML escapa nombres, sin cuentas internas ni recursos remotos',()=>{
  const ticket=fixture();assert.equal(ticket.discountAmount,'125');assert.equal(ticket.total,'1125.00');
  assert.equal(ticket.lines[0].quantity,'0.125');assert.equal(ticket.payments[0].method,'CASH');
  assert.equal(JSON.stringify(ticket).includes('accountId'),false);assert.equal('stockAvailable' in ticket.lines[0],false);
  const message=ticketEmailContent(ticket);assert.match(message.html,/&lt;script&gt;/);assert.equal(message.html.includes('<script>'),false);assert.equal(message.html.includes('<img'),false);
  assert.match(message.text,/Efectivo/);assert.match(message.html,/\$ 1\.125,00/);assert.equal(message.html.includes('https://'),false);
  assert.equal(validTicketEmail('cliente@example.com'),true);
  for(const value of ['a@b.com\r\nBcc: c@d.com','a@b.com,c@d.com','Name <a@b.com>','x',null])assert.equal(validTicketEmail(value),false);
});
test('correo no se habilita con configuración parcial y fallos inciertos no se reenvían automáticamente',()=>{
  assert.equal(createTicketMailer({}),null);assert.equal(createTicketMailer({TICKET_EMAIL_ENABLED:'true',TICKET_FROM_EMAIL:'a@b.com'}),null);
  assert.equal(mailFailure({responseCode:450},1).status,'PENDING');assert.equal(mailFailure({responseCode:450},5).status,'FAILED');
  assert.equal(mailFailure({code:'EAUTH'},1).status,'FAILED');assert.equal(mailFailure({code:'ETIMEDOUT'},1).status,'UNKNOWN');
});
test('ticket conserva importes pequeños sin notación científica para pantalla y correo',()=>{
  const input={lines:[{skuId:'1',quantity:'0.001',manualDiscountPercent:'0.0001'}],payments:[]};
  const quote=calculateQuote(input,[{id:'1',name:'Granel',unit:'KG',price:'0.001',stock:'1'}],'0','0');
  const ticket=makeTicket({id:1n,number:ticketNumber(1n),businessDate:new Date('2026-11-04'),createdAt:new Date()},'Cliente',quote,input);
  assert.equal(ticket.discountAmount,'0.000000000001');assert.equal(ticket.lines[0].netAmount,'0.000000999999');
  assert.doesNotMatch(ticketEmailContent(ticket).html,/[0-9]e-[0-9]/);
});

function queueFixture() {
  const row:any={saleId:12n,status:'PENDING',recipient:'cliente@example.com',attempts:0,attemptToken:null,leaseUntil:null,nextAttemptAt:new Date(0),ticket:{payload:fixture(),sale:{cancelledAt:null}}};
  const db={ticketEmail:{
    findMany:async()=>row.status==='PENDING'&&row.nextAttemptAt<=new Date()?[{...row}]:[],
    updateMany:async({where,data}:any)=>{
      if(where.status!==row.status||(where.saleId!==undefined&&where.saleId!==row.saleId)||(where.attemptToken!==undefined&&where.attemptToken!==row.attemptToken)||(where.leaseUntil&&!(row.leaseUntil<where.leaseUntil.lt)))return{count:0};
      for(const [key,value]of Object.entries(data))row[key]=key==='attempts'?row[key]+(value as any).increment:value;
      return{count:1};
    },
  }} as unknown as PrismaClient;
  return{db,row};
}
test('dos workers compiten por una única fila; un envío aceptado no se repite',async()=>{
  const {db,row}=queueFixture();let calls=0;
  const sender={send:async(ticket:Ticket,to:string,messageId:string)=>{calls++;assert.equal(to,'cliente@example.com');assert.equal(ticket.number,'0001-00000001');assert.match(messageId,/^<indecia-ticket-/);}};
  await Promise.all([ticketEmailWorker(db,sender).tick(),ticketEmailWorker(db,sender).tick()]);
  assert.equal(calls,1);assert.equal(row.status,'SENT');await ticketEmailWorker(db,sender).tick();assert.equal(calls,1);
});
test('timeout conserva la venta y marca resultado incierto; caída durante envío tampoco se reintenta sola',async()=>{
  const {db,row}=queueFixture();let calls=0;
  const worker=ticketEmailWorker(db,{send:async()=>{calls++;throw Object.assign(new Error('SMTP private response'),{code:'ETIMEDOUT'});}});
  await worker.tick();assert.equal(row.status,'UNKNOWN');assert.equal(row.errorCode,'DELIVERY_UNCERTAIN');await worker.tick();assert.equal(calls,1);
  row.status='SENDING';row.leaseUntil=new Date(0);await worker.tick();assert.equal(row.status,'UNKNOWN');assert.equal(calls,1);
});
test('anuladas no generan correo y configuración ausente conserva pendientes',async()=>{
  const {db,row}=queueFixture();await ticketEmailWorker(db,null).tick();assert.equal(row.status,'PENDING');
  row.ticket.sale.cancelledAt=new Date();let sent=false;await ticketEmailWorker(db,{send:async()=>{sent=true;}}).tick();assert.equal(sent,false);assert.equal(row.status,'CANCELLED');
});
