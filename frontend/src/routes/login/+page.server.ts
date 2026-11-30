import { applyRetryAfter } from '#lib/server/action.ts';
import { formText } from '#lib/shared/form.ts';
import { fail, redirect, type ActionFailure } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { login } from '#lib/modules/auth/application/commands.ts';
import {
  sessionPort,
  storeSession,
} from '#lib/modules/auth/infrastructure/session.server.ts';
import { RequestProblem, type Problem } from '#lib/shared/problem.ts';
import { checkWrite } from '#lib/server/bff.ts';

export const load: PageServerLoad = ({ locals, url }) => {
  if (locals.identity) redirect(303, '/');
  return {
    sessionExpired:
      locals.sessionExpired || url.searchParams.get('session') === 'expired',
  };
};

type LoginForm = Partial<Problem> & { username: string };

export const actions: Actions = {
  default: async (event): Promise<ActionFailure<LoginForm>> => {
    const invalid = checkWrite(event, 'application/x-www-form-urlencoded');
    if (invalid)
      return fail(invalid.status, {
        message: 'La solicitud de acceso fue rechazada.',
        username: '',
      });
    const data = await event.request.formData();
    const username = formText(data, 'username').trim();
    const password = formText(data, 'password');
    if (
      !username ||
      username.length > 64 ||
      !password ||
      password.length > 128
    ) {
      return fail(422, {
        message: 'Revisa el usuario y la contraseña.',
        username,
      });
    }
    try {
      storeSession(
        event.cookies,
        event.url,
        await login(sessionPort, username, password),
      );
    } catch (error) {
      if (error instanceof RequestProblem) {
        applyRetryAfter(event, error);
        return fail(
          error.problem.code === 'invalid_grant' ? 400 : error.status,
          {
            ...error.problem,
            username,
          },
        );
      }
      throw error;
    }
    redirect(303, '/');
  },
};
