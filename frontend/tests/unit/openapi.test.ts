import { expect, it } from 'vitest';
import { isRecord } from '../../src/lib/shared/problem';
import { bffSpec } from '../../src/lib/server/openapi';

it('points the Swagger password flow at the BFF and preserves paths', () => {
  const spec = {
    openapi: '3.1.0',
    info: { title: 'API de clientes' },
    paths: { '/customers': {} },
    components: {
      securitySchemes: {
        bearer: { flows: { password: { tokenUrl: '/auth/token' } } },
      },
    },
  };
  const document = bffSpec(spec);
  if (!document || !isRecord(document.paths))
    throw new Error('OpenAPI inválido.');
  expect(document.servers).toEqual([{ url: '/api' }]);
  expect(spec.components.securitySchemes.bearer.flows.password.tokenUrl).toBe(
    '/api/auth/token',
  );
  expect(spec.paths['/customers']).toEqual({});
  const telemetry = document.paths['/telemetry'];
  if (!isRecord(telemetry) || !isRecord(telemetry.post))
    throw new Error('Falta la operación de telemetría.');
  expect(telemetry.post.responses).toHaveProperty('413');
});

it.each([
  undefined,
  {},
  { info: {}, openapi: 3, paths: {} },
  { info: {}, openapi: '3.1.0', paths: { '/customers': [] } },
  { info: {}, openapi: '3.1.0', paths: { '/customers': { get: {} } } },
])(
  'rechaza documentos o esquemas de operaciones inválidos (%j)',
  (document) => {
    expect(bffSpec(document)).toBeNull();
  },
);

it('documenta las fallas del BFF con el formato de cada protocolo', () => {
  const unavailable = { description: 'Respuesta canónica.' };
  const document = bffSpec({
    openapi: '3.1.0',
    info: {},
    components: { securitySchemes: { unused: { type: 'http' } } },
    paths: {
      '/customers': {
        get: { responses: { '503': unavailable } },
        post: { responses: {} },
      },
      '/auth/token': { post: { responses: {} } },
    },
  });
  expect(document?.paths).toMatchObject({
    '/customers': {
      get: {
        responses: {
          '503': unavailable,
          '504': {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorOutput' },
              },
            },
          },
        },
      },
      post: { responses: { '403': {}, '415': {} } },
    },
    '/auth/token': {
      post: {
        responses: {
          '403': {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/OAuthError' },
              },
            },
          },
          '415': {},
          '503': {},
          '504': {},
        },
      },
    },
  });
});
