import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBulkProductIdentities, prepareUnitClassification, planUnitClassification, type ClassificationReference } from '../src/imports/product-units.js';
const refs = (units: ClassificationReference['sku']['unit'][] = ['PENDING','PENDING','PENDING']): ClassificationReference[] => units.map((unit,index) => ({ sourceId: String(index+1), sku: { id: BigInt(index+10), code: String(100+index), unit } }));
const bulk = [{ sourceId: '2', code: '101' }];
const expected = { catalogProducts: 3, bulkProducts: 1 };
test('bulk parser reads only identity, rejects malformed/duplicate IDs and never trusts unit flags', () => {
  const rows = parseBulkProductIdentities(JSON.stringify([{ ProductoID: 2, Codigo: 101, PrecioPorKilos: false, Saldo: 999, PrecioVenta1: 999, CodigoBarra: 'ignored' }]));
  assert.deepEqual(rows,bulk);
  assert.throws(()=>parseBulkProductIdentities('[{"ProductoID":1,"Codigo":1},{"ProductoID":1,"Codigo":2}]'),/DUPLICATE/);
  assert.throws(()=>parseBulkProductIdentities('[{"ProductoID":1,"Codigo":1},{"ProductoID":2,"Codigo":1}]'),/DUPLICATE/);
  assert.throws(()=>parseBulkProductIdentities('[{"ProductoID":0,"Codigo":1}]'),/INVALID/);
  assert.throws(()=>parseBulkProductIdentities('[] trailing'),/INVALID_SOURCE_JSON/);
  assert.throws(()=>prepareUnitClassification('[{"ProductoID":2,"Codigo":101}]'),/SOURCE_NOT_APPROVED/);
});
test('classification matches IDs and codes, bulk becomes KG, complement UNIT, targets sorted by SKU identity', () => {
  const plan = planUnitClassification(bulk,refs().reverse(),expected);
  assert.deepEqual(plan.targets.map(t=>[t.sourceId,t.unit]),[['1','UNIT'],['2','KG'],['3','UNIT']]);
  assert.equal(plan.summary.bulkProducts,1);assert.equal(plan.summary.unitProducts,2);
  assert.equal(plan.summary.pendingBefore,3);assert.equal(plan.summary.changes,3);
  assert.deepEqual(plan.summary.changedFields,['unit']);
  assert.equal(plan.summary.stockChanges,0);assert.equal(plan.summary.priceChanges,0);assert.equal(plan.summary.barcodeChanges,0);
});
test('unknown products, code mismatches and ambiguous/import-incomplete scopes fail before mutation', () => {
  assert.throws(()=>planUnitClassification([{sourceId:'4',code:'103'}],refs(),expected),/UNMATCHED/);
  assert.throws(()=>planUnitClassification([{sourceId:'2',code:'999'}],refs(),expected),/CODE_MISMATCH/);
  assert.throws(()=>planUnitClassification(bulk,refs().slice(0,2),expected),/COUNT/);
  const repeated=refs();repeated[2]=repeated[0]!;
  assert.throws(()=>planUnitClassification(bulk,repeated,expected),/AMBIGUOUS/);
  assert.throws(()=>planUnitClassification(bulk,[...refs(),{sourceId:'outside',sku:{id:100n,code:'outside',unit:'PENDING'}}],expected),/COUNT/);
});
test('matching prior classifications are no-ops and contradictory prior units require review', () => {
  const done=planUnitClassification(bulk,refs(['UNIT','KG','UNIT']),expected);
  assert.equal(done.summary.changes,0);assert.equal(done.summary.pendingBefore,0);
  assert.throws(()=>planUnitClassification(bulk,refs(['KG','PENDING','PENDING']),expected),/CLASSIFICATION_CONFLICT/);
  assert.throws(()=>planUnitClassification(bulk,refs(['PENDING','UNIT','PENDING']),expected),/CLASSIFICATION_CONFLICT/);
});
