import type { PageServerLoad } from './$types';
import { requireIdentity } from '#lib/modules/auth/presentation/guard.server.ts';
import { listCustomers } from '#lib/modules/customers/application/queries.ts';
import { customerApi } from '#lib/modules/customers/infrastructure/http.ts';
import { RequestProblem } from '#lib/shared/problem.ts';
import { expireSession } from '#lib/server/action.ts';
import type { CustomerPage } from '#lib/modules/customers/domain/customer.ts';

interface DirectoryData {
  customers: {
    value: CustomerPage;
    status: number;
    retryUntil: number | undefined;
  };
}

export const load = async ({
  locals,
  fetch,
  cookies,
}: Parameters<PageServerLoad>[0]): Promise<DirectoryData> => {
  requireIdentity(locals);
  try {
    return {
      customers: {
        value: await listCustomers(customerApi(fetch), {
          status: undefined,
          search: '',
          page: 1,
          pageSize: 25,
        }),
        status: 0,
        retryUntil: undefined,
      },
    };
  } catch (error) {
    if (error instanceof RequestProblem && error.status === 401)
      expireSession(cookies);
    return {
      customers: {
        value: { items: [], total: 0 },
        status: error instanceof RequestProblem ? error.status : 503,
        retryUntil:
          error instanceof RequestProblem
            ? error.problem.retryUntil
            : undefined,
      },
    };
  }
};
