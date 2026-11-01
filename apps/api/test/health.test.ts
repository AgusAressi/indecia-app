import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';

test('liveness is independent of database; readiness reports its failure without leaking details', async () => {
  const app = buildApp({ checkDatabase: async () => { throw new Error('mysql://private:password@internal'); } });
  try {
    assert.equal((await app.inject('/health')).statusCode, 200);
    const response = await app.inject('/ready');
    assert.equal(response.statusCode, 503);
    assert.deepEqual(response.json(), { status: 'unavailable' });
    assert.equal(response.body.includes('password'), false);
    assert.equal((await app.inject('/sales')).statusCode, 404);
  } finally { await app.close(); }
});
test('readiness checks the database on each request', async () => {
  let checks = 0;
  const app = buildApp({ checkDatabase: async () => { checks++; } });
  try {
    const response = await app.inject('/ready');
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { status: 'ready' });
    await app.inject('/ready');
    assert.equal(checks, 2);
  } finally { await app.close(); }
});
