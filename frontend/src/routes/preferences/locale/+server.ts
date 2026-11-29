import { localeCookie, resolveLocale } from '#lib/shared/i18n/locale.ts';
import { text } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ cookies }) =>
  text(resolveLocale(cookies.get(localeCookie)));
