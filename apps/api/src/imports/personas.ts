import { createHash } from 'node:crypto';
import type { PrismaClient, Prisma } from '@prisma/client';
import { normalizeDocumentKey } from './document-key.js';

export const APPROVED_SOURCE_CHECKSUM = '6b777633d2eeb0818ca0aa05e799083207e330e69d661cbc607c89215b16c3b2';
export const PERSON_IMPORT_BATCH = 'loguisoft-personas-approved-v1';
const approvedSurvivors = new Set([180976, 191224, 187400, 174244, 171187]);
const omittedAccessFields = new Set(['Contraseña', 'Email', 'UsuarioID', 'PermisoID', 'PermisoNombre']);
export type SourcePerson = Record<string, unknown> & { PersonaID: number; NombreCompleto: string; TipoPersonaID: number; };
export interface ParsedPerson { source: SourcePerson; rowNumber: number; blockNumber: number; }
export interface PreparedPerson extends ParsedPerson { selectedSourceId: number; excluded: boolean; }
export interface PersonImportSummary {
  sourceRows: number; people: number; customers: number; suppliers: number; both: number;
  excludedRows: number; aliases: number; blocks: number[]; migratedBalances: false; createdAccessUsers: 0;
  /** F3.1 (M2 de `seguridad`): grupos de documentos repetidos después de normalizar. Solo la cantidad; con más de 0, aplicar falla (índice único). */
  repeatedDocumentGroups: number;
}
const normalizeName = (s: string) => s.normalize('NFKC').toLocaleLowerCase('es').trim().replace(/\s+/g, ' ');
const nullable = (v: unknown): string | null => typeof v === 'string' && v.trim() ? v.trim() : null;

/** Decode adjacent JSON arrays without eval or accepting trailing text. */
export function parsePersonBlocks(text: string): ParsedPerson[] {
  if (Buffer.byteLength(text, 'utf8') > 10 * 1024 * 1024) throw new Error('Person file exceeds 10 MiB.');
  const result: ParsedPerson[] = [];
  let offset = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let blockNumber = 0;
  while (offset < text.length) {
    while (offset < text.length && /\s/u.test(text[offset]!)) offset++;
    if (offset === text.length) break;
    if (text[offset] !== '[') throw new Error('Expected a JSON array; unexpected content after/before a block.');
    const start = offset; let depth = 0; let quoted = false; let escaped = false;
    for (; offset < text.length; offset++) {
      const c = text[offset]!;
      if (quoted) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === '"') quoted = false; continue; }
      if (c === '"') quoted = true;
      else if (c === '[' || c === '{') depth++;
      else if (c === ']' || c === '}') { depth--; if (depth === 0) { offset++; break; } }
    }
    if (depth !== 0 || quoted) throw new Error('Incomplete JSON block.');
    let block: unknown;
    try { block = JSON.parse(text.slice(start, offset)); } catch { throw new Error('Invalid JSON block.'); }
    if (!Array.isArray(block)) throw new Error('Person blocks must be arrays.');
    if (++blockNumber > 16) throw new Error('Too many JSON blocks.');
    for (const value of block) {
      if (result.length >= 10000) throw new Error('Too many person rows.');
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Each person must be a JSON object.');
      const source = value as SourcePerson;
      if (!Number.isSafeInteger(source.PersonaID) || source.PersonaID <= 0) throw new Error('Each person must have a positive safe integer PersonaID.');
      if (typeof source.NombreCompleto !== 'string' || !source.NombreCompleto.trim() || source.NombreCompleto.trim().length > 191) throw new Error('Person name missing or too long.');
      if (![2, 3, 4].includes(source.TipoPersonaID)) throw new Error('Unsupported person role.');
      result.push({ source, rowNumber: result.length + 1, blockNumber });
    }
  }
  if (!result.length) throw new Error('Person file contains no records.');
  if (new Set(result.map(r => r.source.PersonaID)).size !== result.length) throw new Error('Duplicate source IDs: review source before importing.');
  return result;
}

/** Apply only the five user-selected duplicate survivors; last position is not a rule. */
export function selectApprovedPersonRows(parsed: ParsedPerson[]): PreparedPerson[] {
  const groups = new Map<string, ParsedPerson[]>();
  for (const row of parsed) { const name = normalizeName(row.source.NombreCompleto); const group = groups.get(name) ?? []; group.push(row); groups.set(name, group); }
  const selected = new Map<number, number>(); let duplicateGroups = 0;
  for (const group of groups.values()) {
    if (group.length === 1) { selected.set(group[0]!.source.PersonaID, group[0]!.source.PersonaID); continue; }
    duplicateGroups++;
    const survivors = group.filter(r => approvedSurvivors.has(r.source.PersonaID));
    if (group.length !== 2 || survivors.length !== 1) throw new Error('Duplicate selection differs from approved decisions.');
    for (const row of group) selected.set(row.source.PersonaID, survivors[0]!.source.PersonaID);
  }
  if (duplicateGroups !== 5 || [...approvedSurvivors].some(id => selected.get(id) !== id)) throw new Error('Approved duplicate survivors not found.');
  const rows = parsed.map(row => ({ ...row, selectedSourceId: selected.get(row.source.PersonaID)!, excluded: selected.get(row.source.PersonaID) !== row.source.PersonaID }));
  return rows;
}

/**
 * F3.1 (M2 de `seguridad`): cuántos grupos de documentos quedan repetidos después de normalizar, con la misma regla que
 * el importador (`'0'` es sin documento). Solo la cantidad: nunca devuelve los documentos.
 */
export function repeatedDocumentGroups(documents: unknown[]): number {
  const counts = new Map<string, number>();
  for (const value of documents) { const key = value === '0' ? null : normalizeDocumentKey(nullable(value)); if (key) counts.set(key, (counts.get(key) ?? 0) + 1); }
  return [...counts.values()].filter(n => n > 1).length;
}

export function prepareApprovedPersons(text: string): { checksum: string; rows: PreparedPerson[]; summary: PersonImportSummary } {
  const checksum = createHash('sha256').update(text, 'utf8').digest('hex');
  if (checksum !== APPROVED_SOURCE_CHECKSUM) throw new Error('This file does not match the reviewed and approved source. Review a new file before importing.');
  const parsed = parsePersonBlocks(text);
  const rows = selectApprovedPersonRows(parsed);
  const kept = rows.filter(r => !r.excluded);
  const blocks = Array.from({ length: Math.max(...rows.map(r => r.blockNumber)) }, (_, i) => rows.filter(r => r.blockNumber === i + 1).length);
  const summary: PersonImportSummary = { sourceRows: rows.length, people: kept.length, customers: kept.filter(r => [2,4].includes(r.source.TipoPersonaID)).length, suppliers: kept.filter(r => [3,4].includes(r.source.TipoPersonaID)).length, both: kept.filter(r => r.source.TipoPersonaID === 4).length, excludedRows: rows.length - kept.length, aliases: rows.length - kept.length, blocks, migratedBalances: false, createdAccessUsers: 0, repeatedDocumentGroups: 0 };
  summary.repeatedDocumentGroups = repeatedDocumentGroups(kept.map(r => r.source.NroTipoDocumento));
  if (JSON.stringify(blocks) !== '[100,100,90]' || summary.people !== 285 || summary.customers !== 232 || summary.suppliers !== 139 || summary.both !== 86) throw new Error('Approved reconciliation counts differ.');
  return { checksum, rows, summary };
}

export async function importApprovedPersons(db: PrismaClient, text: string): Promise<{ applied: boolean; summary: PersonImportSummary }> {
  return applyPreparedPersons(db, prepareApprovedPersons(text));
}
/** La parte de base de datos de la importación (F3.8: separada para probar la reimportación con un plan ficticio). */
export async function applyPreparedPersons(db: PrismaClient, plan: ReturnType<typeof prepareApprovedPersons>): Promise<{ applied: boolean; summary: PersonImportSummary }> {
  return db.$transaction(async tx => {
    // Native upsert serializes simultaneous first imports instead of racing Prisma's emulation.
    await tx.$executeRaw`INSERT INTO PersonImportBatch (id, checksum, sourceSystem) VALUES (${PERSON_IMPORT_BATCH}, ${plan.checksum}, 'Loguisoft') ON DUPLICATE KEY UPDATE id = id`;
    await tx.$queryRaw`SELECT id FROM PersonImportBatch WHERE id = ${PERSON_IMPORT_BATCH} FOR UPDATE`;
    const batch = await tx.personImportBatch.findUniqueOrThrow({ where: { id: PERSON_IMPORT_BATCH } });
    if (batch.checksum !== plan.checksum) throw new Error('Another source was registered for this approved import.');
    if (batch.status === 'APPLIED') return { applied: false, summary: plan.summary };
    if (await tx.externalPersonReference.count({ where: { sourceSystem: 'Loguisoft' } })) throw new Error('Existing Loguisoft references require manual reconciliation.');
    const targetIds = new Map<number, bigint>();
    for (const row of plan.rows.filter(r => !r.excluded)) {
      const r = row.source;
      const person = await tx.person.create({ data: {
        name: r.NombreCompleto.trim(), tradeName: nullable(r.NombreFantasia),
        document: r.NroTipoDocumento === '0' ? null : nullable(r.NroTipoDocumento),
        documentKey: r.NroTipoDocumento === '0' ? null : normalizeDocumentKey(nullable(r.NroTipoDocumento)),
        documentTypeSource: r.TipoDocumentoID == null ? null : String(r.TipoDocumentoID),
        phone: nullable(r.Telefono), email: nullable(r.CorreoElectronico), address: nullable(r.DireccionReal),
        locality: r.LocalidadID === 0 || r.LocalidadNombre === 'SIN LOCALIDAD' ? null : nullable(r.LocalidadNombre),
        zone: null, notes: nullable(r.Observacion), taxStatusSource: nullable(r.TipoContribuyenteNombre),
        grossIncomeRegistration: nullable(r.IngresosBrutos), active: true,
        ...([2,4].includes(r.TipoPersonaID) ? { customer_person: { create: { creditEnabled: true, priceListId: null } } } : {}),
        ...([3,4].includes(r.TipoPersonaID) ? { supplier_person: { create: { active: true } } } : {}),
      }, select: { id: true } });
      targetIds.set(r.PersonaID, person.id);
    }
    for (const row of plan.rows) {
      const raw = Object.fromEntries(Object.entries(row.source).filter(([key]) => !omittedAccessFields.has(key))) as Prisma.InputJsonObject;
      await tx.personImportRow.create({ data: { batchId: PERSON_IMPORT_BATCH, rowNumber: row.rowNumber, blockNumber: row.blockNumber, sourceId: String(row.source.PersonaID), selectedSourceId: String(row.selectedSourceId), excluded: row.excluded, raw } });
      await tx.externalPersonReference.create({ data: { sourceSystem: 'Loguisoft', sourceId: String(row.source.PersonaID), personId: targetIds.get(row.selectedSourceId)!, batchId: PERSON_IMPORT_BATCH, alias: row.excluded } });
    }
    await tx.personImportBatch.update({ where: { id: PERSON_IMPORT_BATCH }, data: { status: 'APPLIED', appliedAt: new Date(), report: plan.summary as unknown as Prisma.InputJsonObject } });
    return { applied: true, summary: plan.summary };
  }, { maxWait: 10000, timeout: 120000 });
}
