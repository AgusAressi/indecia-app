import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import type { ComponentInput, Quote, QuoteLine, SaleInput } from './types.js';
// Preserve intermediates beyond the database's fifteen fractional digits.
const Decimal = Prisma.Decimal.clone({ precision: 50, rounding: Prisma.Decimal.ROUND_HALF_UP });
export class CommerceError extends Error { constructor(public statusCode:number,public code:string,message:string){super(message);} }
export function bad(code:string,message:string):never {throw new CommerceError(400,code,message);}
export function id(value:string):bigint { if(!/^[1-9][0-9]{0,19}$/.test(value)||BigInt(value)>18446744073709551615n)bad('INVALID_ID','Identificador no válido.');return BigInt(value); }
export function amount(value:unknown,zero=false):Prisma.Decimal {if(typeof value!=='string'||!/^\d{1,12}(?:\.\d{1,2})?$/.test(value))bad('INVALID_AMOUNT','Ingresá un importe válido con hasta dos decimales.');const d=new Decimal(value as string);if(zero?d.lt(0):d.lte(0))bad('INVALID_AMOUNT','El importe debe ser positivo.');return d;}
export function percent(value:unknown):Prisma.Decimal {if(typeof value!=='string'||!/^\d{1,3}(?:\.\d{1,6})?$/.test(value))bad('INVALID_PERCENT','Porcentaje no válido.');const d=new Decimal(value as string);if(d.lt(0)||d.gt(100))bad('INVALID_PERCENT','El porcentaje debe estar entre 0 y 100.');return d;}
export const cents=(d:Prisma.Decimal)=>d.toFixed(2);
export const exactProduct=(a:string,b:string)=>new Decimal(a).mul(b);
export function businessDate(now=new Date()):string {return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Cordoba',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
/** Fecha del comprobante, independiente del instante de registro y del turno. */
export function saleBusinessDate(value: string | undefined, today = businessDate()): string {
 const date = value ?? today;
 const parsed = new Date(`${date}T00:00:00.000Z`);
 if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0,10) !== date || date < '1000-01-01' || date > today) bad('INVALID_SALE_DATE','Ingresá una fecha válida, igual o anterior a hoy.');
 return date;
}
export function registeredToday(createdAt: Date, today = businessDate()): boolean { return businessDate(createdAt) === today; }
export interface PricedSku {id:string;name:string;unit:'UNIT'|'KG'|'PENDING';price:string;stock:string;}
export function saleInputSnapshot(input: SaleInput) {
 return { customerId: input.customerId ?? null, businessDate: input.businessDate ?? null, saleDiscountPercent: input.saleDiscountPercent ?? '0', lines: input.lines.map(line => ({ skuId: line.skuId, quantity: line.quantity, manualDiscountPercent: line.manualDiscountPercent ?? '0' })), payments: input.payments.map(payment => ({ method: payment.method, accountId: payment.accountId, amount: payment.amount ?? null, tendered: payment.tendered ?? null, reference: payment.reference ?? null, installments: payment.installments ?? null })) };
}
const pesos = (value: Prisma.Decimal) => { const [whole, fraction] = value.toFixed(2).split('.'); return `$ ${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${fraction}`; };
export interface ResolvedPayment { input: ComponentInput & { amount: string }; applied: Prisma.Decimal; tendered: Prisma.Decimal|null; change: Prisma.Decimal|null }
/**
 * F1.3 · RF-COB-03 (D-7): resuelve lo aplicado de cada medio y el vuelto.
 * - `amount` es lo aplicado: a la caja entra solo eso. `tendered` (solo efectivo) es lo entregado; vacío = no se registró (NULL, D-39).
 * - Un único efectivo puede venir sin `amount`: aplica lo que falta para `due`, y lo entregado tiene que cubrirlo (D-37).
 *   Así la vendedora carga solo "Entregó" y el efectivo nunca aplica de más (no hay sobrepago por el vuelto).
 * `strict` en false sirve para evaluar escenarios (elegibilidad del descuento) sin rechazar un efectivo que no hace falta.
 */
export function resolvePayments(payments: ComponentInput[], due: Prisma.Decimal, strict = true): { resolved: ResolvedPayment[]; paid: Prisma.Decimal; change: Prisma.Decimal } {
 let fixed = new Decimal(0), auto = -1;
 payments.forEach((p, index) => {
  if (p.tendered !== undefined && p.method !== 'CASH') bad('TENDERED_NOT_CASH', 'El importe entregado solo se registra en efectivo.');
  const tendered = p.tendered === undefined ? null : amount(p.tendered);
  if (p.amount === undefined) {
   if (p.method !== 'CASH' || tendered === null) bad('INVALID_AMOUNT', 'Ingresá el importe de cada medio de pago.');
   if (auto >= 0) bad('MULTIPLE_AUTO_CASH', 'Solo un pago en efectivo puede completarse con lo que falta; ingresá el importe de los demás.');
   auto = index;
  } else {
   const applied = amount(p.amount);
   if (tendered && tendered.lt(applied)) bad('TENDERED_INSUFFICIENT', 'Lo entregado no alcanza para el importe en efectivo.');
   fixed = fixed.plus(applied);
  }
 });
 const missing = Decimal.max(due.minus(fixed), 0);
 const autoApplied = auto < 0 ? null : Decimal.min(new Decimal(payments[auto]!.tendered!), missing);
 if (strict && autoApplied && autoApplied.lte(0)) bad('PAYMENT_ALREADY_COVERED', 'Los otros medios ya cubren el total: quitá el pago en efectivo.');
 // Decisión de Agus: con solo "Entregó", lo entregado tiene que cubrir lo que falta. La deuda nunca sale de un efectivo corto.
 if (strict && autoApplied && autoApplied.lt(missing)) bad('TENDERED_INSUFFICIENT', `Lo entregado no alcanza: faltan ${pesos(missing.minus(autoApplied))}.`);
 const resolved = payments.map((p, index): ResolvedPayment => {
  const applied = index === auto ? autoApplied! : new Decimal(p.amount!);
  // Decisión de Agus: entregado vacío queda vacío (NULL), así se distingue de "pagó justo"; sin entregado no hay vuelto.
  const tendered = p.method === 'CASH' && p.tendered !== undefined ? new Decimal(p.tendered) : null;
  return { input: { ...p, amount: cents(applied) }, applied, tendered, change: tendered ? tendered.minus(applied) : null };
 });
 return { resolved, paid: resolved.reduce((sum, r) => sum.plus(r.applied), new Decimal(0)), change: resolved.reduce((sum, r) => sum.plus(r.change ?? 0), new Decimal(0)) };
}
export function calculateQuote(input:SaleInput,skus:PricedSku[],listPercent:string,cashPercent:string,changeWarningMultiple='5'):Quote {
 saleBusinessDate(input.businessDate);
 if(!input.lines.length||input.lines.length>100)bad('INVALID_LINES','La venta debe tener entre uno y cien renglones.');
 if(new Set(input.lines.map(l=>l.skuId)).size!==input.lines.length)bad('DUPLICATE_SKU','Agrupá las cantidades del mismo producto en un renglón.');
 const lookup=new Map(skus.map(s=>[s.id,s]));const list=percent(listPercent),cash=percent(cashPercent),saleDiscount=percent(input.saleDiscountPercent??'0');
 const allCash=input.payments.length>0&&input.payments.every(p=>p.method==='CASH'||p.method==='TRANSFER');
 function lines(useCash:boolean):QuoteLine[]{return input.lines.map(line=>{
  const sku=lookup.get(line.skuId);if(!sku)bad('PRODUCT_UNAVAILABLE','Uno de los productos no está disponible.');
  if(sku!.unit==='PENDING')bad('PRODUCT_UNIT_PENDING','Clasificá el producto antes de venderlo.');
  if(!/^\d{1,12}(?:\.\d{1,3})?$/.test(line.quantity))bad('INVALID_QUANTITY','Ingresá cantidad positiva con hasta tres decimales.');
  const quantity=new Decimal(line.quantity);if(quantity.lte(0)||(sku!.unit==='UNIT'&&!quantity.isInteger()))bad('INVALID_QUANTITY','La cantidad por unidad debe ser entera; el peso admite tres decimales.');
  const price=new Decimal(sku!.price);if(price.lte(0))bad('ZERO_PRICE','Revisá el precio del producto antes de venderlo.');
  const manual=percent(line.manualDiscountPercent??'0');let discount=list;let source:QuoteLine['discountSource']=list.gt(0)?'CUSTOMER_LIST':'NONE';
  if(manual.gt(discount)){discount=manual;source='MANUAL';}if(saleDiscount.gt(discount)){discount=saleDiscount;source='SALE_MANUAL';}if(useCash&&cash.gt(discount)){discount=cash;source='CASH_POLICY';}
  const gross=quantity.mul(price),discountAmount=gross.mul(discount).div(100),net=gross.minus(discountAmount),stock=new Decimal(sku!.stock),after=stock.minus(quantity);
  // Reject unrepresentable intermediates even if a 100% discount hides their size.
  if (gross.abs().gte('1000000000000000') || discountAmount.abs().gte('1000000000000000') || net.abs().gte('1000000000000000')) bad('SALE_LINE_TOO_LARGE','El importe del renglón supera el límite admitido.');
  if (discountAmount.decimalPlaces()>15 || net.decimalPlaces()>15) bad('CALCULATION_PRECISION_UNSUPPORTED','La combinación de precio y descuento supera la precisión admitida.');
  return {skuId:sku!.id,name:sku!.name,unit:sku!.unit as 'UNIT'|'KG',quantity:quantity.toString(),unitPrice:price.toString(),discountPercent:discount.toString(),discountAmount:discountAmount.toString(),netAmount:net.toString(),stockAvailable:stock.toString(),stockAfter:after.toString(),negativeStock:after.lt(0),discountSource:source};
 });}
 const candidate=lines(true),candidateNet=candidate.reduce((s,l)=>s.plus(l.netAmount),new Decimal(0)),candidateTotal=candidateNet.toDecimalPlaces(0,Prisma.Decimal.ROUND_DOWN);
 // D-5/F1.3: la elegibilidad del descuento por medio se mide con lo APLICADO, nunca con lo entregado.
 const candidatePaid=allCash?resolvePayments(input.payments,candidateTotal,false).paid:new Decimal(0);
 const eligible=allCash&&candidatePaid.gte(candidateTotal);const calculated=eligible?candidate:lines(false);
 // RN-VEN-01: el total se redondea una sola vez, siempre hacia abajo (a favor del cliente). Elegibilidad y total usan el mismo criterio.
 const subtotal=calculated.reduce((s,l)=>s.plus(l.netAmount),new Decimal(0)),total=subtotal.toDecimalPlaces(0,Prisma.Decimal.ROUND_DOWN);
 if(total.gt('999999999999.99'))bad('SALE_TOO_LARGE','El total supera el límite admitido.');
 const payment=resolvePayments(input.payments,total),paid=payment.paid;
 // D-38: advertir (sin bloquear) en cada efectivo cuyo vuelto supera N veces lo aplicado.
 const warned=payment.resolved.map(r=>r.change!==null&&r.change.gt(r.applied.mul(changeWarningMultiple)));
 const pending=Decimal.max(total.minus(paid),0),overpaid=Decimal.max(paid.minus(total),0);
 const quote={subtotal:subtotal.toString(),roundingAdjustment:total.minus(subtotal).toString(),total:cents(total),paid:cents(paid),pending:cents(pending),overpaid:cents(overpaid),lines:calculated,cashDiscountEligible:eligible,payments:payment.resolved.map((r,index)=>({method:r.input.method,amount:cents(r.applied),tendered:r.tendered?cents(r.tendered):null,change:r.change?cents(r.change):null,warning:warned[index]!})),change:cents(payment.change),
  // Decisión de Agus: advertir (sin bloquear) si en algún efectivo el vuelto supera N veces lo aplicado.
  changeWarning:warned.some(Boolean)};
 const quoteHash=createHash('sha256').update(JSON.stringify({input:saleInputSnapshot(input),list:list.toString(),cash:cash.toString(),subtotal:quote.subtotal,total:quote.total,roundingAdjustment:quote.roundingAdjustment,lines:calculated.map(({stockAvailable:_a,stockAfter:_b,negativeStock:_c,...line})=>line)})).digest('hex');
 return {quoteHash,...quote};
}
