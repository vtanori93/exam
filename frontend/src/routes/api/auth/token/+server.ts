import type { RequestHandler } from './$types';
import { forward } from '#lib/server/bff.ts';

export const POST: RequestHandler = (event) =>
  forward(event, '/auth/token', {
    contentType: 'application/x-www-form-urlencoded',
  });
