import { Prisma } from '@prisma/client';
import { bad } from './calculation.js';
import type { Quote, SaleInput } from './types.js';

export type Ticket = {
  version: 1; saleId: string; number: string; businessDate: string; registeredAt: string;
  customerName: string; subtotal: string; discountAmount: string; roundingAdjustment: string;
  total: string; paid: string; pending: string;
  lines: { name: string; unit: 'UNIT'|'KG'; quantity: string; unitPrice: string; discountPercent: string; discountAmount: string; netAmount: string }[];
  payments: { method: string; amount: string; installments?: number; tendered?: string; change?: string }[];
};
export function ticketNumber(sequence: bigint): string {
  if (sequence < 1n || sequence > 99999999n) bad('TICKET_SEQUENCE_EXHAUSTED','No se pudo asignar un número de comprobante.');
  // D-34: punto de venta 0002, para no repetir los números del histórico de Loguisoft (0001).
  return `0002-${sequence.toString().padStart(8,'0')}`;
}
/**
 * F1.6 y F3.1 (RF-CLI-10): el ticket se encola si el cliente lo pide en el momento o, con el envío activo
 * (`TICKET_EMAIL_ENABLED`), si dio el consentimiento de mensajes (D-18). Con el envío apagado, el consentimiento no encola
 * nada (D-29, D-57): queda NOT_REQUESTED. El pedido explícito con el envío apagado se rechaza antes (409
 * TICKET_EMAIL_DISABLED). Sin un correo válido no hay a quién mandarlo.
 */
export function ticketEmailStatus(recipientValid: boolean, requested: boolean, consent: { consent?: boolean; enabled?: boolean } = {}): 'PENDING' | 'NOT_REQUESTED' | 'NO_RECIPIENT' {
  if (!recipientValid) return 'NO_RECIPIENT';
  return requested || (consent.consent === true && consent.enabled === true) ? 'PENDING' : 'NOT_REQUESTED';
}
/**
 * F1.6 (D-022): el correo enmascarado para que el cliente confirme que es el suyo, sin mostrarlo entero en el mostrador.
 * Primera letra del usuario + "•••". El dominio se muestra entero solo si es de un proveedor masivo (no identifica a
 * nadie); un dominio propio o de trabajo identifica a la persona, así que se enmascara dejando su primera letra y el
 * sufijo (`seguridad`, F1.6): "a•••@gmail.com", "a•••@e•••.com.ar". null si no hay un correo válido.
 */
const MASS_EMAIL_DOMAINS = new Set(['gmail.com', 'hotmail.com', 'hotmail.com.ar', 'outlook.com', 'outlook.com.ar', 'live.com', 'live.com.ar', 'yahoo.com', 'yahoo.com.ar', 'icloud.com']);
export function maskEmail(value: string | null | undefined): string | null {
  const email = value?.trim();
  if (!validTicketEmail(email)) return null;
  const at = email.lastIndexOf('@');
  const local = email.slice(0, at), domain = email.slice(at + 1).toLowerCase();
  const user = `${local.length > 1 ? local[0] : ''}•••`;
  if (MASS_EMAIL_DOMAINS.has(domain)) return `${user}@${domain}`;
  const labels = domain.split('.');
  const keep = labels.length >= 3 && /^(?:com|org|net|gob|gov|edu|int)$/.test(labels[labels.length - 2]!) ? 2 : 1;
  return `${user}@${domain[0]}•••.${labels.slice(-keep).join('.')}`;
}
export function validTicketEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@<>,;:"\\]+@[^\s@<>,;:"\\]+\.[^\s@<>,;:"\\]+$/.test(value);
}
export function makeTicket(sale: { id: bigint; number: string; businessDate: Date; createdAt: Date }, customerName: string, quote: Quote, input: SaleInput): Ticket {
  const Decimal = Prisma.Decimal.clone({ precision:50 });
  return { version:1, saleId:String(sale.id), number:sale.number, businessDate:sale.businessDate.toISOString().slice(0,10), registeredAt:sale.createdAt.toISOString(), customerName,
    subtotal:new Decimal(quote.subtotal).toFixed(), discountAmount:quote.lines.reduce((sum,line)=>sum.plus(line.discountAmount),new Decimal(0)).toFixed(), roundingAdjustment:new Decimal(quote.roundingAdjustment).toFixed(),
    total:quote.total, paid:quote.paid, pending:quote.pending,
    lines:quote.lines.map(({name,unit,quantity,unitPrice,discountPercent,discountAmount,netAmount})=>({name,unit,quantity:new Decimal(quantity).toFixed(),unitPrice:new Decimal(unitPrice).toFixed(),discountPercent:new Decimal(discountPercent).toFixed(),discountAmount:new Decimal(discountAmount).toFixed(),netAmount:new Decimal(netAmount).toFixed()})),
    // F1.3: en efectivo con vuelto se guarda lo entregado y el vuelto; los tickets viejos no los tienen y se ven igual.
    payments:input.payments.map(({method,installments},index)=>{const p=quote.payments[index]!;return {method,amount:p.amount,...(installments ? {installments} : {}),...(p.tendered&&p.change&&p.change!=='0.00'?{tendered:p.tendered,change:p.change}:{})};}),
  };
}

const escape = (text: string) => text.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const money = (value: string) => {const [whole,fraction='00']=value.split('.');return `$ ${whole!.replace(/\B(?=(\d{3})+(?!\d))/g,'.')},${fraction.padEnd(2,'0')}`;};
/**
 * Presentación a 2 decimales que siempre cierra (F1.1), igual que la web: renglones truncados a centavos; subtotal = suma
 * de renglones mostrados; descuentos y redondeo se derivan. El payload guardado del ticket no cambia.
 */
export function ticketDisplayTotals(ticket: Pick<Ticket,'lines'|'total'>) {
  const Decimal = Prisma.Decimal.clone({ precision:50 });
  const cents = (value: Prisma.Decimal.Value) => new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_DOWN);
  const lines = ticket.lines.map(line=>cents(line.netAmount));
  const subtotal = lines.reduce((sum,value)=>sum.plus(value),new Decimal(0));
  const gross = ticket.lines.reduce((sum,line)=>sum.plus(cents(new Decimal(line.netAmount).plus(line.discountAmount))),new Decimal(0));
  const total = cents(ticket.total);
  return { lines:lines.map(value=>value.toFixed(2)), gross:gross.toFixed(2), discounts:gross.minus(subtotal).toFixed(2), subtotal:subtotal.toFixed(2), rounding:total.minus(subtotal).toFixed(2), total:total.toFixed(2) };
}
const methods: Record<string,string> = {CASH:'Efectivo',TRANSFER:'Transferencia',DEBIT:'Débito',CREDIT:'Crédito',QR:'QR'};
/** HTML autocontenido, sin imágenes remotas ni recursos privados. */
/**
 * F1.6 (decisión de Agus): a un correo que no es el del cliente, el ticket sale como el de un consumidor final, sin
 * datos del cliente: ni el nombre ni el saldo pendiente (cuenta corriente). Al correo del cliente sale completo.
 */
export function ticketEmailContent(ticket: Ticket, options: { redacted?: boolean } = {}): { subject:string; text:string; html:string } {
  const redacted = options.redacted === true;
  const customerName = redacted ? 'Consumidor final' : ticket.customerName;
  const subject = `Tu compra en Indecia · ${ticket.number}`;
  const shown = ticketDisplayTotals(ticket), discounted = shown.discounts!=='0.00', rounded = shown.rounding.startsWith('-') && shown.rounding!=='-0.00'; // un redondeo positivo no se muestra (decisión de Agus)
  const rows = ticket.lines.map((line,index)=>`<tr><td style="padding:12px 0;border-bottom:1px solid #eee">${escape(line.name)}<br><small>${escape(line.quantity)} ${line.unit==='KG'?'kg':'un.'} × ${money(line.unitPrice)}${line.discountPercent!=='0'?` · ${escape(line.discountPercent)}% de descuento`:''}</small></td><td style="text-align:right;white-space:nowrap">${money(shown.lines[index]!)}</td></tr>`).join('');
  const paymentText = ticket.payments.map(payment=>`${methods[payment.method]??payment.method}: ${money(payment.amount)}${payment.installments?` (${payment.installments} cuotas)`:''}${payment.tendered&&payment.change?` · entregó ${money(payment.tendered)} · vuelto ${money(payment.change)}`:''}`).join(' · ') || 'Sin cobro en esta venta';
  const text = ['INDECIA · Tienda de Hábitos',`Compra ${ticket.number}`,`Fecha: ${ticket.businessDate}`,customerName,...ticket.lines.map((line,index)=>`${line.name} · ${line.quantity} ${line.unit==='KG'?'kg':'un.'} × ${money(line.unitPrice)} · ${line.discountPercent}% desc. · ${money(shown.lines[index]!)}`),...(discounted?[`Total sin descuentos: ${money(shown.gross)}`]:[]),`Descuentos: ${money(shown.discounts)}`,`Subtotal: ${money(shown.subtotal)}`,...(rounded?[`Redondeo: ${money(shown.rounding)}`]:[]),`TOTAL: ${money(ticket.total)}`,paymentText,...(redacted?[]:[`Saldo pendiente: ${money(ticket.pending)}`]),'Gracias por elegir Indecia.','Resumen de compra · No válido como factura.'].join('\n');
  const html = `<div style="background:#f5f5f5;padding:28px 12px;font-family:Arial,sans-serif;color:#263a2e"><div style="max-width:600px;margin:auto;background:white;padding:32px;border-top:5px solid #31533b"><h1 style="margin:0;color:#31533b">Indecia</h1><p>Tienda de Hábitos</p><h2>¡Gracias por tu compra!</h2><p>Ticket ${escape(ticket.number)} · ${escape(ticket.businessDate)}</p><p>${escape(customerName)}</p><table style="width:100%;border-collapse:collapse">${rows}</table><p>${discounted?`Total sin descuentos: ${money(shown.gross)}<br>`:''}Descuentos aplicados: ${money(shown.discounts)}<br>Subtotal: ${money(shown.subtotal)}${rounded?`<br>Ajuste de redondeo: ${money(shown.rounding)}`:''}</p><p style="font-size:28px;color:#31533b"><strong>Total ${money(ticket.total)}</strong></p><p>${escape(paymentText)}</p>${redacted?'':`<p>Saldo pendiente: ${money(ticket.pending)}</p>`}<p>Gracias por elegir hábitos que te hacen bien.</p><small>Resumen de compra · No válido como factura.</small></div></div>`;
  return { subject, text, html };
}
