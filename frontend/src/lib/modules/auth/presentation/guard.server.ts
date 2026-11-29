import { error, redirect } from '@sveltejs/kit';

export function requireIdentity(locals: App.Locals) {
  if (locals.sessionUnavailable)
    error(503, 'No se pudo verificar la sesión. Intenta de nuevo.');
  if (!locals.identity)
    redirect(303, locals.sessionExpired ? '/login?session=expired' : '/login');
  return locals.identity;
}
