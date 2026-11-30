import { error } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { requireIdentity } from '#lib/modules/auth/presentation/guard.server.ts';
import { getCustomer } from '#lib/modules/customers/application/queries.ts';
import { customerApi } from '#lib/modules/customers/infrastructure/http.ts';
import { RequestProblem } from '#lib/shared/problem.ts';
import { expireSession } from '#lib/server/action.ts';

export const load: LayoutServerLoad = async ({
  locals,
  params,
  fetch,
  cookies,
  setHeaders,
}) => {
  requireIdentity(locals);
  try {
    return {
      customer: await getCustomer(customerApi(fetch), params.customer_id),
    };
  } catch (problem) {
    if (problem instanceof RequestProblem) {
      if (problem.status === 401) expireSession(cookies);
      if (problem.problem.retryUntil)
        setHeaders({
          'Retry-After': new Date(problem.problem.retryUntil).toUTCString(),
        });
      error(problem.status, problem.message, {
        ...(problem.problem.retryUntil === undefined
          ? {}
          : { retryUntil: problem.problem.retryUntil }),
        ...(problem.problem.requestId === undefined
          ? {}
          : { requestId: problem.problem.requestId }),
      });
    }
    throw problem;
  }
};
