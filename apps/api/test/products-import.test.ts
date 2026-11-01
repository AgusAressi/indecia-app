import assert from 'node:assert/strict';
import test from 'node:test';
import { parseProductBlocks, prepareProductRows, prepareApprovedProducts } from '../src/imports/products.js';
function product(id: number, barcode = '', description = 'Synthetic product') {
  return { ProductoID: id, Codigo: id, Descripcion: description, CodigoBarra: barcode, RubroNombre:'Synthetic category',SubRubroNombre:'Synthetic subcategory',MarcaNombre:'Synthetic brand',Saldo:0.1234,PrecioVenta1:123.45,PrecioCostoFinal:12.34,Eliminado:false };
}
test('product parser accepts adjacent blocks and preserves exact source decimal quantities',()=>{
  const rows=parseProductBlocks(JSON.stringify([product(1)])+'\n'+JSON.stringify([product(2,'00123456','Same [text] "quoted"')]));
  assert.equal(rows.length,2);assert.equal(rows[1]!.blockNumber,2);assert.equal(String(rows[0]!.source.Saldo),'0.1234');
  const plan=prepareProductRows(rows);assert.equal(plan.summary.pendingUnits,2);assert.equal(plan.summary.createdStockMovements,0);
});
test('every member of a shared barcode group is cleared; duplicate descriptions remain separate',()=>{
  const parsed=parseProductBlocks(JSON.stringify([product(1,' 12345678 '),product(2,'12345678'),product(3,'00012345')]));
  const plan=prepareProductRows(parsed);
  assert.deepEqual(plan.rows.map(r=>r.barcode),[null,null,'00012345']);
  assert.deepEqual(plan.rows.map(r=>r.barcodeCleared),[true,true,false]);
  assert.equal(plan.summary.products,3);assert.equal(plan.summary.duplicateDescriptionGroups,1);assert.equal(plan.summary.sharedBarcodeGroups,1);
  assert.equal(plan.rows[0]!.source.CodigoBarra,' 12345678 ');
});
test('stock sign and prices are preserved without assuming units or dropping zero prices',()=>{
  const a=product(1),b=product(2),c=product(3);a.Saldo=-0.0005;b.Saldo=0;c.Saldo=2;b.PrecioVenta1=0;b.PrecioCostoFinal=0;
  const plan=prepareProductRows(parseProductBlocks(JSON.stringify([a,b,c])));
  assert.equal(plan.summary.products,3);assert.equal(plan.summary.stockNegative,1);assert.equal(plan.summary.stockZero,1);assert.equal(plan.summary.stockPositive,1);
  assert.equal(plan.summary.zeroPrices,1);assert.equal(plan.summary.zeroCosts,1);assert.equal(plan.rows[0]!.source.Saldo,-0.0005);
});
test('unreviewed, malformed and duplicate identity product sources are rejected',()=>{
  assert.throws(()=>prepareApprovedProducts(JSON.stringify([product(1)])),/differs/);
  assert.throws(()=>parseProductBlocks(JSON.stringify([product(1),product(1)])),/identities/);
  assert.throws(()=>parseProductBlocks(JSON.stringify([product(1)])+' trailing'),/unexpected/);
  assert.throws(()=>parseProductBlocks('[null]'),/row/);
  assert.throws(()=>parseProductBlocks('[{'),/Incomplete/);
  const invalid=product(1);invalid.Saldo=0.1234567890123;assert.throws(()=>parseProductBlocks(JSON.stringify([invalid])),/precision/);
  invalid.Saldo=0;invalid.PrecioVenta1=-1;assert.throws(()=>parseProductBlocks(JSON.stringify([invalid])),/precision/);
});
