import { formText } from '#lib/server/form.ts';
import { fail, type ActionFailure } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireIdentity } from '#lib/modules/auth/presentation/guard.server.ts';
import { createCustomer } from '#lib/modules/customers/application/commands.ts';
import { listCustomers } from '#lib/modules/customers/application/queries.ts';
import { customerApi } from '#lib/modules/customers/infrastructure/http.ts';
import { RequestProblem, type Problem } from '#lib/shared/problem.ts';
import { checkWrite } from '#lib/server/bff.ts';
import { actionProblem, expireSession } from '#lib/server/action.ts';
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

interface CreateResult extends Partial<Problem> {
  name?: string;
  email?: string;
  success?: boolean;
}

export const actions: Actions = {
  default: async (
    event,
  ): Promise<CreateResult | ActionFailure<CreateResult>> => {
    requireIdentity(event.locals);
    const invalid = checkWrite(event, 'application/x-www-form-urlencoded');
    if (invalid)
      return fail<CreateResult>(invalid.status, {
        message: 'No se aceptó la solicitud.',
      });
    const form = await event.request.formData();
    const name = formText(form, 'name');
    const email = formText(form, 'email');
    try {
      await createCustomer(
        customerApi(event.fetch, event.url.origin),
        name,
        email,
      );
      return {
        success: true,
        message: 'Cliente registrado.',
      } satisfies CreateResult;
    } catch (error) {
      return actionProblem(error, { name, email, success: false }, event);
    }
  },
};
