import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {buildApp} from '../src/app.js';
import type {AuthStore} from '../src/auth/store.js';
import type {ProcurementStore} from '../src/procurement/index.js';
function fixture(role='ADMIN'){
 const token='a'.repeat(64),tokenHash=createHash('sha256').update(token).digest('hex'),csrf='b'.repeat(64);
 const user={id:1n,login:'route_fixture',active:true,passwordHash:'unused',mustChangePassword:false,role:{code:role}};
 const auth:AuthStore={findUser:async()=>null,findSession:async h=>h===tokenHash?{tokenHash,csrfToken:csrf,id:1n,createdAt:new Date(),lastSeenAt:new Date(),expiresAt:new Date(Date.now()+60000),revokedAt:null,user}:null,createSession:async()=>false,revokeSession:async()=>{},changePassword:async()=>false,consumeLoginAttempt:async()=>true,listUsers:async()=>[],createUser:async()=>null,deleteUser:async()=>false,updateUser:async()=>null};
 let calls=0;const store=new Proxy({},{get:()=>async()=>{calls++;return{ok:true};}}) as ProcurementStore;
 const app=buildApp({checkDatabase:async()=>{},auth:{store:auth,publicOrigin:'https://indecia.test',secureCookies:true},procurement:store});
 return{app,get calls(){return calls;},headers:{origin:'https://indecia.test',cookie:`indecia_session=${token}`,'x-csrf-token':csrf}};
}
const mutation={reason:'Synthetic regression',idempotencyKey:'procurement-regression-0001'};
const doc={...mutation,supplierId:'1',reference:'INV-1',issuedOn:'2026-11-02',dueOn:'2026-11-03',total:'10'};
const receipt={...mutation,supplierId:'1',reference:'DELIVERY-1',receivedOn:'2026-11-02',lines:[{skuId:'1',quantity:'1',unitCost:'2'}]};
const payment={...mutation,components:[{method:'TRANSFER',accountId:'1',amount:'10'}],allocations:[{payableId:'1',amount:'10'}]};
test('procurement reads and writes deny seller and unauthenticated users, enforce Origin/CSRF',async()=>{
 const f=fixture();const seller=fixture('SELLER');
 try{
  for(const path of ['/procurement/suppliers','/procurement/documents','/procurement/payables','/procurement/receipts','/procurement/payments','/expenses','/expenses/categories','/procurement/suppliers/1/ledger']){
   assert.equal((await seller.app.inject({url:path,headers:seller.headers})).statusCode,403);
   assert.equal((await f.app.inject({url:path})).statusCode,401);
  }
  assert.equal((await f.app.inject({method:'POST',url:'/procurement/documents',payload:doc})).statusCode,403);
  assert.equal((await f.app.inject({method:'POST',url:'/procurement/documents',headers:{...f.headers,'x-csrf-token':'bad'},payload:doc})).statusCode,403);
  assert.equal((await seller.app.inject({method:'POST',url:'/procurement/documents',headers:seller.headers,payload:doc})).statusCode,403);
  assert.equal((await f.app.inject({method:'POST',url:'/procurement/documents',headers:f.headers,payload:doc})).statusCode,201);
  assert.equal(f.calls,1);assert.equal(seller.calls,0);
 }finally{await f.app.close();await seller.app.close();}
});
test('procurement rejects coerced amounts and nested privileged or unknown fields before stores',async()=>{
 const f=fixture();try{
  for(const [url,payload] of [
   ['/procurement/documents',{...doc,total:10}],['/procurement/documents',{...doc,supplierId:1}],['/procurement/documents',{...doc,authorId:'2'}],
   ['/procurement/receipts',{...receipt,lines:[{skuId:'1',quantity:1,unitCost:'2'}]}],['/procurement/receipts',{...receipt,lines:[{skuId:'1',quantity:'1',unitCost:'2',sourceStock:'100'}]}],
   ['/procurement/payments',{...payment,components:[{method:'TRANSFER',accountId:'1',amount:10}]}],['/procurement/payments',{...payment,allocations:[{payableId:1,amount:'10'}]}],['/procurement/payments',{...payment,components:[{method:'QR',accountId:'1',amount:'10'}]}],
   ['/expenses',{...mutation,reference:'E1',description:'Test',categoryId:'1',incurredOn:'2026-11-02',dueOn:'2026-11-03',total:'10',paid:true}],
   ['/procurement/payments/1/reverse',{...mutation,reversedAt:'2026-11-02'}],
  ] as const){const r=await f.app.inject({method:'POST',url,headers:f.headers,payload});assert.equal(r.statusCode,400,`${url}: ${r.body}`);}
  assert.equal(f.calls,0);
 }finally{await f.app.close();}
});
