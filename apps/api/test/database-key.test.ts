import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowsPublicKeyRetrieval } from '../src/database.ts';

// OPS-04b y D-152: la clave pública RSA se pide solo en la misma PC o, en la demo, dentro de la red privada de Railway.
test('allowsPublicKeyRetrieval: local siempre, Railway privado solo en DEMO_MODE', () => {
  for (const host of ['127.0.0.1', 'localhost', '[::1]']) assert.equal(allowsPublicKeyRetrieval(host, {}), true);
  assert.equal(allowsPublicKeyRetrieval('mysql.railway.internal', { DEMO_MODE: 'true' }), true);
  assert.equal(allowsPublicKeyRetrieval('mysql.railway.internal', {}), false);
  assert.equal(allowsPublicKeyRetrieval('mysql.railway.internal', { DEMO_MODE: 'false' }), false);
  for (const host of ['mysql.railway.internal.example.com', 'roundhouse.proxy.rlwy.net', 'a.b.railway.internal', 'servidor.tail1234.ts.net', '192.168.1.10'])
    assert.equal(allowsPublicKeyRetrieval(host, { DEMO_MODE: 'true' }), false, host);
});
