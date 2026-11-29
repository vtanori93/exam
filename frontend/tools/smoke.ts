import { verifyContracts } from './openapi-contracts.ts';
import assert from 'node:assert/strict';
import {
  array,
  backend,
  frontend,
  object,
  request,
  responseObject,
} from './http-check.ts';

for (const target of [
  { base: backend, health: '/health', customers: '/customers' },
  { base: frontend, health: '/api/health', customers: '/api/customers' },
]) {
  assert.deepEqual(
    await responseObject(await request(new URL(target.health, target.base))),
    { status: 'ok' },
  );
  const rejected = await request(new URL(target.customers, target.base));
  assert.equal(rejected.status, 401);
  assert.equal(rejected.headers.get('www-authenticate'), 'Bearer');
  const envelope = await responseObject(rejected);
  assert.equal(envelope.success, false);
  assert.equal(object(envelope.error).code, 'unauthorized');
  assert.equal(
    object(envelope.meta).request_id,
    rejected.headers.get('x-request-id'),
  );
  assert.equal((await request(new URL('/docs', target.base))).status, 200);
}
const canonical = await responseObject(
  await request(new URL('/openapi.json', backend)),
);
const bff = await responseObject(
  await request(new URL('/api/openapi.json', frontend)),
);
verifyContracts(canonical);
verifyContracts(bff);
const canonicalPaths = object(canonical.paths);
const bffPaths = object(bff.paths);
assert.deepEqual(
  Object.keys(bffPaths).filter((path) => path !== '/telemetry'),
  Object.keys(canonicalPaths),
);
assert.ok(object(bffPaths['/telemetry']).post);
for (const [path, entry] of Object.entries(canonicalPaths)) {
  for (const [method, value] of Object.entries(object(entry))) {
    const operation = object(value);
    const adapted = object(object(bffPaths[path])[method]);
    const responses = object(adapted.responses);
    assert.equal(adapted.operationId, operation.operationId);
    for (const [status, response] of Object.entries(
      object(operation.responses),
    )) {
      assert.deepEqual(responses[status], response);
    }
    assert.ok(responses['503']);
  }
}
assert.equal(object(array(bff.servers)[0]).url, '/api');
const schemes = object(object(bff.components).securitySchemes);
assert.equal(
  object(object(object(schemes.OAuth2PasswordBearer).flows).password).tokenUrl,
  '/api/auth/token',
);
assert.equal(
  (await request(new URL('/swagger/swagger-ui-bundle.js', backend))).status,
  200,
);
const guard = await request(frontend, { redirect: 'manual' });
assert.equal(guard.status, 303);
assert.equal(guard.headers.get('location'), '/login');
console.log(
  'Smoke aprobado: salud, autenticación, redirección y documentación.',
);
