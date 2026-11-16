import type {FastifyInstance,FastifyRequest,FastifyReply} from 'fastify';
import {isRole} from '../auth/policy.js';
import {DomainError} from '../treasury/money.js';
import type {ProcurementStore} from './store.js';
import type {Actor,PageQuery,DocumentInput,ExpenseInput,ReceiptInput,OutgoingInput,MutationInput,ReverseOutgoingInput,LinkReceiptInput,CategoryInput,CategoryPatch,LineCostInput} from './types.js';
interface Options{store:ProcurementStore;currentUser:(request:FastifyRequest)=>{id:bigint;role:{code:string}}|undefined;}
const identifier={type:'string',pattern:'^[1-9][0-9]{0,19}$'};
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const amount={type:'string',pattern:'^(?:0|[1-9]\\d{0,11})(?:\\.\\d{1,2})?$'};
const key={type:'string',pattern:'^[A-Za-z0-9._:-]{8,120}$'};
const reason={type:'string',minLength:3,maxLength:255};
const text=(maxLength=191)=>({type:'string',minLength:1,maxLength});
const mutations={idempotencyKey:key,reason};
const params={type:'object',additionalProperties:false,required:['id'],properties:{id:identifier}};
const object=(properties:Record<string,unknown>,required:string[])=>({type:'object',additionalProperties:false,required,properties});
const mutationBody=object(mutations,['idempotencyKey','reason']);
const querySchema=object({page:{type:'integer',minimum:1,maximum:1000000},pageSize:{type:'integer',minimum:1,maximum:100},q:{type:'string',maxLength:100},supplierId:identifier,pendingOnly:{type:'boolean'},dueBefore:date,pendingCost:{type:'boolean'}},[]);
// Reject unknown fields and coercible money/IDs before AJV can strip/coerce them.
function strict(fields:string[],booleans:string[]=[],nullable:string[]=[]){return async(request:FastifyRequest,reply:FastifyReply)=>{
 const data=request.body as Record<string,unknown>|null;
 if(!data||typeof data!=='object'||Array.isArray(data))return;
 const bad=Object.entries(data).some(([k,v])=>!fields.includes(k)||(booleans.includes(k)?typeof v!=='boolean':nullable.includes(k)&&v===null?false:['lines','components','allocations'].includes(k)?!Array.isArray(v):typeof v!=='string'));
 if(bad)return reply.code(400).send({code:'INVALID_FIELDS',message:'Revisá los campos; identificadores e importes deben ser texto.'});
 const allowed:Record<string,string[]>={lines:['skuId','quantity','unitCost','lotCode','expiresOn'],components:['method','accountId','amount','reference'],allocations:['payableId','amount']};
 for(const name of ['lines','components','allocations'])if(Array.isArray(data[name])&&(data[name] as unknown[]).some(v=>!v||typeof v!=='object'||Array.isArray(v)||Object.entries(v).some(([k,x])=>!allowed[name]!.includes(k)||typeof x!=='string')))return reply.code(400).send({code:'INVALID_FIELDS',message:'Los renglones deben contener campos válidos en texto.'});
};}
export function registerProcurement(app:FastifyInstance,{store,currentUser}:Options){
 // F2.2: solo las rutas de recepción (`receipts.write`) admiten a la vendedora; el resto de compras sigue cerrado para ella.
 async function handle<T>(request:FastifyRequest,reply:FastifyReply,work:(actor:Actor)=>Promise<T>,created=false,sellerAllowed=false){
  const user=currentUser(request);if(!user||!isRole(user.role.code))throw new DomainError(401,'SESSION_REQUIRED','Iniciá sesión para continuar.');
  if(user.role.code==='SELLER'&&!sellerAllowed)throw new DomainError(403,'FORBIDDEN','No tenés permiso para compras y pagos.');
  reply.header('Cache-Control','no-store');const value=await work({id:user.id,role:{code:user.role.code}});return reply.code(created?201:200).send(value);
 }
 const config={permission:'procurement.manage'};
 const receiving={permission:'receipts.write'};
 const pages=(q:Partial<PageQuery>):PageQuery=>({...q,page:q.page??1,pageSize:q.pageSize??25});
 app.get<{Querystring:PageQuery}>('/procurement/suppliers',{config,schema:{querystring:querySchema}},(r,p)=>handle(r,p,()=>store.suppliers(pages(r.query))));
 app.get<{Params:{id:string};Querystring:PageQuery}>('/procurement/suppliers/:id/ledger',{config,schema:{params,querystring:querySchema}},(r,p)=>handle(r,p,()=>store.supplierLedger(r.params.id,pages(r.query))));
 app.get<{Querystring:PageQuery}>('/procurement/documents',{config,schema:{querystring:querySchema}},(r,p)=>handle(r,p,()=>store.documents(pages(r.query))));
 app.post<{Body:DocumentInput}>('/procurement/documents',{config,preValidation:strict(['supplierId','reference','issuedOn','dueOn','total',...Object.keys(mutations)]),schema:{body:object({supplierId:identifier,reference:text(),issuedOn:date,dueOn:date,total:amount,...mutations},['supplierId','reference','issuedOn','dueOn','total','idempotencyKey','reason'])}},(r,p)=>handle(r,p,a=>store.createDocument(r.body,a),true));
 app.post<{Params:{id:string};Body:MutationInput}>('/procurement/documents/:id/cancel',{config,preValidation:strict(Object.keys(mutations)),schema:{params,body:mutationBody}},(r,p)=>handle(r,p,a=>store.cancelDocument(r.params.id,r.body,a)));
 app.get<{Querystring:PageQuery}>('/procurement/payables',{config,schema:{querystring:querySchema}},(r,p)=>handle(r,p,()=>store.payables(pages(r.query))));
 app.get('/expenses/categories',{config},(r,p)=>handle(r,p,()=>store.categories()));
 app.post<{Body:CategoryInput}>('/expenses/categories',{config,preValidation:strict(['name','parentId',...Object.keys(mutations)]),schema:{body:object({name:text(100),parentId:identifier,...mutations},['name','idempotencyKey','reason'])}},(r,p)=>handle(r,p,a=>store.createCategory(r.body,a),true));
 app.patch<{Params:{id:string};Body:CategoryPatch}>('/expenses/categories/:id',{config,preValidation:strict(['name','active',...Object.keys(mutations)],['active']),schema:{params,body:object({name:text(100),active:{type:'boolean'},...mutations},['idempotencyKey','reason'])}},(r,p)=>handle(r,p,a=>store.updateCategory(r.params.id,r.body,a)));
 app.get<{Querystring:PageQuery}>('/expenses',{config,schema:{querystring:querySchema}},(r,p)=>handle(r,p,()=>store.expenses(pages(r.query))));
 app.post<{Body:ExpenseInput}>('/expenses',{config,preValidation:strict(['categoryId','supplierId','reference','description','incurredOn','dueOn','total',...Object.keys(mutations)]),schema:{body:object({categoryId:identifier,supplierId:identifier,reference:text(),description:text(255),incurredOn:date,dueOn:date,total:amount,...mutations},['categoryId','reference','description','incurredOn','dueOn','total','idempotencyKey','reason'])}},(r,p)=>handle(r,p,a=>store.createExpense(r.body,a),true));
 app.post<{Params:{id:string};Body:MutationInput}>('/expenses/:id/cancel',{config,preValidation:strict(Object.keys(mutations)),schema:{params,body:mutationBody}},(r,p)=>handle(r,p,a=>store.cancelExpense(r.params.id,r.body,a)));
 app.get<{Querystring:PageQuery}>('/procurement/receipts',{config,schema:{querystring:querySchema}},(r,p)=>handle(r,p,()=>store.receipts(pages(r.query))));
 app.get('/procurement/suppliers/options',{config:receiving},(r,p)=>handle(r,p,()=>store.supplierOptions(),false,true));
 app.get('/procurement/receipts/mine',{config:receiving},(r,p)=>handle(r,p,a=>store.myReceipts(a),false,true));
 app.post<{Body:ReceiptInput}>('/procurement/receipts',{config:receiving,bodyLimit:65536,preValidation:strict(['supplierId','purchaseDocumentId','reference','noReference','receivedOn','lines',...Object.keys(mutations)],['noReference'],['reference']),schema:{body:object({supplierId:identifier,purchaseDocumentId:identifier,reference:{anyOf:[text(),{type:'null'}]},noReference:{type:'boolean'},receivedOn:date,lines:{type:'array',minItems:1,maxItems:100,items:object({skuId:identifier,quantity:{type:'string',pattern:'^\\d{1,12}(?:\\.\\d{1,3})?$'},unitCost:{type:'string',pattern:'^\\d{1,12}(?:\\.\\d{1,6})?$'},lotCode:text(),expiresOn:date},['skuId','quantity'])},...mutations},['supplierId','receivedOn','lines','idempotencyKey','reason'])}},(r,p)=>handle(r,p,a=>store.createReceipt(r.body,a),true,true));
 app.patch<{Params:{id:string;lineId:string};Body:LineCostInput}>('/procurement/receipts/:id/lines/:lineId/cost',{config:{permission:'receipts.cost'},preValidation:strict(['unitCost',...Object.keys(mutations)]),schema:{params:{type:'object',additionalProperties:false,required:['id','lineId'],properties:{id:identifier,lineId:identifier}},body:object({unitCost:{type:'string',pattern:'^\\d{1,12}(?:\\.\\d{1,6})?$'},...mutations},['unitCost','idempotencyKey','reason'])}},(r,p)=>handle(r,p,a=>store.setLineCost(r.params.id,r.params.lineId,r.body,a)));
 app.patch<{Params:{id:string};Body:LinkReceiptInput}>('/procurement/receipts/:id/document',{config,preValidation:strict(['purchaseDocumentId',...Object.keys(mutations)],[],['purchaseDocumentId']),schema:{params,body:object({purchaseDocumentId:{anyOf:[identifier,{type:'null'}]},...mutations},['purchaseDocumentId','idempotencyKey','reason'])}},(r,p)=>handle(r,p,a=>store.linkReceipt(r.params.id,r.body,a)));
 app.post<{Params:{id:string};Body:MutationInput}>('/procurement/receipts/:id/cancel',{config,preValidation:strict(Object.keys(mutations)),schema:{params,body:mutationBody}},(r,p)=>handle(r,p,a=>store.cancelReceipt(r.params.id,r.body,a)));
 app.get<{Querystring:PageQuery}>('/procurement/payments',{config,schema:{querystring:querySchema}},(r,p)=>handle(r,p,()=>store.payments(pages(r.query))));
 app.post<{Body:OutgoingInput}>('/procurement/payments',{config,bodyLimit:65536,preValidation:strict(['supplierId','shiftId','reference','components','allocations',...Object.keys(mutations)]),schema:{body:object({supplierId:identifier,shiftId:identifier,reference:text(),components:{type:'array',minItems:1,maxItems:10,items:object({method:{type:'string',enum:['CASH','TRANSFER']},accountId:identifier,amount,reference:text()},['method','accountId','amount'])},allocations:{type:'array',minItems:1,maxItems:200,items:object({payableId:identifier,amount},['payableId','amount'])},...mutations},['components','allocations','idempotencyKey','reason'])}},(r,p)=>handle(r,p,a=>store.createPayment(r.body,a),true));
 app.post<{Params:{id:string};Body:ReverseOutgoingInput}>('/procurement/payments/:id/reverse',{config,preValidation:strict(['shiftId',...Object.keys(mutations)]),schema:{params,body:object({shiftId:identifier,...mutations},['idempotencyKey','reason'])}},(r,p)=>handle(r,p,a=>store.reversePayment(r.params.id,r.body,a)));
}
