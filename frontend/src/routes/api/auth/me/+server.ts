import type { RequestHandler } from './$types';
import { forward } from '#lib/server/bff.ts';

export const GET: RequestHandler = (event) =>
  forward(event, '/auth/me', { protected: true });
