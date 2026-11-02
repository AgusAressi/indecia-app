import type {PrismaClient} from '@prisma/client';
import {prismaDocuments} from './documents.js';
import {prismaExpenses} from './expenses.js';
import {prismaReceipts} from './receipts.js';
import {prismaPayments} from './payments.js';
export function prismaProcurementStore(db:PrismaClient){return{...prismaDocuments(db),...prismaExpenses(db),...prismaReceipts(db),...prismaPayments(db)};}
export type ProcurementStore=ReturnType<typeof prismaProcurementStore>;
