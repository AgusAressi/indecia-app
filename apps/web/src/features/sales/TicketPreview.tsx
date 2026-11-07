import { TicketPaper, type Ticket } from './SaleTicket';

// Solo se importa desde una ruta DEV. No consulta ni modifica ventas reales.
export const previewTicket: Ticket = {
  version:1,saleId:'0',number:'0002-00000001',businessDate:'2026-11-04',registeredAt:'2026-11-04T12:00:00Z',customerName:'Cliente de muestra',
  subtotal:'5625',discountAmount:'625',roundingAdjustment:'0',total:'5625.00',paid:'5625.00',pending:'0.00',
  lines:[{name:'Granola artesanal',unit:'UNIT',quantity:'2',unitPrice:'2500',discountPercent:'10',discountAmount:'500',netAmount:'4500'},{name:'Almendras naturales',unit:'KG',quantity:'0.125',unitPrice:'10000',discountPercent:'10',discountAmount:'125',netAmount:'1125'}],
  payments:[{method:'CASH',amount:'4000.00'},{method:'QR',amount:'1625.00'}],
};
export function TicketPreview(){return <main className="ui-main" style={{padding:24}}><div className="sale-ticket-screen"><p style={{fontSize:12,color:'#666'}}>Vista previa · Datos ficticios · No se registró una venta</p><TicketPaper ticket={previewTicket}/></div></main>;}
