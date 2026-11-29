import assert from 'node:assert/strict';
import { nodeConfiguration } from '../node-configuration.ts';
import { isRecord } from '../src/lib/shared/problem.ts';

const config = nodeConfiguration();
export const frontend = new URL(`http://frontend:${config.port}`);
export const backend = new URL(config.apiUrl);

export function request(
  url: URL | string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(6000) });
}

export function object(value: unknown): Record<string, unknown> {
  assert.ok(isRecord(value), 'Se esperaba un objeto JSON.');
  return value;
}

export function array(value: unknown): unknown[] {
  assert.ok(Array.isArray(value), 'Se esperaba un arreglo JSON.');
  return value;
}

export async function responseObject(
  response: Response,
): Promise<Record<string, unknown>> {
  const value: unknown = await response.json();
  return object(value);
}
