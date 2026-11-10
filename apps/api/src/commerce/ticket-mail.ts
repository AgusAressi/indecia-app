import { createHash, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import nodemailer from 'nodemailer';
import { ticketEmailContent, validTicketEmail, type Ticket } from './ticket.js';

export interface TicketMailer { send(ticket: Ticket, recipient: string, messageId: string, options?: { redacted?: boolean }): Promise<void> }
export function createTicketMailer(env: NodeJS.ProcessEnv = process.env): TicketMailer | null {
  if (env.TICKET_EMAIL_ENABLED !== 'true' || !validTicketEmail(env.TICKET_FROM_EMAIL) || !env.TICKET_SMTP_USER || !env.TICKET_SMTP_PASSWORD) return null;
  const port = Number(env.TICKET_SMTP_PORT ?? '465');
  if (port !== 465 && port !== 587) throw new Error('TICKET_SMTP_PORT debe ser 465 o 587');
  const transport = nodemailer.createTransport({ host:env.TICKET_SMTP_HOST??'smtp.gmail.com', port, secure:port===465, requireTLS:true, auth:{user:env.TICKET_SMTP_USER,pass:env.TICKET_SMTP_PASSWORD}, connectionTimeout:10000, greetingTimeout:10000, socketTimeout:20000, logger:false, debug:false, disableFileAccess:true, disableUrlAccess:true });
  return { async send(ticket,recipient,messageId,options={}) {
    const content = ticketEmailContent(ticket,options);
    const result = await transport.sendMail({from:{name:'Indecia · Tienda de Hábitos',address:env.TICKET_FROM_EMAIL!},to:recipient,messageId,...content});
    if (!result.accepted.length) throw Object.assign(new Error('Recipient rejected'),{responseCode:550});
  } };
}

/** Un rechazo explícito se puede reintentar. Un resultado incierto exige revisión humana. */
export function mailFailure(error: unknown, attempts: number) {
  const failure = error as { responseCode?:number; code?:string };
  if (failure?.responseCode && failure.responseCode >= 400 && failure.responseCode < 500 && attempts < 5) return {status:'PENDING',errorCode:'SMTP_TEMPORARY'};
  if (failure?.code === 'EAUTH' || (failure?.responseCode && failure.responseCode >= 400)) return {status:'FAILED',errorCode:'SMTP_REJECTED'};
  return {status:'UNKNOWN',errorCode:'DELIVERY_UNCERTAIN'};
}

export function ticketEmailWorker(db: PrismaClient, mailer: TicketMailer | null, onFailure: () => void = () => {}) {
  let running: Promise<void> | null = null;
  async function processQueue() {
    if (!mailer) return;
    const now = new Date();
    // Tras una caída no se supone que SMTP haya rechazado el mensaje.
    await db.ticketEmail.updateMany({where:{status:'SENDING',leaseUntil:{lt:now}},data:{status:'UNKNOWN',errorCode:'DELIVERY_UNCERTAIN',attemptToken:null,leaseUntil:null}});
    const rows = await db.ticketEmail.findMany({where:{status:'PENDING',nextAttemptAt:{lte:now}},orderBy:{nextAttemptAt:'asc'},take:10,include:{ticket:{include:{sale:{select:{cancelledAt:true}}}}}});
    for (const row of rows) {
      if (row.ticket.sale.cancelledAt) { await db.ticketEmail.updateMany({where:{saleId:row.saleId,status:'PENDING'},data:{status:'CANCELLED'}}); continue; }
      if (!validTicketEmail(row.recipient)) { await db.ticketEmail.updateMany({where:{saleId:row.saleId,status:'PENDING'},data:{status:'NO_RECIPIENT'}}); continue; }
      const token = randomUUID();
      const claimed = await db.ticketEmail.updateMany({where:{saleId:row.saleId,status:'PENDING',recipient:row.recipient,attempts:row.attempts,nextAttemptAt:{lte:now}},data:{status:'SENDING',attempts:{increment:1},attemptToken:token,leaseUntil:new Date(Date.now()+120000)}});
      if (!claimed.count) continue;
      const ticket = row.ticket.payload as unknown as Ticket;
      const fingerprint = createHash('sha256').update(`${ticket.saleId}:${ticket.registeredAt}`).digest('hex').slice(0,32);
      try {
        await mailer.send(ticket,row.recipient,`<indecia-ticket-${fingerprint}@indecia.local>`,{redacted:row.redacted});
      } catch (error) {
        const result = mailFailure(error,row.attempts+1);
        await db.ticketEmail.updateMany({where:{saleId:row.saleId,status:'SENDING',attemptToken:token},data:{...result,attemptToken:null,leaseUntil:null,nextAttemptAt:new Date(Date.now()+Math.min(3600000,60000*2**row.attempts))}});
        continue;
      }
      // Si falla este guardado, queda SENDING y luego UNKNOWN; no se vuelve a enviar automáticamente.
      await db.ticketEmail.updateMany({where:{saleId:row.saleId,status:'SENDING',attemptToken:token},data:{status:'SENT',sentAt:new Date(),errorCode:null,attemptToken:null,leaseUntil:null}});
    }
  }
  function tick() { if (!running) running=processQueue().finally(()=>{running=null;}); return running; }
  let timer: ReturnType<typeof setInterval> | null = null;
  return { tick, start() { if (!timer) { timer=setInterval(()=>{void tick().catch(onFailure);},15000); timer.unref(); void tick().catch(onFailure); } }, async stop() { if(timer)clearInterval(timer);timer=null;await running?.catch(onFailure); } };
}
