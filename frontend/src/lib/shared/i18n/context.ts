import { getContext, setContext } from 'svelte';
import { derived, writable } from 'svelte/store';
import { localeCookie, translator } from './locale.ts';
import type { Locale } from './locale.ts';

const context = Symbol('locale');

export function provideLocale(initial: Locale) {
  const locale = writable(initial);
  return setContext(context, locale);
}

export function useLocale() {
  return getContext<ReturnType<typeof provideLocale>>(context);
}

export function useTranslation() {
  return derived(useLocale(), translator);
}

export function saveLocale(locale: Locale) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${localeCookie}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}
