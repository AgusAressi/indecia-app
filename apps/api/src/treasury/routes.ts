import type {FastifyInstance,FastifyReply,FastifyRequest} from 'fastify';
import {isRole} from '../auth/policy.js';
import {DomainError,requireId} from './money.js';
import {accountKinds,type TreasuryStore,type Actor,type AccountInput,type AccountUpdateInput,type AccountDeleteInput,type OpeningInput,type OpenShiftInput,type OpeningCountInput,type ClosingInput,type CloseShiftInput,type TransferInput,type AdjustmentInput} from './store.js';
export {prismaTreasuryStore} from './store.js';
export type {TreasuryStore} from './store.js';
/** `sessionClosed` (F3.8): lo da auth; dice si la sesión del pedido quedó revocada y, si es así, borra la cookie. */
interface Options{store:TreasuryStore;currentUser:(request:FastifyRequest)=>{id:bigint;role:{code:string}}|undefined;sessionClosed?:(request:FastifyRequest,reply:FastifyReply)=>Promise<boolean>;}
const text=(maxLength=191)=>({type:'string',minLength:1,maxLength});
const amount={type:'string',maxLength:30};
const key={type:'string',minLength:8,maxLength:120,pattern:'^[A-Za-z0-9._:-]+$'};
const id={type:'string',pattern:'^[1-9][0-9]{0,19}$'};
const idParams={type:'object',required:['id'],properties:{id}};
function body(properties:Record<string,unknown>,required:string[]){return{type:'object',additionalProperties:false,required,properties};}
function strict(keys:string[],strings:string[]=[]){return async(request:FastifyRequest,reply:FastifyReply)=>{
 const value=request.body;if(!value||typeof value!=='object'||Array.isArray(value))return;
 const data=value as Record<string,unknown>;
 if(Object.keys(data).some(k=>!keys.includes(k))||strings.some(k=>data[k]!==undefined&&typeof data[k]!=='string')||(data.active!==undefined&&typeof data.active!=='boolean'))return reply.code(400).send({code:'INVALID_FIELDS',message:'Revisá los campos de la operación; importes e identificadores deben ser texto.'});
};}
async function respond<T>(reply:FastifyReply,work:()=>Promise<T>){try{return await work();}catch(error){if(error instanceof DomainError)return reply.code(error.statusCode).send({code:error.code,message:error.message});throw error;}}
export function registerTreasury(app:FastifyInstance,{store,currentUser,sessionClosed}:Options){
 const actor=(request:FastifyRequest):Actor=>{const a=currentUser(request);if(!a||!isRole(a.role.code))throw new DomainError(401,'SESSION_REQUIRED','Iniciá sesión para continuar.');return{id:a.id,role:{code:a.role.code}};};
 app.get('/accounts',{config:{permission:'finance.read'}},async(request,reply)=>{reply.header('Cache-Control','no-store');return respond(reply,()=>store.accounts(actor(request)));});
 app.post<{Body:AccountInput}>('/accounts',{config:{permission:'config.manage'},preValidation:strict(['code','name','kind','openingBalance','cutoff','idempotencyKey'],['code','name','kind','openingBalance','cutoff','idempotencyKey']),schema:{body:body({code:text(40),name:text(),kind:{type:'string',enum:accountKinds},openingBalance:amount,cutoff:text(40),idempotencyKey:key},['code','name','kind','idempotencyKey'])}},async(request,reply)=>respond(reply,()=>store.createAccount(request.body,actor(request))));
 app.patch<{Params:{id:string};Body:AccountUpdateInput}>('/accounts/:id',{config:{permission:'config.manage'},preValidation:strict(['code','name','kind','active','reason','idempotencyKey'],['code','name','kind','reason','idempotencyKey']),schema:{params:idParams,body:body({code:text(40),name:text(),kind:{type:'string',enum:accountKinds},active:{type:'boolean'},reason:text(255),idempotencyKey:key},['reason','idempotencyKey'])}},async(request,reply)=>respond(reply,()=>store.updateAccount(requireId(request.params.id),request.body,actor(request))));
 app.delete<{Params:{id:string};Body:AccountDeleteInput}>('/accounts/:id',{config:{permission:'config.manage'},preValidation:strict(['reason','idempotencyKey'],['reason','idempotencyKey']),schema:{params:idParams,body:body({reason:text(255),idempotencyKey:key},['reason','idempotencyKey'])}},async(request,reply)=>respond(reply,()=>store.deleteAccount(requireId(request.params.id),request.body,actor(request))));
 app.post<{Params:{id:string};Body:OpeningInput}>('/accounts/:id/opening',{config:{permission:'config.manage'},preValidation:strict(['amount','cutoff','idempotencyKey'],['amount','cutoff','idempotencyKey']),schema:{params:idParams,body:body({amount,cutoff:text(40),idempotencyKey:key},['amount','cutoff','idempotencyKey'])}},async(request,reply)=>respond(reply,()=>store.initializeAccount(requireId(request.params.id),request.body,actor(request))));
 app.get('/cash/options',{config:{permission:'shifts.read.own'}},async(request,reply)=>{reply.header('Cache-Control','no-store');return respond(reply,()=>store.options(actor(request)));});
 app.get('/cash/shifts/current',{config:{permission:'shifts.read.own'}},async(request,reply)=>{reply.header('Cache-Control','no-store');return respond(reply,()=>store.currentShift(actor(request)));});
 app.get('/cash/shifts',{config:{permission:'shifts.read.own'}},async(request,reply)=>{reply.header('Cache-Control','no-store');return respond(reply,()=>store.shifts(actor(request)));});
 app.post<{Body:OpenShiftInput}>('/cash/shifts',{config:{permission:'shifts.open.own'},preValidation:strict(['accountId','openingCash','expectedOpeningCash','openingDifferenceReason','idempotencyKey'],['accountId','openingCash','expectedOpeningCash','openingDifferenceReason','idempotencyKey']),schema:{body:body({accountId:id,openingCash:amount,expectedOpeningCash:amount,openingDifferenceReason:text(255),idempotencyKey:key},['accountId','openingCash','expectedOpeningCash','idempotencyKey'])}},async(request,reply)=>respond(reply,()=>store.openShift(request.body,actor(request))));
 // D-27 (conteo a ciegas): declarar lo contado devuelve el esperado y la diferencia, y lo audita.
 app.post<{Body:OpeningCountInput}>('/cash/shifts/opening-count',{config:{permission:'shifts.open.own'},preValidation:strict(['accountId','openingCash','idempotencyKey'],['accountId','openingCash','idempotencyKey']),schema:{body:body({accountId:id,openingCash:amount,idempotencyKey:key},['accountId','openingCash','idempotencyKey'])}},async(request,reply)=>{reply.header('Cache-Control','no-store');return respond(reply,()=>store.declareOpeningCount(request.body,actor(request)));});
 // F1.2 (M-14): empezar y cancelar el cierre; confirmar sigue siendo /close.
 app.post<{Params:{id:string};Body:ClosingInput}>('/cash/shifts/:id/closing',{config:{permission:'shifts.close.own'},preValidation:strict(['idempotencyKey'],['idempotencyKey']),schema:{params:idParams,body:body({idempotencyKey:key},['idempotencyKey'])}},async(request,reply)=>respond(reply,()=>store.startClosing(requireId(request.params.id),request.body,actor(request))));
 app.post<{Params:{id:string};Body:ClosingInput}>('/cash/shifts/:id/closing/cancel',{config:{permission:'shifts.close.own'},preValidation:strict(['idempotencyKey'],['idempotencyKey']),schema:{params:idParams,body:body({idempotencyKey:key},['idempotencyKey'])}},async(request,reply)=>respond(reply,()=>store.cancelClosing(requireId(request.params.id),request.body,actor(request))));
 app.post<{Params:{id:string};Body:CloseShiftInput}>('/cash/shifts/:id/close',{config:{permission:'shifts.close.own'},preValidation:strict(['countedCash','retainedCash','transferToAccountId','reason','idempotencyKey'],['countedCash','retainedCash','transferToAccountId','reason','idempotencyKey']),schema:{params:idParams,body:body({countedCash:amount,retainedCash:amount,transferToAccountId:id,reason:text(255),idempotencyKey:key},['countedCash','retainedCash','idempotencyKey'])}},async(request,reply)=>respond(reply,async()=>{
  // F3.8 (decisión 1): si el cierre revocó la sesión de quien confirma, la respuesta borra la cookie y lo indica en el
  // cuerpo. No se guarda en el resultado idempotente: un reintento desde otra sesión (después de volver a ingresar) recibe
  // el turno guardado sin `sessionClosed`.
  const result=await store.closeShift(requireId(request.params.id),request.body,actor(request));
  return sessionClosed&&await sessionClosed(request,reply)?{...result,sessionClosed:true}:result;
 }));
 app.post<{Body:TransferInput}>('/cash/transfers',{config:{permission:'treasury.manage'},preValidation:strict(['fromAccountId','toAccountId','amount','shiftId','reason','idempotencyKey'],['fromAccountId','toAccountId','amount','shiftId','reason','idempotencyKey']),schema:{body:body({fromAccountId:id,toAccountId:id,amount,shiftId:id,reason:text(255),idempotencyKey:key},['fromAccountId','toAccountId','amount','reason','idempotencyKey'])}},async(request,reply)=>respond(reply,()=>store.transfer(request.body,actor(request))));
 app.post<{Params:{id:string};Body:AdjustmentInput}>('/cash/shifts/:id/adjustments',{config:{permission:'treasury.manage'},preValidation:strict(['amount','reason','idempotencyKey'],['amount','reason','idempotencyKey']),schema:{params:idParams,body:body({amount,reason:text(255),idempotencyKey:key},['amount','reason','idempotencyKey'])}},async(request,reply)=>respond(reply,()=>store.adjustment(requireId(request.params.id),request.body,actor(request))));
}
