import {Prisma} from '@prisma/client';
import {DomainError} from '../treasury/money.js';
export function dateOnly(value:string):Date {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-01-01'||value>'9999-12-31')throw new DomainError(400,'INVALID_DATE','Ingresá una fecha válida.');
 const d=new Date(value+'T00:00:00.000Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)throw new DomainError(400,'INVALID_DATE','Ingresá una fecha válida.');return d;
}
export const day=(value:Date)=>value.toISOString().slice(0,10);
export const cents=(value:Prisma.Decimal)=>value.toFixed(2);
export const fail=(status:number,code:string,message:string):never=>{throw new DomainError(status,code,message);};
