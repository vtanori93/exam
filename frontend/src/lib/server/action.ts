import { fail, redirect, type Cookies, type RequestEvent } from '@sveltejs/kit';
import { forgetSession } from '#lib/modules/auth/infrastructure/session.server.ts';
import { RequestProblem } from '#lib/shared/problem.ts';

export function expireSession(cookies: Cookies): never {
  forgetSession(cookies);
  redirect(303, '/login?session=expired');
}

export function actionProblem<T extends Record<string, unknown>>(
  error: unknown,
  values: T,
  event: Pick<RequestEvent, 'cookies' | 'setHeaders'>,
) {
  if (!(error instanceof RequestProblem)) throw error;
  if (error.status === 401) expireSession(event.cookies);
  applyRetryAfter(event, error);
  return fail(error.status, { ...values, ...error.problem });
}

export function applyRetryAfter(
  event: Pick<RequestEvent, 'setHeaders'>,
  error: RequestProblem,
): void {
  if (error.problem.retryUntil) {
    event.setHeaders({
      'Retry-After': new Date(error.problem.retryUntil).toUTCString(),
    });
  }
}
