import type { RequestHandler } from './$types';
import { customerPath, forward } from '#lib/server/bff.ts';

export const PATCH: RequestHandler = (event) =>
  forward(event, customerPath(event.params.customer_id, '/status'), {
    protected: true,
    contentType: 'application/json',
  });
