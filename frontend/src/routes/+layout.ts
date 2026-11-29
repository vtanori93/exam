import { resolveLocale } from '#lib/shared/i18n/locale.ts';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async ({ fetch }) => {
  const response = await fetch('/preferences/locale');
  return { locale: resolveLocale(await response.text()) };
};
