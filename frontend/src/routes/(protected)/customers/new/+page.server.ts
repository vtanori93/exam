import { formText } from '#lib/shared/form.ts';
import { fail, redirect, type ActionFailure } from '@sveltejs/kit';
import { requireIdentity } from '#lib/modules/auth/presentation/guard.server.ts';
import { createCustomer } from '#lib/modules/customers/application/commands.ts';
import { customerApi } from '#lib/modules/customers/infrastructure/http.ts';
import { checkWrite } from '#lib/server/bff.ts';
import type { Actions } from './$types';
import type { Problem } from '#lib/shared/problem.ts';
import { actionProblem } from '#lib/server/action.ts';
import { setCreatedNotice } from '#lib/modules/customers/presentation/created-notice.server.ts';

interface CreateResult extends Partial<Problem> {
  name?: string;
  email?: string;
  success?: boolean;
}

export const actions: Actions = {
  default: async (event): Promise<ActionFailure<CreateResult>> => {
    requireIdentity(event.locals);
    const invalid = checkWrite(event, 'application/x-www-form-urlencoded');
    if (invalid)
      return fail<CreateResult>(invalid.status, {
        message: 'No se aceptó la solicitud.',
      });
    const form = await event.request.formData();
    const name = formText(form, 'name');
    const email = formText(form, 'email');
    if (formText(form, 'confirmed') !== 'true')
      return fail(422, {
        name,
        email,
        message: 'Confirma el registro antes de guardar.',
      });
    try {
      await createCustomer(
        customerApi(event.fetch, event.url.origin),
        name,
        email,
      );
    } catch (error) {
      return actionProblem(error, { name, email, success: false }, event);
    }
    setCreatedNotice(event.cookies);
    redirect(303, '/');
  },
};
