import { formText } from '#lib/shared/form.ts';
import { requireIdentity } from '#lib/modules/auth/presentation/guard.server.ts';
import { updateStatus } from '#lib/modules/customers/application/commands.ts';
import { isStatus } from '#lib/modules/customers/domain/customer.ts';
import { customerApi } from '#lib/modules/customers/infrastructure/http.ts';
import { checkWrite } from '#lib/server/bff.ts';
import { fail, type ActionFailure } from '@sveltejs/kit';
import type { Actions } from './$types';
import type { Problem } from '#lib/shared/problem.ts';
import { actionProblem } from '#lib/server/action.ts';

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
