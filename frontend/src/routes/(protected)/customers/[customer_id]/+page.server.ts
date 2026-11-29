import { formText } from '#lib/server/form.ts';
import { error, fail, type ActionFailure } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireIdentity } from '#lib/modules/auth/presentation/guard.server.ts';
import { updateStatus } from '#lib/modules/customers/application/commands.ts';
import { getCustomer } from '#lib/modules/customers/application/queries.ts';
import { isStatus } from '#lib/modules/customers/domain/customer.ts';
import { customerApi } from '#lib/modules/customers/infrastructure/http.ts';
import { RequestProblem, type Problem } from '#lib/shared/problem.ts';
import { checkWrite } from '#lib/server/bff.ts';
import { actionProblem, expireSession } from '#lib/server/action.ts';

export const load: PageServerLoad = async ({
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

type StatusForm = Partial<Problem> & { success?: boolean };

export const actions: Actions = {
  default: async (event): Promise<StatusForm | ActionFailure<StatusForm>> => {
    requireIdentity(event.locals);
    const invalid = checkWrite(event, 'application/x-www-form-urlencoded');
    if (invalid)
      return fail(invalid.status, { message: 'No se aceptó la solicitud.' });
    const form = await event.request.formData();
    if (formText(form, 'confirmed') !== 'true')
      return fail(422, { message: 'Confirma el cambio antes de guardar.' });
    const status = formText(form, 'status');
    if (!isStatus(status))
      return fail(422, { message: 'Selecciona un estado válido.' });
    try {
      await updateStatus(
        customerApi(event.fetch, event.url.origin),
        event.params.customer_id,
        status,
      );
      return { success: true, message: 'Estado actualizado.' };
    } catch (problem) {
      return actionProblem(problem, { success: false }, event);
    }
  },
};
