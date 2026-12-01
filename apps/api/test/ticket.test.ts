import test from 'node:test';
import assert from 'node:assert/strict';
import type { PrismaClient } from '@prisma/client';
import { calculateQuote } from '../src/commerce/calculation.js';
import { ticketNumber, validTicketEmail, makeTicket, ticketEmailContent, ticketDisplayTotals, ticketEmailStatus, maskEmail, type Ticket } from '../src/commerce/ticket.js';
import { createTicketMailer, mailFailure, ticketEmailWorker } from '../src/commerce/ticket-mail.js';

function fixture(): Ticket {
  const input={lines:[{skuId:'1',quantity:'0.125',manualDiscountPercent:'10'}],payments:[{method:'CASH' as const,accountId:'9',amount:'1125.00'}],discountReason:'Motivo ficticio'};
  const quote=calculateQuote(input,[{id:'1',name:'Almendras <script>alert(1)</script>',unit:'KG',price:'10000',stock:'5'}],'0','0');
  return makeTicket({id:12n,number:ticketNumber(1n),businessDate:new Date('2020-01-01'),createdAt:new Date('2026-11-04T12:00:00Z')},'Cliente <img src=x>',quote,input);
}
test('numeración independiente de IDs: correlativos con ancho fijo y sin wrap al agotar la serie',()=>{
  assert.equal(ticketNumber(1n),'0002-00000001');assert.equal(ticketNumber(42n),'0002-00000042');assert.equal(ticketNumber(99999999n),'0002-99999999');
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
  const input={lines:[{skuId:'1',quantity:'0.001',manualDiscountPercent:'0.0001'}],payments:[],discountReason:'Motivo ficticio'};
  const quote=calculateQuote(input,[{id:'1',name:'Granel',unit:'KG',price:'0.001',stock:'1'}],'0','0');
  const ticket=makeTicket({id:1n,number:ticketNumber(1n),businessDate:new Date('2026-11-04'),createdAt:new Date()},'Cliente',quote,input);
  assert.equal(ticket.discountAmount,'0.000000000001');assert.equal(ticket.lines[0].netAmount,'0.000000999999');
  assert.doesNotMatch(ticketEmailContent(ticket).html,/[0-9]e-[0-9]/);
});

// F1.1: caso ficticio pedido por Agus (budín $4.200 con 15 %, granola 0,125 kg y almendras 0,333 kg con 15 %).
test('correo del ticket: 2 decimales y sin descuentos − descuentos = subtotal; subtotal + redondeo = total',()=>{
  const input={lines:[{skuId:'1',quantity:'1',manualDiscountPercent:'15'},{skuId:'2',quantity:'0.125',manualDiscountPercent:'15'},{skuId:'3',quantity:'0.333',manualDiscountPercent:'15'}],payments:[],discountReason:'Motivo ficticio'};
  const quote=calculateQuote(input,[{id:'1',name:'Budín',unit:'UNIT',price:'4200',stock:'5'},{id:'2',name:'Granola',unit:'KG',price:'12345',stock:'5'},{id:'3',name:'Almendras',unit:'KG',price:'9870',stock:'5'}],'0','0');
  const ticket=makeTicket({id:1n,number:ticketNumber(1n),businessDate:new Date('2026-11-07'),createdAt:new Date()},'Consumidor final',quote,input);
  assert.equal(ticket.roundingAdjustment,'-0.35975');assert.equal(ticket.lines[1]!.netAmount,'1311.65625'); // el payload guardado no cambia
  const shown=ticketDisplayTotals(ticket);
  assert.deepEqual(shown,{lines:['3570.00','1311.65','2793.70'],gross:'9029.83',discounts:'1354.48',subtotal:'7675.35',rounding:'-0.35',total:'7675.00'});
  const {text,html}=ticketEmailContent(ticket);
  for(const expected of ['$ 1.311,65','Total sin descuentos: $ 9.029,83','Descuentos: $ 1.354,48','Subtotal: $ 7.675,35','Redondeo: $ -0,35','TOTAL: $ 7.675,00'])assert.ok(text.includes(expected),expected);
  for(const expected of ['$ 2.793,70','Descuentos aplicados: $ 1.354,48','Ajuste de redondeo: $ -0,35'])assert.ok(html.includes(expected),expected);
  assert.doesNotMatch(text+html,/\d,\d{3,}/); // ningún importe con más de 2 decimales
});

test('caso límite F1.1: el correo muestra redondeo +0,01 con renglones chicos y la web da los mismos números',()=>{
  const shown=ticketDisplayTotals({lines:[0,1,2].map(()=>({name:'Granel',unit:'KG' as const,quantity:'0.001',unitPrice:'335',discountPercent:'0',discountAmount:'0',netAmount:'0.335'})),total:'1.00'});
  assert.deepEqual(shown,{lines:['0.33','0.33','0.33'],gross:'0.99',discounts:'0.00',subtotal:'0.99',rounding:'0.01',total:'1.00'});
  // Decisión de Agus: un redondeo mostrado positivo no se muestra en el correo.
  const ticket={...fixture(),lines:[0,1,2].map(()=>({name:'Granel',unit:'KG' as const,quantity:'0.001',unitPrice:'335',discountPercent:'0',discountAmount:'0',netAmount:'0.335'})),total:'1.00'};
  const {text,html}=ticketEmailContent(ticket);assert.doesNotMatch(text,/Redondeo/);assert.doesNotMatch(html,/Ajuste de redondeo/);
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
  const sender={send:async(ticket:Ticket,to:string,messageId:string)=>{calls++;assert.equal(to,'cliente@example.com');assert.equal(ticket.number,'0002-00000001');assert.match(messageId,/^<indecia-ticket-/);}};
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

// F1.3 · RF-COB-03: ticket y correo muestran lo entregado y el vuelto; los tickets viejos se ven igual. Datos ficticios.
test('RF-COB-03: ticket y correo muestran entregó y vuelto en efectivo', () => {
  const skus = [{ id: '7', name: 'Producto ficticio', unit: 'UNIT' as const, price: '12345', stock: '10' }];
  const input = { lines: [{ skuId: '7', quantity: '1' }], payments: [{ method: 'CASH' as const, accountId: '1', tendered: '20000' }] };
  const quote = calculateQuote(input, skus, '0', '0');
  const ticket = makeTicket({ id: 1n, number: '0001-00000001', businessDate: new Date('2026-11-08T00:00:00Z'), createdAt: new Date('2026-11-08T12:00:00Z') }, 'Consumidor final', quote, input);
  assert.deepEqual(ticket.payments, [{ method: 'CASH', amount: '12345.00', tendered: '20000.00', change: '7655.00' }]);
  const mail = ticketEmailContent(ticket);
  assert.match(mail.text, /Efectivo: \$ 12\.345,00 · entregó \$ 20\.000,00 · vuelto \$ 7\.655,00/);
  assert.match(mail.html, /vuelto \$ 7\.655,00/);
  // Pagó justo: sin entregado ni vuelto en el ticket.
  const exactInput = { ...input, payments: [{ method: 'CASH' as const, accountId: '1', amount: '12345' }] };
  const exact = makeTicket({ id: 2n, number: '0001-00000002', businessDate: new Date('2026-11-08T00:00:00Z'), createdAt: new Date('2026-11-08T12:00:00Z') }, 'Consumidor final', calculateQuote(exactInput, skus, '0', '0'), exactInput);
  assert.deepEqual(exact.payments, [{ method: 'CASH', amount: '12345.00' }]);
  assert.doesNotMatch(ticketEmailContent(exact).text, /vuelto/);
});

// F1.6 (RF-CLI-10): el ticket se encola solo a pedido; el consentimiento llega en F3.1.
test('F1.6: el ticket por email se encola solo si se pidió y hay un correo válido', () => {
  assert.equal(ticketEmailStatus(true, true), 'PENDING');
  assert.equal(ticketEmailStatus(true, false), 'NOT_REQUESTED');
  assert.equal(ticketEmailStatus(false, true), 'NO_RECIPIENT');
  assert.equal(ticketEmailStatus(false, false), 'NO_RECIPIENT');
});
// F3.1 (RF-CLI-10, D-18, D-29, D-57): con el consentimiento, el ticket se encola sin la casilla solo con el envío activo.
test('F3.1: el consentimiento encola el ticket solo con el envío activo y un correo válido', () => {
  assert.equal(ticketEmailStatus(true, false, { consent: true, enabled: true }), 'PENDING', 'Encendido: sin la casilla');
  assert.equal(ticketEmailStatus(true, false, { consent: true, enabled: false }), 'NOT_REQUESTED', 'Apagado: no encola nada');
  assert.equal(ticketEmailStatus(true, false, { consent: false, enabled: true }), 'NOT_REQUESTED', 'Sin consentimiento');
  assert.equal(ticketEmailStatus(false, false, { consent: true, enabled: true }), 'NO_RECIPIENT', 'Sin correo válido');
  assert.equal(ticketEmailStatus(true, true, { consent: false, enabled: true }), 'PENDING', 'El pedido explícito sigue igual');
});
test('F1.6 (D-022): el correo se muestra enmascarado para confirmarlo sin revelarlo', () => {
  assert.equal(maskEmail('ana.perez@gmail.com'), 'a•••@gmail.com');
  assert.equal(maskEmail('Ana@Hotmail.com.ar'), 'A•••@hotmail.com.ar');
  // Un dominio propio o de trabajo identifica a la persona: se enmascara dejando su primera letra y el sufijo.
  assert.equal(maskEmail('ana@estudio-garcia.com.ar'), 'a•••@e•••.com.ar');
  assert.equal(maskEmail('juan@juanperez.com'), 'j•••@j•••.com');
  assert.equal(maskEmail('ana@mail.empresa.com'), 'a•••@m•••.com');
  assert.equal(maskEmail(' x@example.com '), '•••@e•••.com', 'Un usuario de una letra no se muestra');
  for (const value of [null, undefined, '', 'sin-arroba', 'a@b.com,c@d.com']) assert.equal(maskEmail(value), null);
});

// F1.6 (decisión de Agus): a otro correo, el ticket sale como el de un consumidor final; al del cliente, completo.
test('F1.6: a otro correo el ticket sale sin datos del cliente; al del cliente, completo', () => {
  const base = { version: 1, saleId: '9', number: '0002-00000009', businessDate: '2026-11-10', registeredAt: '2026-11-10T12:00:00.000Z', customerName: 'Cliente Ficticio Pérez', subtotal: '1000', discountAmount: '0', roundingAdjustment: '0', total: '1000.00', paid: '400.00', pending: '600.00', lines: [{ name: 'Budín', unit: 'UNIT', quantity: '1', unitPrice: '1000', discountPercent: '0', discountAmount: '0', netAmount: '1000' }], payments: [{ method: 'CASH', amount: '400.00' }] } as Ticket;
  const full = ticketEmailContent(base), redacted = ticketEmailContent(base, { redacted: true });
  for (const part of [full.text, full.html]) { assert.match(part, /Cliente Ficticio Pérez/); assert.match(part, /Saldo pendiente/); }
  for (const part of [redacted.text, redacted.html]) {
    assert.doesNotMatch(part, /Cliente Ficticio|Pérez/, 'Sin el nombre del cliente');
    assert.doesNotMatch(part, /Saldo pendiente|\$ 600/, 'Sin el saldo de cuenta corriente');
    assert.match(part, /Consumidor final/); assert.match(part, /Budín/); assert.match(part, /1\.000,00/);
  }
});
