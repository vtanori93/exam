import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  array,
  backend,
  frontend,
  object,
  request,
  responseObject,
} from './http-check.ts';

const password = readFileSync(0, 'utf8').trimEnd();
const username = process.env.E2E_USERNAME;
assert.ok(username, 'Falta el usuario sintético de persistencia.');
const response = await request(new URL('/auth/token', backend), {
  method: 'POST',
  body: new URLSearchParams({ username, password }),
});
assert.equal(response.status, 200);
const { access_token: token } = await responseObject(response);
assert.ok(typeof token === 'string');
const list = await request(new URL('/api/customers?status=ACTIVE', frontend), {
  headers: { Authorization: `Bearer ${token}` },
});
assert.equal(list.status, 200);
const { success, data: customers } = await responseObject(list);
assert.equal(success, true);
assert.ok(
  array(customers).some(
    (customer) => object(customer).email === 'maria-e2e@example.com',
  ),
);
console.log(
  'Persistencia verificada: el cliente y su estado sobrevivieron al reinicio.',
);
