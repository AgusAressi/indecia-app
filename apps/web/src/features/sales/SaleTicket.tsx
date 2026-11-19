import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Mail, Plus, RefreshCw, X } from 'lucide-react';
import { Brand } from '../../Brand';
import { errorMessage, request } from '../../api';
import { Button } from '../../ui';
import { salesDate, salesMoney, displayTotals, showRounding } from './salesPresentation';
import { ticketEmailBody, ticketEmailView } from './ticketEmail';
import './ticket.css';

export type Ticket = {
  version:1; saleId:string; number:string; businessDate:string; registeredAt:string; customerName:string;
  subtotal:string; discountAmount:string; roundingAdjustment:string; total:string; paid:string; pending:string;
  lines:{name:string;unit:'UNIT'|'KG';quantity:string;unitPrice:string;discountPercent:string;discountAmount:string;netAmount:string}[];
  payments: { method: string; amount: string; installments?: number; tendered?: string; change?: string }[];
};
type EmailState = {recipient:string|null;status:string;sentAt:string|null;configured:boolean};
type TicketResult = {ticket:Ticket;cancelledAt:string|null;email:EmailState};
const methods:Record<string,string>={CASH:'Efectivo',TRANSFER:'Transferencia',DEBIT:'Débito',CREDIT:'Crédito',QR:'QR'};

/** Papel compartido entre confirmación, consulta y vista de prueba; sin datos internos de caja. */
export function TicketPaper({ticket,cancelled=false}:{ticket:Ticket;cancelled?:boolean}) {
  // F1.1: importes a 2 decimales que cierran (sin descuentos − descuentos = subtotal; subtotal + redondeo = total).
  const shown=displayTotals(ticket.lines,ticket.total);
  return <article className="sale-ticket-paper" aria-label={`Ticket ${ticket.number}`}>
    <div className="sale-ticket-head"><header className="sale-ticket-brand"><Brand /></header>
    <div className="sale-ticket-greeting"><span className="sale-ticket-check" data-cancelled={cancelled} aria-hidden="true">{cancelled?<X size={22}/>:<Check size={22}/>}</span><h1>{cancelled?'Compra anulada':'¡Gracias por tu compra!'}</h1><p>{cancelled?'Conservamos el detalle del comprobante original.':'Pequeñas elecciones, buenos hábitos.'}</p></div></div>
    <dl className="sale-ticket-meta"><div><dt>Ticket de compra</dt><dd>{ticket.number}</dd></div><div><dt>Fecha</dt><dd>{salesDate(ticket.businessDate)}</dd></div><div><dt>Cliente</dt><dd>{ticket.customerName}</dd></div></dl>
    <div className="sale-ticket-table-scroll"><table className="sale-ticket-table"><caption className="sr-only">Detalle de tu compra</caption><thead><tr><th>Producto</th><th>Cantidad</th><th>Precio unitario</th><th>Importe</th></tr></thead><tbody>{ticket.lines.map((line,index)=><tr key={index}><td><strong>{line.name}</strong>{line.discountPercent!=='0'&&<span className="sale-ticket-line-discount">{line.discountPercent}% de descuento</span>}</td><td>{line.quantity.replace('.',',')} {line.unit==='KG'?'kg':'un.'}</td><td>{salesMoney(line.unitPrice)}</td><td>{salesMoney(shown?.lines[index]??line.netAmount)}</td></tr>)}</tbody></table></div>
    <dl className="sale-ticket-totals">{shown&&shown.discounts!=='0.00'&&<div><dt>Total sin descuentos</dt><dd>{salesMoney(shown.gross)}</dd></div>}<div><dt>Descuentos aplicados</dt><dd>{salesMoney(shown?.discounts??ticket.discountAmount)}</dd></div><div><dt>Subtotal con descuentos</dt><dd>{salesMoney(shown?.subtotal??ticket.subtotal)}</dd></div>{(shown?showRounding(shown.rounding):!/^0(?:\.0+)?$/.test(ticket.roundingAdjustment))&&<div><dt>Redondeo</dt><dd>{salesMoney(shown?.rounding??ticket.roundingAdjustment)}</dd></div>}<div className="sale-ticket-grand-total"><dt>Total</dt><dd>{salesMoney(ticket.total)}</dd></div></dl>
    <section className="sale-ticket-payments" aria-label="Pago de la compra"><h2>Forma de pago</h2>{ticket.payments.length?<ul>{ticket.payments.map((payment,index)=><li key={index}><span>{methods[payment.method]??payment.method}{payment.installments?` · ${payment.installments} cuotas`:''}</span><strong>{salesMoney(payment.amount)}</strong>{payment.tendered&&payment.change?<small>Entregó {salesMoney(payment.tendered)} · vuelto {salesMoney(payment.change)}</small>:null}</li>)}</ul>:<p>Sin cobro en esta venta.</p>}{!/^0(?:\.0+)?$/.test(ticket.pending)&&<p className="sale-ticket-pending">A cuenta corriente <strong>{salesMoney(ticket.pending)}</strong></p>}</section>
    <footer className="sale-ticket-footer"><p>Gracias por elegir Indecia.</p><span>Resumen de compra · No válido como factura</span></footer>
  </article>;
}

export function SaleTicketScreen({saleId,initialTicket,csrfToken,onExpired,onNewSale,onBack}:{saleId:string;initialTicket?:Ticket;csrfToken:string;onExpired:(error:unknown)=>void;onNewSale:()=>void;onBack?:()=>void}) {
  const [result,setResult]=useState<TicketResult|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[recipient,setRecipient]=useState(''),[refresh,setRefresh]=useState(0);
  const expired=useRef(onExpired);expired.current=onExpired;
  useEffect(()=>{
    const controller=new AbortController();let timer:ReturnType<typeof setTimeout>;
    async function load(){try{const data=await request<TicketResult>(`/sales/${encodeURIComponent(saleId)}/ticket`,{signal:controller.signal});if(controller.signal.aborted)return;setResult(data);setError('');if(data.email.configured&&['PENDING','SENDING'].includes(data.email.status))timer=setTimeout(()=>{void load();},5000);}catch(failure){if(!controller.signal.aborted){expired.current(failure);setError(errorMessage(failure));}}}
    void load();return()=>{controller.abort();clearTimeout(timer);};
  },[saleId,refresh]);
  // F1.6: sin `recipient` (useRecipient=false) el servidor usa el correo del cliente.
  async function queue(event?:FormEvent,useRecipient=true){event?.preventDefault();if(busy||!result)return;setBusy(true);setError('');try{await request(`/sales/${encodeURIComponent(saleId)}/ticket/email`,{method:'POST',csrfToken,body:ticketEmailBody(result.email.status,useRecipient?recipient:'')});setRecipient('');setRefresh(value=>value+1);}catch(failure){onExpired(failure);setError(errorMessage(failure));}finally{setBusy(false);}}
  const ticket=initialTicket??result?.ticket,email=result?.email;
  return <div className="sale-ticket-screen"><div className="sale-ticket-toolbar">{/* P3: el estado del comprobante como etiqueta, con ícono y texto. */}<span className="sale-ticket-status" data-cancelled={!!result?.cancelledAt}>{result?.cancelledAt?<X size={14} aria-hidden="true"/>:<Check size={14} aria-hidden="true"/>}{result?.cancelledAt?'Comprobante anulado':'Compra registrada'}</span><div>{onBack&&<Button onClick={onBack}>Volver a ventas</Button>}<Button variant="primary" onClick={onNewSale}><Plus size={16} aria-hidden="true"/>Nueva venta</Button></div></div>
    {ticket?<TicketPaper ticket={ticket} cancelled={!!result?.cancelledAt}/>:<p role="status">Cargando el ticket…</p>}
    {error&&<p className="error-message" role="alert">{error}</p>}
    {!result?.cancelledAt&&<section className="sale-ticket-email" aria-label="Resumen por correo"><Mail size={20} aria-hidden="true"/><div><h2>Tu resumen por correo</h2>{!email?<p>Consultando el envío…</p>:<>
      {(()=>{const view=ticketEmailView(email);switch(view.kind){
        case 'sent':return <p role="status">Resumen enviado a <strong>{email.recipient}</strong>.</p>;
        case 'disabled':return <p className="sale-ticket-email-note" role="status">{view.text}</p>;
        case 'notRequested':return <><p role="status">{view.text}</p>{email.recipient&&<p>Correo del cliente: <strong>{email.recipient}</strong>. Confirmá con el cliente que es el suyo.</p>}<Button variant="primary" disabled={busy} onClick={()=>void queue(undefined,false)}><Mail size={16} aria-hidden="true"/>{busy?'Pidiendo el envío…':'Enviar el ticket por email'}</Button><p>¿Prefiere otro correo? Se usa solo para este ticket y sale sin los datos del cliente (nombre ni saldo); no cambia su ficha.</p><form onSubmit={event=>void queue(event)}><label className="sr-only" htmlFor="ticket-recipient">Otro correo para este ticket</label><input id="ticket-recipient" type="email" value={recipient} onChange={event=>setRecipient(event.target.value)} maxLength={254} required placeholder="nombre@correo.com" disabled={busy}/><Button type="submit" disabled={busy}>{busy?'Guardando…':'Enviar a este correo'}</Button></form></>;
        case 'noRecipient':return <><p>{view.text}</p><form onSubmit={event=>void queue(event)}><label className="sr-only" htmlFor="ticket-recipient">Correo para este ticket</label><input id="ticket-recipient" type="email" value={recipient} onChange={event=>setRecipient(event.target.value)} maxLength={254} required placeholder="nombre@correo.com" disabled={busy}/><Button type="submit" disabled={busy}>{busy?'Guardando…':'Enviar resumen'}</Button></form></>;
        case 'unknown':return <><p>La venta está confirmada. No pudimos verificar si el correo llegó a <strong>{email.recipient}</strong>. Revisá antes de reintentar; podría llegar duplicado.</p><Button disabled={busy} onClick={()=>void queue()}>Reintentar envío</Button></>;
        case 'failed':return <><p>La venta está confirmada. No se pudo enviar el resumen a <strong>{email.recipient}</strong>.</p><Button disabled={busy} onClick={()=>void queue()}>Reintentar envío</Button></>;
        default:return <p role="status">Preparando el envío a <strong>{email.recipient}</strong>.</p>;
      }})()}
    </>}</div>{error&&<Button size="sm" aria-label="Actualizar estado del correo" onClick={()=>setRefresh(value=>value+1)}><RefreshCw size={16}/></Button>}</section>}
  </div>;
}
