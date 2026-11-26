import { Prisma, type PrismaClient } from '@prisma/client';
import { businessDate } from '../commerce/calculation.js';
import { dateStatus } from './expiry.js';
import { nearDaysBySku } from './stock.js';

// F2.4 · Revisión diaria (RF-VTO-06, `04` M-02 en su parte de tanda 1, `06` 2.2; D-15, D-114, D-115).
// Una tarea por día con los lotes que entran en "vence pronto" (y los vencidos que nunca se avisaron, D-114). Cada lote
// se avisa una sola vez (TaskLot único por lote y origen), así que una revisión que no corrió un día se recupera sola en
// la siguiente. Corre dentro del proceso de Node con un chequeo cada 15 minutos (D-115). Lo que hace el sistema queda en
// ScheduledRun (no en AuditEvent, que exige un usuario; D-114).

export const DAILY_REVIEW_JOB = 'DAILY_REVIEW';
export const REVIEW_HOUR = 6;
export const CHECK_INTERVAL_MS = 15 * 60_000;
/** D-115: una ejecución en RUNNING por más de esto se considera caída y se puede volver a correr. */
export const STALE_RUNNING_MS = 15 * 60_000;

type Db = PrismaClient | Prisma.TransactionClient;
export interface LastRun { result: string; startedAt: Date }

/** Hora (0 a 23) en el local (Córdoba), para el instante dado. */
export function localHour(now: Date): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Argentina/Cordoba', hour: '2-digit', hourCycle: 'h23' }).format(now));
}

/**
 * D-115: corre si ya pasaron las 6:00 del local y no hay una ejecución OK de hoy. Una RUNNING de menos de 15 minutos
 * se respeta (otra la está haciendo); una más vieja se considera caída. Con `force` (botón "Reintentar") no espera a las 6.
 */
export function shouldRun(now: Date, last: LastRun | null, force = false): boolean {
  if (!force && localHour(now) < REVIEW_HOUR) return false;
  if (!last) return true;
  if (last.result === 'OK') return false;
  if (last.result === 'RUNNING') return now.getTime() - last.startedAt.getTime() >= STALE_RUNNING_MS;
  return true; // FAILED
}

export interface LotToReview { lotId: bigint; expiresOn: string | null; nearDays: number | null; balancePositive: boolean; alreadyNotified: boolean }
/** Qué lotes avisar hoy: con saldo, con fecha, no avisados antes, y en "vence pronto" o vencidos (D-114). */
export function pickLotsToNotify(lots: LotToReview[], today: string): { lotId: bigint; dateStatus: 'NEAR' | 'EXPIRED' }[] {
  const picked: { lotId: bigint; dateStatus: 'NEAR' | 'EXPIRED' }[] = [];
  for (const lot of lots) {
    // D-119: un producto "no vence" (sin umbral) no avisa, aunque el lote tenga una fecha ya pasada.
    if (!lot.balancePositive || lot.alreadyNotified || lot.expiresOn === null || lot.nearDays === null) continue;
    const status = dateStatus(lot.expiresOn, today, lot.nearDays);
    if (status === 'NEAR' || status === 'EXPIRED') picked.push({ lotId: lot.lotId, dateStatus: status });
  }
  return picked;
}

export function expiryTaskTitle(count: number): string {
  return `Revisar ${count} ${count === 1 ? 'lote' : 'lotes'} por vencer`;
}

const dateOf = (day: string) => new Date(`${day}T00:00:00.000Z`);

/**
 * Toma la ejecución del día (la crea o la retoma si falló o quedó caída). false si no le toca a este proceso.
 * Primero intenta crearla (la clave única job + runDate decide quién gana); solo si ya existe, bloquea esa fila y decide.
 * Así no hay bloqueos sobre una fila que todavía no existe, que con dos procesos a la vez terminaban en deadlock (1213).
 * F3.8: `job` permite que otra tarea diaria (la purga de retención) use la misma mecánica con su propia fila.
 */
export async function claimRun(db: PrismaClient, today: string, now: Date, force: boolean, job: string = DAILY_REVIEW_JOB): Promise<boolean> {
  if (!shouldRun(now, null, force)) return false;
  try {
    await db.scheduledRun.create({ data: { job, runDate: dateOf(today), startedAt: now, result: 'RUNNING' } });
    return true;
  } catch (error) {
    if ((error as { code?: string }).code !== 'P2002') throw error;
  }
  try {
    return await db.$transaction(async tx => {
      const rows = await tx.$queryRaw<{ id: bigint }[]>`SELECT id FROM ScheduledRun WHERE job=${job} AND runDate=${dateOf(today)} FOR UPDATE`;
      if (!rows[0]) return false;
      const current = await tx.scheduledRun.findUniqueOrThrow({ where: { id: rows[0].id } });
      if (!shouldRun(now, current, force)) return false;
      await tx.scheduledRun.update({ where: { id: current.id }, data: { result: 'RUNNING', startedAt: now, finishedAt: null, detail: Prisma.JsonNull } });
      return true;
    });
  } catch (error) {
    // Otro proceso la está tomando en el mismo instante: le toca a él.
    if (['P2002', 'P2034'].includes(String((error as { code?: string }).code))) return false;
    throw error;
  }
}

/** La revisión en sí, en una sola transacción: la tarea del día y sus lotes. */
const LOT_LIMIT = 5000;
async function reviewLots(db: PrismaClient, today: string): Promise<{ lots: number; near: number; expired: number; taskId: string | null; truncated: boolean }> {
  return db.$transaction(async tx => {
    // Los que vencen antes primero, por si se llega al tope (`seguridad`): así nunca queda afuera uno más urgente.
    // Los ya avisados se excluyen en la consulta, así no ocupan el tope (`revisor`).
    const lots = await tx.lot.findMany({ where: { actionState: 'ACTIVE', expiresOn: { not: null }, taskLot_lot: { none: { origin: 'EXPIRY' } } }, orderBy: [{ expiresOn: 'asc' }, { id: 'asc' }], select: { id: true, skuId: true, expiresOn: true, taskLot_lot: { where: { origin: 'EXPIRY' }, select: { id: true } } }, take: LOT_LIMIT });
    const truncated = lots.length === LOT_LIMIT;
    if (!lots.length) return { lots: 0, near: 0, expired: 0, taskId: null, truncated };
    const sums = await tx.stockMovement.groupBy({ by: ['lotId'], where: { lotId: { in: lots.map(lot => lot.id) } }, _sum: { quantity: true } });
    const balance = new Map(sums.map(row => [String(row.lotId), new Prisma.Decimal((row._sum.quantity ?? 0).toString())]));
    const nearDays = await nearDaysBySku(tx, [...new Set(lots.map(lot => lot.skuId))]);
    const picked = pickLotsToNotify(lots.map(lot => ({ lotId: lot.id, expiresOn: lot.expiresOn!.toISOString().slice(0, 10), nearDays: nearDays.get(String(lot.skuId)) ?? null,
      balancePositive: (balance.get(String(lot.id)) ?? new Prisma.Decimal(0)).gt(0), alreadyNotified: lot.taskLot_lot.length > 0 })), today);
    if (!picked.length) return { lots: 0, near: 0, expired: 0, taskId: null, truncated };
    // La tarea del día; si ya la marcaron hecha (una ejecución retomada más tarde), los lotes nuevos van en otra tarea, así
    // no quedan escondidos en una hecha (`revisor`). La clave de la primera es `EXPIRY:{día}`; las siguientes, con sufijo.
    const dedupeKey = `EXPIRY:${today}`;
    const existing = await tx.task.findMany({ where: { origin: 'EXPIRY', kind: 'AUTOMATIC', taskDate: dateOf(today) }, orderBy: { id: 'asc' }, select: { id: true, status: true } });
    const open = existing.find(task => task.status === 'PENDING');
    const task = open ?? await tx.task.create({ data: { title: expiryTaskTitle(picked.length), kind: 'AUTOMATIC', origin: 'EXPIRY', taskDate: dateOf(today), dedupeKey: existing.length ? `${dedupeKey}:${existing.length + 1}` : dedupeKey } });
    await tx.taskLot.createMany({ data: picked.map(lot => ({ taskId: task.id, lotId: lot.lotId, origin: 'EXPIRY', dateStatus: lot.dateStatus })), skipDuplicates: true });
    const count = await tx.taskLot.count({ where: { taskId: task.id } });
    await tx.task.update({ where: { id: task.id }, data: { title: expiryTaskTitle(count) } });
    return { lots: picked.length, near: picked.filter(lot => lot.dateStatus === 'NEAR').length, expired: picked.filter(lot => lot.dateStatus === 'EXPIRED').length, taskId: String(task.id), truncated };
  }, { timeout: 60_000 });
}

/** Corre la revisión del día si le toca (D-115). Devuelve qué pasó; nunca tira: un error queda como FAILED. */
export async function runDailyReview(db: PrismaClient, now = new Date(), force = false): Promise<{ ran: boolean; result?: 'OK' | 'FAILED'; detail?: unknown }> {
  const today = businessDate(now);
  if (!await claimRun(db, today, now, force)) return { ran: false };
  try {
    const detail = await reviewLots(db, today);
    await db.scheduledRun.update({ where: { job_runDate: { job: DAILY_REVIEW_JOB, runDate: dateOf(today) } }, data: { result: 'OK', finishedAt: new Date(), detail } });
    return { ran: true, result: 'OK', detail };
  } catch (error) {
    // Solo el código del error, nunca datos (N1/N2).
    const code = String((error as { code?: unknown }).code ?? (error as Error).name ?? 'ERROR').slice(0, 40);
    await db.scheduledRun.update({ where: { job_runDate: { job: DAILY_REVIEW_JOB, runDate: dateOf(today) } }, data: { result: 'FAILED', finishedAt: new Date(), detail: { error: code } } }).catch(() => undefined);
    return { ran: true, result: 'FAILED', detail: { error: code } };
  }
}

/** Última ejecución (la de hoy o la más reciente), para el aviso del inicio. */
export async function lastDailyReview(db: Db): Promise<{ runDate: string; result: string; startedAt: string; finishedAt: string | null; stale: boolean } | null> {
  const row = await db.scheduledRun.findFirst({ where: { job: DAILY_REVIEW_JOB }, orderBy: { runDate: 'desc' } });
  if (!row) return null;
  return { runDate: row.runDate.toISOString().slice(0, 10), result: row.result, startedAt: row.startedAt.toISOString(), finishedAt: row.finishedAt?.toISOString() ?? null,
    stale: row.result === 'RUNNING' && Date.now() - row.startedAt.getTime() >= STALE_RUNNING_MS };
}

/**
 * D-115: chequeo cada 15 minutos (`setInterval` con `unref`, no frena el apagado). El primer chequeo es inmediato, así
 * que también cubre el arranque. `clock` se inyecta en los tests (reloj simulado).
 */
export function dailyReviewScheduler(db: PrismaClient, onFailure: (error: unknown) => void, clock: () => Date = () => new Date(), intervalMs = CHECK_INTERVAL_MS, run: typeof runDailyReview = runDailyReview) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let busy = false;
  async function tick() {
    if (busy) return { ran: false };
    busy = true;
    try {
      const result = await run(db, clock());
      if (result.result === 'FAILED') onFailure(result.detail);
      return result;
    // Solo el código del error en el log, nunca el objeto entero (`seguridad`; como app.ts).
    } catch (error) { onFailure({ error: String((error as { code?: unknown }).code ?? (error as Error)?.name ?? 'ERROR').slice(0, 40) }); return { ran: false }; }
    finally { busy = false; }
  }
  return {
    tick,
    start() { if (!timer) { timer = setInterval(() => { void tick(); }, intervalMs); timer.unref(); void tick(); } },
    stop() { if (timer) { clearInterval(timer); timer = null; } },
  };
}
