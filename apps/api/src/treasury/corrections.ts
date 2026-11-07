import type { FastifyInstance, FastifyRequest } from 'fastify';
import { type PrismaClient } from '@prisma/client';
import { runOperation, lockAccounts, accountBalance, cashShiftOf, assertCashMovementAllowed } from './operation.js';
import { money, requireId, DomainError } from './money.js';
import { correctionReason } from '../commerce/corrections.js';
export interface ShiftCorrectionInput {shiftId?:string;amount:string;reason:string;idempotencyKey:string;}
export async function correctClosedShift(db:PrismaClient,value:string,input:ShiftCorrectionInput,actor:{id:bigint;role:{code:string}}){
 const targetId=requireId(value),requestedShiftId=input.shiftId===undefined?null:requireId(input.shiftId),amount=money(input.amount),reason=correctionReason(input.reason);
 if(amount.isZero())throw new DomainError(400,'ZERO_CORRECTION','La corrección debe ser distinta de cero.');
 return runOperation(db,actor,'shift.correct',input.idempotencyKey,{id:value,...input},async(tx,ctx)=>{
  const original=await tx.shift.findUnique({where:{id:targetId}});
  if(!original)throw new DomainError(404,'SHIFT_NOT_FOUND','Turno no encontrado.');
  await lockAccounts(tx,[original.accountId]);
  // F1.2 (D-3 y decisión de Agus): la administración corrige sin turno propio. La compensación va al turno abierto de la
  // caja, si hay uno; si no, queda en la caja sin turno y el turno siguiente la ve en el esperado. En cierre se rechaza.
  await tx.$queryRaw`SELECT id FROM Shift WHERE id=${targetId} FOR UPDATE`;
  const target=await tx.shift.findUniqueOrThrow({where:{id:targetId}});
  if(target.status!=='CONFIRMED')throw new DomainError(409,'CLOSED_SHIFT_REQUIRED','Esta corrección corresponde a un turno cerrado.');
  const current=await cashShiftOf(tx,target.accountId);assertCashMovementAllowed(current);
  if(requestedShiftId!==null&&current?.id!==requestedShiftId)throw new DomainError(409,'SHIFT_ACCOUNT_MISMATCH','El turno indicado no es el turno actual de la caja.');
  if((await accountBalance(tx,target.accountId)).plus(amount).lt(0))throw new DomainError(409,'INSUFFICIENT_FUNDS','La corrección dejaría la caja sin fondos.');
  const correction=await tx.cashAdjustment.create({data:{accountId:target.accountId,shiftId:current?.id??target.id,authorId:ctx.actor.id,amount,reason}});
  await tx.accountMovement.create({data:{accountId:target.accountId,shiftId:current?.id??null,adjustmentId:correction.id,authorId:ctx.actor.id,amount,postedAt:new Date(),originKey:ctx.operationKey+':closed-shift-correction'}});
  await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'cash.shift.corrected',entity:'Shift',entityId:value,reason,changes:{correctionId:String(correction.id),currentShiftId:current?String(current.id):null,amount:amount.toFixed(2),original:{countedCash:target.countedCash?.toFixed(2)??null,expectedCash:target.expectedCash?.toFixed(2)??null,retainedCash:target.retainedCash?.toFixed(2)??null}}}});
  return{correction:{id:String(correction.id),targetShiftId:value,currentShiftId:current?String(current.id):null,amount:amount.toFixed(2)}};
 },'sales.correct');
}
export function registerShiftCorrections(app:FastifyInstance,db:PrismaClient,currentUser:(request:FastifyRequest)=>{id:bigint;role:{code:string}}|undefined){
 const identifier={type:'string',pattern:'^[1-9][0-9]{0,19}$'};
 app.post<{Params:{id:string};Body:ShiftCorrectionInput}>('/cash/shifts/:id/corrections',{
  config:{permission:'sales.correct'},
  preValidation:async(req,reply)=>{const b=req.body as unknown;if(b&&typeof b==='object'&&Object.values(b).some(v=>typeof v!=='string'))return reply.code(400).send({message:'Los campos deben ser texto.'});},
  schema:{params:{type:'object',additionalProperties:false,required:['id'],properties:{id:identifier}},body:{type:'object',additionalProperties:false,required:['amount','reason','idempotencyKey'],properties:{shiftId:identifier,amount:{type:'string',pattern:'^-?\\d{1,12}(?:\\.\\d{1,2})?$'},reason:{type:'string',minLength:3,maxLength:255},idempotencyKey:{type:'string',pattern:'^[A-Za-z0-9._:-]{8,120}$'}}}}
 },async(req,reply)=>{const actor=currentUser(req);if(!actor)return reply.code(401).send({message:'Iniciá sesión para continuar.'});reply.header('Cache-Control','no-store');return correctClosedShift(db,req.params.id,req.body,actor);});
}
