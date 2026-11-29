import type { LayoutServerLoad } from './$types';
import { requireIdentity } from '#lib/modules/auth/presentation/guard.server.ts';

export const load: LayoutServerLoad = ({ locals }) => ({
  identity: requireIdentity(locals),
  sessionRemainingMs:
    locals.sessionExpiresAt === undefined
      ? undefined
      : Math.max(0, locals.sessionExpiresAt - Date.now()),
});
