import type { RequestHandler } from './$types';
import { redirect } from '@sveltejs/kit';
import { forgetSession } from '#lib/modules/auth/infrastructure/session.server.ts';
import { checkWrite } from '#lib/server/bff.ts';

export const POST: RequestHandler = (event) => {
  const invalid = checkWrite(event, 'application/x-www-form-urlencoded');
  if (invalid) return invalid;
  forgetSession(event.cookies);
  redirect(303, '/login');
};
