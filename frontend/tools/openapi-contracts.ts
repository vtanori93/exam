import assert from 'node:assert/strict';
import type {
  AccessToken,
  Identity,
} from '../src/lib/modules/auth/domain/session.ts';
import {
  statuses,
  type Customer,
} from '../src/lib/modules/customers/domain/customer.ts';
import { array, object } from './http-check.ts';

type Shape<T> = {
  [Field in keyof T]: T[Field] extends number
    ? 'integer'
    : T[Field] extends readonly unknown[]
      ? 'array'
      : 'string';
};

export function verifyContracts(specification: Record<string, unknown>): void {
  const schemas = object(object(specification.components).schemas);
  const customer = {
    id: 'string',
    name: 'string',
    email: 'string',
    status: 'string',
    created_at: 'string',
  } satisfies Shape<Customer>;
  const token = {
    access_token: 'string',
    token_type: 'string',
    expires_in: 'integer',
  } satisfies Shape<AccessToken>;
  const identity = {
    id: 'string',
    username: 'string',
  } satisfies Shape<Identity>;
  const status = object(schemas.Status);
  assert.deepEqual(status.enum, [...statuses]);
  for (const [name, shape] of Object.entries({
    CustomerOutput: customer,
    TokenOutput: token,
    IdentityOutput: identity,
    OAuthError: { error: 'string', error_description: 'string' },
  })) {
    const schema = object(schemas[name]);
    const properties = object(schema.properties);
    const required = array(schema.required);
    assert.deepEqual(
      Object.keys(properties).sort(),
      Object.keys(shape).sort(),
      name,
    );
    for (const [key, type] of Object.entries(shape)) {
      const property = object(properties[key]);
      const resolved =
        property.$ref === '#/components/schemas/Status' ? status : property;
      assert.equal(resolved.type, type, `${name}.${key}`);
      assert.ok(
        required.includes(key) || Object.hasOwn(property, 'default'),
        `${name}.${key}`,
      );
    }
  }
  const error = object(object(schemas.ErrorOutput).properties);
  assert.deepEqual(Object.keys(error).sort(), [
    'data',
    'error',
    'meta',
    'success',
  ]);
  const page = object(object(schemas.Pagination).properties);
  assert.deepEqual(Object.keys(page).sort(), [
    'has_next',
    'has_previous',
    'page',
    'page_size',
    'total_items',
    'total_pages',
  ]);
  assert.equal(
    object(object(object(schemas.TokenOutput).properties).token_type).const,
    'bearer',
  );
}
