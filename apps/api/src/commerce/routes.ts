import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isRole } from '../auth/policy.js';
import { CommerceError } from './calculation.js';
import type { Actor, CommerceOptions, ConfirmSaleInput, PaymentInput, SaleInput, CorrectionInput, SalesQuery } from './types.js';
const identifier={type:'string',pattern:'^[1-9][0-9]{0,19}$'};
const decimal={type:'string',pattern:'^\\d{1,12}(?:\\.\\d{1,2})?$'};
const component={type:'object',additionalProperties:false,required:['method','accountId'],properties:{method:{type:'string',enum:['CASH','TRANSFER','DEBIT','CREDIT','QR']},accountId:identifier,amount:decimal,tendered:decimal,reference:{type:'string',maxLength:191},installments:{type:'integer',minimum:1,maximum:36}}};
const line={type:'object',additionalProperties:false,required:['skuId','quantity'],properties:{skuId:identifier,quantity:{type:'string',pattern:'^\\d{1,12}(?:\\.\\d{1,3})?$'},manualDiscountPercent:{type:'string',pattern:'^\\d{1,3}(?:\\.\\d{1,6})?$'}}};
const saleProperties={customerId:identifier,businessDate:{type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},saleDiscountPercent:{type:'string',pattern:'^\\d{1,3}(?:\\.\\d{1,6})?$'},lines:{type:'array',minItems:1,maxItems:100,items:line},payments:{type:'array',maxItems:10,items:component}};
const pages={type:'object',additionalProperties:false,properties:{page:{type:'integer',minimum:1,maximum:1000000},pageSize:{type:'integer',minimum:1,maximum:100}}};
const key={type:'string',minLength:8,maxLength:120,pattern:'^[A-Za-z0-9._:-]+$'};
function actor(request:FastifyRequest,reply:FastifyReply,currentUser:CommerceOptions['currentUser']):Actor|undefined{const u=currentUser(request);if(!u||!isRole(u.role.code)){reply.code(401).send({message:'Iniciá sesión para continuar.'});return;}return{id:u.id,role:{code:u.role.code}};}

function strictBody(kind:'quote'|'sale'|'payment'|'policy'|'correction') {
 return async (request:FastifyRequest,reply:FastifyReply) => {
  const reject=()=>reply.code(400).send({code:'INVALID_FIELDS',message:'Revisá los campos: importes, cantidades e identificadores deben ser texto.'});
  const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
  const valid=(value:Record<string,unknown>,allowed:string[],strings:string[])=>Object.keys(value).every(k=>allowed.includes(k))&&strings.every(k=>value[k]===undefined||typeof value[k]==='string');
  if(!object(request.body))return;
  const data=request.body;
  const fields=kind==='correction'?['reason','idempotencyKey','shiftId']:kind==='policy'?['cashDiscountPercent','reason']:kind==='payment'?['customerId','shiftId','idempotencyKey','components','allocations']:kind==='sale'?['customerId','businessDate','saleDiscountPercent','shiftId','idempotencyKey','quoteHash','lines','payments']:['customerId','businessDate','saleDiscountPercent','lines','payments'];
  if(!valid(data,fields,fields.filter(k=>!['components','allocations','lines','payments'].includes(k))))return reject();
  if(Array.isArray(data.lines)&&data.lines.some(value=>object(value)&&!valid(value,['skuId','quantity','manualDiscountPercent'],['skuId','quantity','manualDiscountPercent'])))return reject();
  for(const key of ['components','payments']){
   const values=data[key];
   if(Array.isArray(values)&&values.some(value=>object(value)&&(!valid(value,['method','accountId','amount','tendered','reference','installments'],['method','accountId','amount','tendered','reference'])||(value.installments!==undefined&&(!Number.isInteger(value.installments)||typeof value.installments!=='number')))))return reject();
  }
  if(Array.isArray(data.allocations)&&data.allocations.some(value=>object(value)&&!valid(value,['collectibleId','amount'],['collectibleId','amount'])))return reject();
 };
}

export function registerCommerce(app:FastifyInstance,{store,currentUser}:CommerceOptions){
 async function handle<T>(request:FastifyRequest,reply:FastifyReply,work:(u:Actor)=>Promise<T>){const u=actor(request,reply,currentUser);if(!u)return;reply.header('Cache-Control','no-store');try{return await work(u);}catch(error){if(error instanceof CommerceError)return reply.code(error.statusCode).send({code:error.code,message:error.message});throw error;}}
 const correctionSchema={params:{type:'object',additionalProperties:false,required:['id'],properties:{id:identifier}},body:{type:'object',additionalProperties:false,required:['reason','idempotencyKey'],properties:{reason:{type:'string',minLength:3,maxLength:255},idempotencyKey:key,shiftId:identifier}}};
 app.get<{Params:{id:string}}>('/sales/:id/ticket',{config:{permission:'sales.write'},schema:{params:{type:'object',required:['id'],properties:{id:identifier}}}},(req,reply)=>handle(req,reply,u=>{if(!store.ticket)throw new CommerceError(503,'UNAVAILABLE','Ticket no disponible.');return store.ticket(req.params.id,u);}));
 app.post<{Params:{id:string};Body:{recipient?:string;retry?:boolean}}>('/sales/:id/ticket/email',{
  config:{permission:'sales.write'},
  preValidation:async(req,reply)=>{const data=req.body as Record<string,unknown>|null;if(data&&typeof data==='object'&&!Array.isArray(data)&&(Object.keys(data).some(key=>!['recipient','retry'].includes(key))||(data.recipient!==undefined&&typeof data.recipient!=='string')||(data.retry!==undefined&&typeof data.retry!=='boolean')))return reply.code(400).send({message:'Datos de envío no válidos.'});},
  schema:{params:{type:'object',required:['id'],properties:{id:identifier}},body:{type:'object',additionalProperties:false,properties:{recipient:{type:'string',minLength:3,maxLength:254},retry:{type:'boolean'}}}},
 },(req,reply)=>handle(req,reply,u=>{if(!store.requestTicketEmail)throw new CommerceError(503,'UNAVAILABLE','Envío no disponible.');return store.requestTicketEmail(req.params.id,req.body,u);}));
 app.post<{Params:{id:string};Body:CorrectionInput}>('/sales/:id/cancel',{preValidation:strictBody('correction'),config:{permission:'sales.correct'},schema:correctionSchema},(req,reply)=>handle(req,reply,u=>{if(!store.cancelSale)throw new CommerceError(503,'UNAVAILABLE','Corrección no disponible.');return store.cancelSale(req.params.id,req.body,u);}));
 app.post<{Params:{id:string};Body:CorrectionInput}>('/payments/:id/reverse',{preValidation:strictBody('correction'),config:{permission:'sales.correct'},schema:correctionSchema},(req,reply)=>handle(req,reply,u=>{if(!store.reversePayment)throw new CommerceError(503,'UNAVAILABLE','Corrección no disponible.');return store.reversePayment(req.params.id,req.body,u);}));
 app.post<{Body:SaleInput}>('/sales/quote',{preValidation:strictBody('quote'),bodyLimit:65536,config:{permission:'sales.write'},schema:{body:{type:'object',additionalProperties:false,required:['lines','payments'],properties:saleProperties}}},(req,reply)=>handle(req,reply,u=>store.quote(req.body,u)));
 app.post<{Body:ConfirmSaleInput}>('/sales',{preValidation:strictBody('sale'),bodyLimit:65536,config:{permission:'sales.write'},schema:{body:{type:'object',additionalProperties:false,required:['lines','payments','shiftId','idempotencyKey','quoteHash'],properties:{...saleProperties,shiftId:identifier,idempotencyKey:key,quoteHash:{type:'string',pattern:'^[a-f0-9]{64}$'}}}}},(req,reply)=>handle(req,reply,u=>store.confirm(req.body,u)));
 app.post<{Body:PaymentInput}>('/payments',{preValidation:strictBody('payment'),bodyLimit:65536,config:{permission:'payments.write'},schema:{body:{type:'object',additionalProperties:false,required:['shiftId','idempotencyKey','components','allocations'],properties:{customerId:identifier,shiftId:identifier,idempotencyKey:key,components:{type:'array',minItems:1,maxItems:10,items:component},allocations:{type:'array',minItems:1,maxItems:200,items:{type:'object',additionalProperties:false,required:['collectibleId','amount'],properties:{collectibleId:identifier,amount:decimal}}}}}}},(req,reply)=>handle(req,reply,u=>store.collect(req.body,u)));
 app.get<{Querystring:Partial<SalesQuery>}>('/sales',{config:{permission:'sales.write'},schema:{querystring:{...pages,properties:{...pages.properties,source:{type:'string',enum:['system','archive']},from:{type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},to:{type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},state:{type:'string',enum:['all','active','cancelled']},customer:{type:'string',maxLength:191},seller:{type:'string',maxLength:191},number:{type:'string',maxLength:60}}}}},(req,reply)=>handle(req,reply,u=>store.sales({...req.query,page:req.query.page??1,pageSize:req.query.pageSize??25},u)));
 app.get<{Params:{id:string}}>('/sales/:id',{config:{permission:'sales.write'},schema:{params:{type:'object',required:['id'],properties:{id:identifier}}}},(req,reply)=>handle(req,reply,u=>store.sale(req.params.id,u)));
 app.get<{Querystring:{customerId?:string;number?:string;afterId?:string}}>('/collections',{config:{permission:'payments.write'},schema:{querystring:{type:'object',additionalProperties:false,properties:{customerId:identifier,number:{type:'string',minLength:1,maxLength:60},afterId:identifier}}}},(req,reply)=>handle(req,reply,u=>store.collections(req.query,u)));
 app.get<{Querystring:{page?:number;pageSize?:number}}>('/payments',{config:{permission:'payments.write'},schema:{querystring:pages}},(req,reply)=>handle(req,reply,u=>store.payments({page:req.query.page??1,pageSize:req.query.pageSize??25},u)));
 app.get<{Querystring:{q?:string}}>('/commerce/customers',{config:{permission:'sales.write'},schema:{querystring:{type:'object',additionalProperties:false,properties:{q:{type:'string',maxLength:100}}}}},(req,reply)=>handle(req,reply,u=>store.customers(req.query.q?.trim()??'',u)));
 app.get('/commerce/options',{config:{permission:'payments.write'}},(req,reply)=>handle(req,reply,u=>store.options(u)));
 app.get('/commerce/policy',{preValidation:strictBody('policy'),config:{permission:'sales.write'}},(req,reply)=>handle(req,reply,u=>store.policy(u)));
 app.patch<{Body:{cashDiscountPercent:string;reason:string}}>('/commerce/policy',{preValidation:strictBody('policy'),config:{permission:'commerce.manage'},schema:{body:{type:'object',additionalProperties:false,required:['cashDiscountPercent','reason'],properties:{cashDiscountPercent:{type:'string',pattern:'^\\d{1,3}(?:\\.\\d{1,6})?$'},reason:{type:'string',minLength:3,maxLength:255}}}}},(req,reply)=>handle(req,reply,u=>store.setPolicy(req.body.cashDiscountPercent,req.body.reason.trim(),u)));
}
