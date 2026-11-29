import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { backendRequest, problem } from '#lib/server/backend.ts';
import { bffSpec } from '#lib/server/openapi.ts';

export const GET: RequestHandler = async () => {
  const response = await backendRequest('/openapi.json');
  if (!response.ok) return response;
  const document: unknown = await response.json().catch(() => null);
  const spec = bffSpec(document);
  return spec
    ? json(spec)
    : problem(502, 'La documentación del API no está disponible.');
};
