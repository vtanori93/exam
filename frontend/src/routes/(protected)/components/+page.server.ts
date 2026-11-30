import { requireIdentity } from '#lib/modules/auth/presentation/guard.server.ts';
import { resolve } from '$app/paths';
import { redirect } from '@sveltejs/kit';

export const load = ({ locals }: { locals: App.Locals }) => {
  requireIdentity(locals);
  redirect(308, resolve('/(protected)') + '?catalog=1#component-catalog');
};
