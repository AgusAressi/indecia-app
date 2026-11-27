import { Prisma, type PrismaClient, type Account, type Shift } from '@prisma/client';
import type { RoleCode } from '../auth/policy.js';
import { revokeSessionsOnCashClose } from '../auth/store.js';
import { DomainError, money, decimalString, requireId, validReason } from './money.js';
import { runOperation, lockAccounts, accountBalance, assertInitializedAccount, cashShiftOf, assertCashMovementAllowed, type Actor, type OperationContext } from './operation.js';
export type { Actor } from './operation.js';
export const accountKinds = ['PETTY_CASH', 'MAIN_CASH', 'BANK', 'PROCESSOR_PENDING'] as const;
export interface AccountDTO { id: string; code: string; name: string; kind: string; currency: string; active: boolean; openingConfigured: boolean; balance: string | null; }
export interface ShiftPerson { id: string; name: string; }
/** F1.2: el turno es de la caja; openedBy es quien lo abrió, no su único usuario. */
export interface ShiftDTO { id: string; userId: string; openedBy: ShiftPerson; accountId: string; accountName: string; status: string; expectedOpeningCash: string; openingCash: string; openingDifference: string; openingDifferenceReason: string | null; expectedCash: string; countedCash: string | null; retainedCash: string | null; difference: string | null; openedAt: string; closingStartedAt: string | null; closingStartedBy: ShiftPerson | null; closedAt: string | null; closedBy: ShiftPerson | null; }
export interface AccountInput { code: string; name: string; kind: typeof accountKinds[number]; openingBalance?: string; cutoff?: string; idempotencyKey: string; }
export interface AccountUpdateInput { code?: string; name?: string; kind?: typeof accountKinds[number]; active?: boolean; reason: string; idempotencyKey: string; }
export interface AccountDeleteInput { reason: string; idempotencyKey: string; }
export interface OpeningInput { amount: string; cutoff: string; idempotencyKey: string; }
export interface OpenShiftInput { accountId: string; openingCash: string; expectedOpeningCash: string; openingDifferenceReason?: string; idempotencyKey: string; }
export interface OpeningCountInput { accountId: string; openingCash: string; idempotencyKey: string; }
export interface ClosingInput { idempotencyKey: string; }
export interface CloseShiftInput { countedCash: string; retainedCash: string; transferToAccountId?: string; reason?: string; idempotencyKey: string; }
export interface TransferInput { fromAccountId: string; toAccountId: string; amount: string; shiftId?: string; reason: string; idempotencyKey: string; }
export interface AdjustmentInput { amount: string; reason: string; idempotencyKey: string; }
export interface TreasuryStore {
  accounts(actor: Actor): Promise<{accounts: AccountDTO[]}>;
  createAccount(input: AccountInput, actor: Actor): Promise<{account: AccountDTO}>;
  updateAccount(id: bigint, input: AccountUpdateInput, actor: Actor): Promise<{account: AccountDTO}>;
  deleteAccount(id: bigint, input: AccountDeleteInput, actor: Actor): Promise<{account: AccountDTO}>;
  initializeAccount(id: bigint, input: OpeningInput, actor: Actor): Promise<{account: AccountDTO}>;
  options(actor: Actor): Promise<{accounts: {id:string;code:string;name:string;kind:string}[];canAdjustDifference:boolean;canTransferOwnCash:boolean}>;
  currentShift(actor: Actor): Promise<{shift: ShiftDTO | null; account: {id:string;name:string} | null}>;
  declareOpeningCount(input: OpeningCountInput, actor: Actor): Promise<{expectedOpeningCash:string;openingCash:string;difference:string}>;
  shifts(actor: Actor): Promise<{shifts: ShiftDTO[]}>;
  openShift(input: OpenShiftInput, actor: Actor): Promise<{shift: ShiftDTO}>;
  startClosing(id: bigint, input: ClosingInput, actor: Actor): Promise<{shift: ShiftDTO}>;
  cancelClosing(id: bigint, input: ClosingInput, actor: Actor): Promise<{shift: ShiftDTO}>;
  closeShift(id: bigint, input: CloseShiftInput, actor: Actor): Promise<{shift: ShiftDTO}>;
  transfer(input: TransferInput, actor: Actor): Promise<{transfer:{id:string;amount:string;fromAccountId:string;toAccountId:string}}>;
  adjustment(id: bigint, input: AdjustmentInput, actor: Actor): Promise<{shift:ShiftDTO}>;
}
const manager = (actor: Actor) => actor.role.code !== 'SELLER';
function assertManager(actor: Actor) { if (!manager(actor)) throw new DomainError(403, 'MANAGER_REQUIRED', 'Solo administración puede realizar este movimiento.'); }
function assertSuper(actor: Actor) { if (actor.role.code !== 'SUPERADMIN') throw new DomainError(403, 'CONFIGURATION_PERMISSION_REQUIRED', 'Solo el superadministrador puede configurar cuentas.'); }
export function openingCutoff(value: unknown, now = new Date()): Date {
  const match = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2}))?$/.exec(value) : null;
  if (!match) throw new DomainError(400, 'INVALID_CUTOFF', 'Ingresá una fecha de saldo inicial válida.');
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const hours = Number(match[4] ?? 0), minutes = Number(match[5] ?? 0), seconds = Number(match[6] ?? 0);
  const date = new Date(value as string);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate() || hours > 23 || minutes > 59 || seconds > 59 || !Number.isFinite(date.getTime())) throw new DomainError(400, 'INVALID_CUTOFF', 'Ingresá una fecha de saldo inicial válida.');
  if (date > now) throw new DomainError(400, 'FUTURE_CUTOFF', 'El saldo inicial no puede tener una fecha futura.');
  return date;
}
async function accountDto(tx: Prisma.TransactionClient, account: Account): Promise<AccountDTO> {
  const initialized = await tx.accountOpening.count({ where: { accountId: account.id } }) > 0;
  return { id:String(account.id),code:account.code,name:account.name,kind:account.kind,currency:account.currency,active:account.active,openingConfigured:initialized,balance:initialized?decimalString(await accountBalance(tx,account.id)):null };
}
export async function assertAccountKindChange(tx: Prisma.TransactionClient, account: Account, kind: typeof accountKinds[number]) {
  if (account.kind === kind) return;
  // Generic opening balance and its generated ledger entry are deliberately preserved.
  // Every operational reference, including a zero-value/closed shift, freezes the kind.
  const references = await tx.account.findUniqueOrThrow({ where: { id: account.id }, include: { _count: true } });
  const counts = references._count;
  const linked = counts.shift_account + counts.paymentComponent_account + counts.processorOpening_account + counts.settlement_account + counts.transfer_from + counts.transfer_to + counts.cashAdjustment_account + (counts.outflowComponents ?? 0);
  if (linked || await tx.accountMovement.count({ where: { accountId: account.id, openingId: null } })) {
    throw new DomainError(409, 'ACCOUNT_KIND_HAS_OPERATIONS', 'La cuenta ya tiene operaciones vinculadas. Corregilas mediante un circuito auditado; no se puede cambiar su tipo.');
  }
  const opening = await tx.accountOpening.findFirst({ where: { accountId: account.id } });
  if (kind !== 'BANK' && opening?.amount.lt(0)) throw new DomainError(409, 'NEGATIVE_CASH_OPENING', 'Una apertura negativa solo corresponde a una cuenta bancaria.');
}
async function lockAccountForEdit(tx: Prisma.TransactionClient, id: bigint) {
  await tx.$queryRaw`SELECT id FROM Account WHERE id=${id} FOR UPDATE`;
  const account = await tx.account.findUnique({ where: { id } });
  if (!account || account.deletedAt) throw new DomainError(404, 'ACCOUNT_NOT_FOUND', 'Cuenta no encontrada.');
  return account;
}
async function expectedFor(tx: Prisma.TransactionClient, shift: Shift): Promise<Prisma.Decimal> {
  const sum=await tx.accountMovement.aggregate({where:{shiftId:shift.id,accountId:shift.accountId},_sum:{amount:true}});
  return shift.openingCash.plus(sum._sum.amount ?? 0);
}
async function shiftDto(tx:Prisma.TransactionClient,shift:Shift,viewer?:Actor):Promise<ShiftDTO>{
  const account=await tx.account.findUniqueOrThrow({where:{id:shift.accountId},select:{name:true}});
  const expected=shift.status==='CONFIRMED' ? shift.expectedCash! : await expectedFor(tx,shift);
  const ids=[shift.userId,shift.closingStartedById,shift.closedById].filter((v):v is bigint=>v!==null);
  const users=new Map((await tx.user.findMany({where:{id:{in:ids}},select:{id:true,person:{select:{name:true}}}})).map(u=>[String(u.id),{id:String(u.id),name:u.person?.name??'Usuario sin nombre'}]));
  const person=(value:bigint|null)=>value===null?null:users.get(String(value))??{id:String(value),name:'Usuario'};
  // Turnos previos a F1.2: el esperado de apertura no se guardaba y tenía que coincidir con lo contado.
  const expectedOpening=shift.expectedOpeningCash??shift.openingCash;
  // N2 (08 §1, 06 §4.3): del cierre que confirmó otra persona, la vendedora no recibe conteo, fondo retenido ni diferencia (de ahí sale el retiro a caja mayor).
  const hideClose=!!viewer&&!manager(viewer)&&shift.status==='CONFIRMED'&&shift.closedById!==viewer.id;
  if(hideClose)return {id:String(shift.id),userId:String(shift.userId),openedBy:person(shift.userId)!,accountId:String(shift.accountId),accountName:account.name,status:shift.status,expectedOpeningCash:decimalString(expectedOpening),openingCash:decimalString(shift.openingCash),openingDifference:decimalString(shift.openingCash.minus(expectedOpening)),openingDifferenceReason:shift.openingDifferenceReason,expectedCash:decimalString(expected),countedCash:null,retainedCash:null,difference:null,openedAt:shift.openedAt.toISOString(),closingStartedAt:shift.closingStartedAt?.toISOString()??null,closingStartedBy:person(shift.closingStartedById),closedAt:shift.closedAt?.toISOString()??null,closedBy:person(shift.closedById)};
  return {id:String(shift.id),userId:String(shift.userId),openedBy:person(shift.userId)!,accountId:String(shift.accountId),accountName:account.name,status:shift.status,expectedOpeningCash:decimalString(expectedOpening),openingCash:decimalString(shift.openingCash),openingDifference:decimalString(shift.openingCash.minus(expectedOpening)),openingDifferenceReason:shift.openingDifferenceReason,expectedCash:decimalString(expected),countedCash:shift.countedCash===null?null:decimalString(shift.countedCash),retainedCash:shift.retainedCash===null?null:decimalString(shift.retainedCash),difference:shift.countedCash===null?null:decimalString(shift.countedCash.minus(expected)),openedAt:shift.openedAt.toISOString(),closingStartedAt:shift.closingStartedAt?.toISOString()??null,closingStartedBy:person(shift.closingStartedById),closedAt:shift.closedAt?.toISOString()??null,closedBy:person(shift.closedById)};
}
/** Solo quien empezó a contar o la administración cancela o confirma un cierre (decisión de Agus, F1.2). */
function assertClosingActor(shift:Shift,actor:Actor){
  if(shift.status!=='CLOSING')throw new DomainError(409,'SHIFT_NOT_CLOSING','Primero empezá el cierre: contá el efectivo con la caja en cierre.');
  if(shift.closingStartedById!==actor.id&&!manager(actor))throw new DomainError(403,'CLOSING_NOT_OWNED','Solo quien empezó el cierre o administración puede cancelarlo o confirmarlo.');
}
async function writeOpening(tx:Prisma.TransactionClient,account:Account,amount:Prisma.Decimal,cutoff:Date,ctx:OperationContext){
  if(account.kind!=='BANK'&&amount.lt(0))throw new DomainError(400,'NEGATIVE_CASH_OPENING','El saldo inicial de caja o pendientes no puede ser negativo.');
  if(await tx.accountOpening.count({where:{accountId:account.id}})||await tx.accountMovement.count({where:{accountId:account.id}}))throw new DomainError(409,'ACCOUNT_ALREADY_STARTED','La cuenta ya tiene apertura o movimientos.');
  const opening=await tx.accountOpening.create({data:{accountId:account.id,amount,cutoff,sourceKey:ctx.operationKey+':opening'}});
  if(!amount.isZero())await tx.accountMovement.create({data:{accountId:account.id,amount,postedAt:cutoff,originKey:ctx.operationKey+':opening',openingId:opening.id,authorId:ctx.actor.id}});
  await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'treasury.account.opening',entity:'Account',entityId:String(account.id),changes:{amount:decimalString(amount),cutoff:cutoff.toISOString()}}});
}
async function openShiftForAccount(tx:Prisma.TransactionClient,accountId:bigint){
  const shift=await cashShiftOf(tx,accountId);assertCashMovementAllowed(shift);return shift;
}
async function createTransfer(tx:Prisma.TransactionClient,from:Account,to:Account,amount:Prisma.Decimal,ctx:OperationContext,reason:string,fromShiftId:bigint|null,toShiftId:bigint|null,keySuffix='transfer'){
  if(from.id===to.id||[from.kind,to.kind].includes('PROCESSOR_PENDING'))throw new DomainError(400,'INVALID_TRANSFER_ACCOUNTS','Elegí cuentas distintas de caja o banco; pendientes se concilian por separado.');
  await assertInitializedAccount(tx,from);await assertInitializedAccount(tx,to);
  if((await accountBalance(tx,from.id)).lt(amount))throw new DomainError(409,'INSUFFICIENT_FUNDS','El saldo disponible no alcanza para el traslado.');
  const transfer=await tx.transfer.create({data:{fromId:from.id,toId:to.id,amount,transferredAt:new Date(),authorId:ctx.actor.id,idempotencyKey:ctx.operationKey+':'+keySuffix}});
  await tx.accountMovement.createMany({data:[{accountId:from.id,amount:amount.negated(),postedAt:new Date(),originKey:ctx.operationKey+':'+keySuffix+':out',transferId:transfer.id,shiftId:fromShiftId,authorId:ctx.actor.id},{accountId:to.id,amount,postedAt:new Date(),originKey:ctx.operationKey+':'+keySuffix+':in',transferId:transfer.id,shiftId:toShiftId,authorId:ctx.actor.id}]});
  await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'treasury.transfer',entity:'Transfer',entityId:String(transfer.id),reason,changes:{fromAccountId:String(from.id),toAccountId:String(to.id),amount:decimalString(amount)}}});
  return {id:String(transfer.id),amount:decimalString(amount),fromAccountId:String(from.id),toAccountId:String(to.id)};
}
export function prismaTreasuryStore(db:PrismaClient, policy:{allowSellerDifferences?:boolean;allowOwnCashTransfers?:boolean}={}):TreasuryStore{
 const sellerDifferences=policy.allowSellerDifferences??true;
 return {
  accounts:async actor=>{assertManager(actor);return db.$transaction(async tx=>({accounts:await Promise.all((await tx.account.findMany({where:{deletedAt:null},orderBy:{id:'asc'}})).map(a=>accountDto(tx,a)))}));},
  createAccount:async(input,actor)=>{
   if(!/^[A-Z][A-Z0-9_]{1,39}$/.test(input.code)||!input.name.trim()||input.name.trim().length>191||!accountKinds.includes(input.kind))throw new DomainError(400,'INVALID_ACCOUNT','Revisá nombre, código y tipo de cuenta.');
   const amount=input.openingBalance===undefined?null:money(input.openingBalance);const cutoff=amount===null?null:openingCutoff(input.cutoff);
   try{return await runOperation(db,actor,'account.create',input.idempotencyKey,input,async(tx,ctx)=>{assertSuper(ctx.actor);const account=await tx.account.create({data:{code:input.code,name:input.name.trim(),kind:input.kind,currency:'ARS'}});if(amount!==null)await writeOpening(tx,account,amount,cutoff!,ctx);await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'treasury.account.created',entity:'Account',entityId:String(account.id)}});return{account:await accountDto(tx,account)};});}catch(e){if((e as{code?:string}).code==='P2002')throw new DomainError(409,'ACCOUNT_CODE_USED','Ese código de cuenta ya existe.');throw e;}
  },
  updateAccount:async(id,input,actor)=>{
   assertSuper(actor);const reason=validReason(input.reason)!;
   if ((input.code!==undefined&&!/^[A-Z][A-Z0-9_]{1,39}$/.test(input.code)) || (input.name!==undefined&&(!input.name.trim()||input.name.trim().length>191)) || (input.kind!==undefined&&!accountKinds.includes(input.kind)) || (input.active!==undefined&&typeof input.active!=='boolean')) throw new DomainError(400,'INVALID_ACCOUNT','Revisá nombre, código, tipo y estado de cuenta.');
   if (input.code===undefined&&input.name===undefined&&input.kind===undefined&&input.active===undefined) throw new DomainError(400,'EMPTY_ACCOUNT_UPDATE','Indicá los datos de la cuenta que querés cambiar.');
   try{return await runOperation(db,actor,'account.update',input.idempotencyKey,{id:String(id),...input},async(tx,ctx)=>{
    assertSuper(ctx.actor);const before=await lockAccountForEdit(tx,id);
    if(input.kind!==undefined)await assertAccountKindChange(tx,before,input.kind);
    if(input.active===false&&await tx.shift.count({where:{accountId:id,status:{in:['OPEN','CLOSING']}}}))throw new DomainError(409,'ACCOUNT_HAS_OPEN_SHIFT','Cerrá el turno antes de deshabilitar la cuenta.');
    const updated=await tx.account.update({where:{id},data:{...(input.code!==undefined?{code:input.code}:{}),...(input.name!==undefined?{name:input.name.trim()}:{}),...(input.kind!==undefined?{kind:input.kind}:{}),...(input.active!==undefined?{active:input.active}:{})}});
    await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'treasury.account.updated',entity:'Account',entityId:String(id),reason,changes:{before:{code:before.code,name:before.name,kind:before.kind,active:before.active},after:{code:updated.code,name:updated.name,kind:updated.kind,active:updated.active}}}});
    return{account:await accountDto(tx,updated)};
   },'config.manage');}catch(e){if((e as{code?:string}).code==='P2002')throw new DomainError(409,'ACCOUNT_CODE_USED','Ese código de cuenta ya existe.');throw e;}
  },
  deleteAccount:async(id,input,actor)=>{
   assertSuper(actor);const reason=validReason(input.reason)!;
   return runOperation(db,actor,'account.delete',input.idempotencyKey,{id:String(id),...input},async(tx,ctx)=>{
    assertSuper(ctx.actor);const before=await lockAccountForEdit(tx,id);
    if(await tx.shift.count({where:{accountId:id,status:{in:['OPEN','CLOSING']}}}))throw new DomainError(409,'ACCOUNT_HAS_OPEN_SHIFT','Cerrá el turno antes de borrar la cuenta.');
    if(await tx.paymentComponent.count({where:{accountId:id,receipt:{reversedAt:null}}}) || await tx.outflowComponent.count({where:{accountId:id,payment:{reversedAt:null}}}))throw new DomainError(409,'ACCOUNT_HAS_LIVE_PAYMENTS','La cuenta tiene cobros o pagos sin revertir. Deshabilitala o corregí esas operaciones antes de borrarla.');
    const deleted=await tx.account.update({where:{id},data:{active:false,deletedAt:new Date()}});
    await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'treasury.account.deleted',entity:'Account',entityId:String(id),reason,changes:{code:before.code,name:before.name,kind:before.kind,historicalReferencesPreserved:true}}});
    return{account:await accountDto(tx,deleted)};
   },'config.manage');
  },
  initializeAccount:async(id,input,actor)=>{const amount=money(input.amount),cutoff=openingCutoff(input.cutoff);return runOperation(db,actor,'account.opening',input.idempotencyKey,{id:String(id),...input},async(tx,ctx)=>{assertSuper(ctx.actor);const[account]=await lockAccounts(tx,[id]);await writeOpening(tx,account!,amount,cutoff,ctx);return{account:await accountDto(tx,account!)};});},
  options:async actor=>({accounts:(await db.account.findMany({where:{active:true,deletedAt:null,currency:'ARS'},select:{id:true,code:true,name:true,kind:true},orderBy:{id:'asc'}})).map(a=>({...a,id:String(a.id)})),canAdjustDifference:manager(actor)||sellerDifferences,canTransferOwnCash:manager(actor)}),
  // F1.2: el turno actual es el de la caja menor (D-2: una sola), sea de quien sea.
  // D-27 (conteo a ciegas): sin turno informa solo la caja, nunca el esperado; se conoce después de declarar lo contado.
  currentShift:async actor=>db.$transaction(async tx=>{
   const shifts=await tx.shift.findMany({where:{status:{in:['OPEN','CLOSING']},account:{kind:'PETTY_CASH'}},orderBy:{id:'desc'},take:2});
   if(shifts.length>1)throw new DomainError(409,'AMBIGUOUS_OPEN_SHIFT','Hay más de un turno abierto en las cajas. Requiere revisión de administración.');
   if(shifts[0])return{shift:await shiftDto(tx,shifts[0]),account:null};
   const petty=await tx.account.findMany({where:{kind:'PETTY_CASH',active:true,deletedAt:null},orderBy:{id:'asc'},take:2});
   const only=petty.length===1&&await tx.accountOpening.count({where:{accountId:petty[0]!.id}})?petty[0]!:null;
   return{shift:null,account:only?{id:String(only.id),name:only.name}:null};
  }),
  // D-27 · RF-CAJ-05: quien abre declara lo contado y recién ahí ve el esperado y la diferencia.
  // Puede recontar: cada conteo declarado queda auditado con autor y hora.
  declareOpeningCount:async(input,actor)=>{const accountId=requireId(input.accountId),openingCash=money(input.openingCash,{nonnegative:true});return runOperation(db,actor,'shift.opening.count',input.idempotencyKey,input,async(tx,ctx)=>{
   const[account]=await lockAccounts(tx,[accountId]);if(account!.kind!=='PETTY_CASH')throw new DomainError(400,'PETTY_CASH_REQUIRED','El turno corresponde a una caja menor.');await assertInitializedAccount(tx,account!);
   if(await cashShiftOf(tx,accountId))throw new DomainError(409,'SHIFT_ALREADY_OPEN','La caja ya tiene un turno abierto. Vendé en ese turno o pedí que lo cierren.');
   const expected=await accountBalance(tx,accountId),difference=openingCash.minus(expected);
   // El conteo queda atado al último turno de la caja por id (no por hora: así no depende de que Node y MySQL tengan el mismo reloj o zona).
   const lastShift=await tx.shift.findFirst({where:{accountId},orderBy:{id:'desc'},select:{id:true}});
   await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'cash.shift.opening_count_declared',entity:'Account',entityId:String(accountId),changes:{openingCash:decimalString(openingCash),expectedOpeningCash:decimalString(expected),difference:decimalString(difference),afterShiftId:lastShift?String(lastShift.id):null}}});
   return{expectedOpeningCash:decimalString(expected),openingCash:decimalString(openingCash),difference:decimalString(difference)};
  });},
  // La vendedora ve los turnos que abrió, empezó a cerrar o cerró, y el turno actual de la caja.
  shifts:async actor=>db.$transaction(async tx=>({shifts:await Promise.all((await tx.shift.findMany({where:manager(actor)?{}:{OR:[{userId:actor.id},{closingStartedById:actor.id},{closedById:actor.id},{status:{in:['OPEN','CLOSING']}}]},orderBy:{id:'desc'},take:50})).map(s=>shiftDto(tx,s,actor)))})),
  openShift:async(input,actor)=>{const accountId=requireId(input.accountId),openingCash=money(input.openingCash,{nonnegative:true}),seenExpected=money(input.expectedOpeningCash);return runOperation(db,actor,'shift.open',input.idempotencyKey,input,async(tx,ctx)=>{
   const[account]=await lockAccounts(tx,[accountId]);if(account!.kind!=='PETTY_CASH')throw new DomainError(400,'PETTY_CASH_REQUIRED','El turno corresponde a una caja menor.');await assertInitializedAccount(tx,account!);
   if(await cashShiftOf(tx,accountId))throw new DomainError(409,'SHIFT_ALREADY_OPEN','La caja ya tiene un turno abierto. Vendé en ese turno o pedí que lo cierren.');
   // RF-CAJ-05: esperado = saldo de la caja (fondo que dejó el turno anterior + movimientos auditados entre turnos).
   // Quien abre, incluida la vendedora, siempre puede abrir registrando la diferencia con motivo: no se bloquea.
   const expected=await accountBalance(tx,accountId),difference=openingCash.minus(expected);
   // Si el saldo cambió desde que se mostró (p. ej. una devolución de administración), no se registra una diferencia que quien abre no vio.
   // D-27: se abre con el último conteo que declaró esta persona desde el turno anterior; así todo conteo que vio el esperado queda auditado.
   // Se comprueba ANTES de mirar el esperado: sin conteo declarado la respuesta es siempre la misma, y no sirve para adivinar el saldo.
   const lastShift=await tx.shift.findFirst({where:{accountId},orderBy:{id:'desc'},select:{id:true}});
   const declared=await tx.auditEvent.findFirst({where:{action:'cash.shift.opening_count_declared',entity:'Account',entityId:String(accountId),actorId:ctx.actor.id},orderBy:{id:'desc'},select:{changes:true}});
   const count=declared?.changes as {openingCash?:string;expectedOpeningCash?:string;afterShiftId?:string|null}|null|undefined;
   const sameWindow=count?.afterShiftId===(lastShift?String(lastShift.id):null);
   if(!sameWindow||count?.openingCash===undefined||count.expectedOpeningCash===undefined||!new Prisma.Decimal(count.openingCash).eq(openingCash))throw new DomainError(409,'OPENING_COUNT_NOT_DECLARED','Primero cargá lo contado y mirá la diferencia; después abrí el turno con ese conteo.');
   // El esperado que se registra es el que el servidor le mostró en ese conteo, y tiene que seguir siendo el saldo actual.
   if(!seenExpected.eq(count.expectedOpeningCash)||!expected.eq(count.expectedOpeningCash))throw new DomainError(409,'OPENING_EXPECTED_CHANGED','El efectivo esperado cambió mientras contabas. Volvé a contar.');
   const reason=validReason(input.openingDifferenceReason,!difference.isZero());
   const shift=await tx.shift.create({data:{accountId,userId:ctx.actor.id,openedAt:new Date(),openingCash,expectedOpeningCash:expected,openingDifferenceReason:difference.isZero()?null:reason}});
   if(!difference.isZero()){
    // El movimiento va sin turno: openingCash ya es lo contado y el esperado del turno no debe contarlo dos veces.
    const adjustment=await tx.cashAdjustment.create({data:{accountId,shiftId:shift.id,authorId:ctx.actor.id,amount:difference,reason:reason!}});
    await tx.accountMovement.create({data:{accountId,shiftId:null,amount:difference,postedAt:new Date(),originKey:ctx.operationKey+':opening-difference',adjustmentId:adjustment.id,authorId:ctx.actor.id}});
    const previous=await tx.shift.findFirst({where:{accountId,status:'CONFIRMED',id:{lt:shift.id}},orderBy:{id:'desc'},select:{id:true,closedById:true,userId:true}});
    await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'cash.shift.opening_difference',entity:'Shift',entityId:String(shift.id),reason,changes:{expectedOpeningCash:decimalString(expected),openingCash:decimalString(openingCash),difference:decimalString(difference),previousShiftId:previous?String(previous.id):null,previousClosedById:previous?String(previous.closedById??previous.userId):null}}});
   }
   await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'cash.shift.opened',entity:'Shift',entityId:String(shift.id),changes:{expectedOpeningCash:decimalString(expected),openingCash:decimalString(openingCash)}}});return{shift:await shiftDto(tx,shift)};
  });},
  // M-14 / RT-29: en cierre no entra ni sale efectivo, así el esperado no cambia mientras se cuenta.
  startClosing:async(id,input,actor)=>runOperation(db,actor,'shift.closing.start',input.idempotencyKey,{id:String(id),...input},async(tx,ctx)=>{
   const before=await tx.shift.findUnique({where:{id}});if(!before)throw new DomainError(404,'SHIFT_NOT_FOUND','Turno no encontrado.');
   await lockAccounts(tx,[before.accountId]);await tx.$queryRaw`SELECT id FROM Shift WHERE id=${id} FOR UPDATE`;const shift=await tx.shift.findUniqueOrThrow({where:{id}});
   if(shift.status==='CONFIRMED')throw new DomainError(409,'SHIFT_CLOSED','El turno ya está confirmado.');
   if(shift.status==='CLOSING')throw new DomainError(409,'SHIFT_ALREADY_CLOSING','La caja ya está en cierre.');
   const updated=await tx.shift.update({where:{id},data:{status:'CLOSING',closingStartedAt:new Date(),closingStartedById:ctx.actor.id}});
   await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'cash.shift.closing_started',entity:'Shift',entityId:String(id),changes:{expectedCash:decimalString(await expectedFor(tx,updated))}}});
   return{shift:await shiftDto(tx,updated)};
  }),
  cancelClosing:async(id,input,actor)=>runOperation(db,actor,'shift.closing.cancel',input.idempotencyKey,{id:String(id),...input},async(tx,ctx)=>{
   const before=await tx.shift.findUnique({where:{id}});if(!before)throw new DomainError(404,'SHIFT_NOT_FOUND','Turno no encontrado.');
   await lockAccounts(tx,[before.accountId]);await tx.$queryRaw`SELECT id FROM Shift WHERE id=${id} FOR UPDATE`;const shift=await tx.shift.findUniqueOrThrow({where:{id}});
   assertClosingActor(shift,ctx.actor);
   const updated=await tx.shift.update({where:{id},data:{status:'OPEN',closingStartedAt:null,closingStartedById:null}});
   await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'cash.shift.closing_cancelled',entity:'Shift',entityId:String(id),changes:{closingStartedById:String(shift.closingStartedById),closingStartedAt:shift.closingStartedAt?.toISOString()??null}}});
   return{shift:await shiftDto(tx,updated)};
  }),
  closeShift:async(id,input,actor)=>{const counted=money(input.countedCash,{nonnegative:true}),retained=money(input.retainedCash,{nonnegative:true});if(retained.gt(counted))throw new DomainError(400,'INVALID_RETAINED_CASH','El fondo retenido no puede superar el efectivo contado.');const target=input.transferToAccountId?requireId(input.transferToAccountId):null;
   return runOperation(db,actor,'shift.close',input.idempotencyKey,{id:String(id),...input},async(tx,ctx)=>{
    const before=await tx.shift.findUnique({where:{id}});if(!before)throw new DomainError(404,'SHIFT_NOT_FOUND','Turno no encontrado.');
    // F3.8 (decisión 1; S-2 de `seguridad`): las sesiones se revocan ANTES de bloquear las cuentas. Revocar actualiza
    // Session.revokedAt, que está en el índice de la FK Session.userId, e InnoDB toma un bloqueo compartido sobre el User de
    // cada vendedora. Una venta bloquea primero su User y después la cuenta: con este orden (User antes que Account) no hay
    // deadlock. Todo está en la misma transacción: si el cierre falla, no se revoca nada.
    const closedAt=new Date();
    const firstPass=await revokeSessionsOnCashClose(tx,[before.userId,...(before.closingStartedById!==null?[before.closingStartedById]:[]),ctx.actor.id],closedAt);
    const accounts=await lockAccounts(tx,[before.accountId,...(target?[target]:[])]);await tx.$queryRaw`SELECT id FROM Shift WHERE id=${id} FOR UPDATE`;const shift=await tx.shift.findUniqueOrThrow({where:{id}});
    if(shift.status==='CONFIRMED')throw new DomainError(409,'SHIFT_CLOSED','El turno ya está confirmado.');
    // D-3: cierra quien termina el turno (queda registrado); confirma quien empezó a contar o administración.
    assertClosingActor(shift,ctx.actor);
    const expected=await expectedFor(tx,shift);const difference=counted.minus(expected);const transferAmount=counted.minus(retained);
    const reason=validReason(input.reason,!difference.isZero());
    if(!difference.isZero()&&!manager(ctx.actor)&&!sellerDifferences)throw new DomainError(403,'DIFFERENCE_ADMIN_REQUIRED','Administración debe registrar esta diferencia.');
    if(transferAmount.gt(0)){assertManager(ctx.actor);if(!target)throw new DomainError(400,'TRANSFER_DESTINATION_REQUIRED','Elegí caja mayor para el retiro solicitado.');const dest=accounts.find(a=>a.id===target);if(dest?.kind!=='MAIN_CASH'||dest.id===shift.accountId)throw new DomainError(400,'MAIN_CASH_REQUIRED','El retiro del cierre debe ir a caja mayor.');}
    else if(target)throw new DomainError(400,'UNEXPECTED_DESTINATION','No hay importe de retiro para esa cuenta.');
    if(!difference.isZero()){
      const adjustment=await tx.cashAdjustment.create({data:{accountId:shift.accountId,shiftId:id,authorId:ctx.actor.id,amount:difference,reason:reason!}});
      await tx.accountMovement.create({data:{accountId:shift.accountId,shiftId:id,amount:difference,postedAt:new Date(),originKey:ctx.operationKey+':difference',adjustmentId:adjustment.id,authorId:ctx.actor.id}});
    }
    if(transferAmount.gt(0))await createTransfer(tx,accounts.find(a=>a.id===shift.accountId)!,accounts.find(a=>a.id===target)!,transferAmount,ctx,reason??'Retiro manual al cierre',id,null,'close-transfer');
    const closed=await tx.shift.update({where:{id},data:{status:'CONFIRMED',closedAt:new Date(),closedById:ctx.actor.id,expectedCash:expected,countedCash:counted,retainedCash:retained}});
    await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'cash.shift.closed',entity:'Shift',entityId:String(id),reason,changes:{expectedCash:decimalString(expected),countedCash:decimalString(counted),retainedCash:decimalString(retained),difference:decimalString(difference)}}});
    // F3.8 (decisión 1, D-26): un reintento con la misma clave devuelve el resultado guardado (runOperation) y no vuelve a
    // revocar.
    // Segunda pasada, con el turno ya bloqueado (`seguridad`, M-3): solo los usuarios que la primera ya bloqueó y solo
    // sesiones creadas hasta la primera pasada; así no pide ningún bloqueo de User nuevo con las cuentas tomadas. Es una
    // red de seguridad: lo normal es que no encuentre nada. Si entre las dos pasadas cambió quien empezó el cierre y no es
    // Vendedor, su sesión no se cierra acá (caso muy raro; la cierra el próximo cierre o el vencimiento).
    await revokeSessionsOnCashClose(tx,[shift.userId,...(shift.closingStartedById!==null?[shift.closingStartedById]:[]),ctx.actor.id,...firstPass.lockedUserIds],closedAt,{createdUpTo:closedAt,lockedUserIds:firstPass.lockedUserIds});
    return{shift:await shiftDto(tx,closed)};
   });
  },
  transfer:async(input,actor)=>{const fromId=requireId(input.fromAccountId),toId=requireId(input.toAccountId),amount=money(input.amount,{positive:true}),reason=validReason(input.reason)!;return runOperation(db,actor,'account.transfer',input.idempotencyKey,input,async(tx,ctx)=>{
   assertManager(ctx.actor);const accounts=await lockAccounts(tx,[fromId,toId]);if(fromId===toId)throw new DomainError(400,'INVALID_TRANSFER_ACCOUNTS','Las cuentas deben ser distintas.');
   const from=accounts.find(a=>a.id===fromId)!,to=accounts.find(a=>a.id===toId)!;
   const petty=accounts.filter(a=>a.kind==='PETTY_CASH').sort((a,b)=>a.id<b.id?-1:1);const shifts=new Map<string,Shift|null>();for(const account of petty)shifts.set(String(account.id),await openShiftForAccount(tx,account.id));
   const fromShift=shifts.get(String(fromId))??null,toShift=shifts.get(String(toId))??null;
   if(input.shiftId&&String(fromShift?.id)!==input.shiftId)throw new DomainError(409,'SHIFT_ACCOUNT_MISMATCH','El turno no corresponde a la caja de origen.');
   return{transfer:await createTransfer(tx,from,to,amount,ctx,reason,fromShift?.id??null,toShift?.id??null)};
  });},
  adjustment:async(id,input,actor)=>{const amount=money(input.amount),reason=validReason(input.reason)!;if(amount.isZero())throw new DomainError(400,'ZERO_ADJUSTMENT','El ajuste debe ser distinto de cero.');return runOperation(db,actor,'shift.adjust',input.idempotencyKey,{id:String(id),...input},async(tx,ctx)=>{
   assertManager(ctx.actor);const before=await tx.shift.findUnique({where:{id}});if(!before)throw new DomainError(404,'SHIFT_NOT_FOUND','Turno no encontrado.');await lockAccounts(tx,[before.accountId]);await tx.$queryRaw`SELECT id FROM Shift WHERE id=${id} FOR UPDATE`;const shift=await tx.shift.findUniqueOrThrow({where:{id}});if(shift.status==='CONFIRMED')throw new DomainError(409,'SHIFT_CLOSED','El turno ya está confirmado.');assertCashMovementAllowed(shift);if((await accountBalance(tx,shift.accountId)).plus(amount).lt(0))throw new DomainError(409,'NEGATIVE_CASH','El ajuste dejaría efectivo negativo.');const adjustment=await tx.cashAdjustment.create({data:{accountId:shift.accountId,shiftId:id,authorId:ctx.actor.id,amount,reason}});await tx.accountMovement.create({data:{accountId:shift.accountId,shiftId:id,amount,postedAt:new Date(),originKey:ctx.operationKey+':adjustment',adjustmentId:adjustment.id,authorId:ctx.actor.id}});await tx.auditEvent.create({data:{actorId:ctx.actor.id,action:'cash.adjustment',entity:'CashAdjustment',entityId:String(adjustment.id),reason,changes:{amount:decimalString(amount)}}});return{shift:await shiftDto(tx,shift)};
  });},
 };
}
