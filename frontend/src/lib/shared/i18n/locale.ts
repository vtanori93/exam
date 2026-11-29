import { english } from './en-mx';

export type Locale = 'es-MX' | 'en-MX';
export const localeCookie = 'portal_locale';

export function resolveLocale(value: string | undefined): Locale {
  return value === 'en-MX' ? 'en-MX' : 'es-MX';
}

function translate(locale: Locale, message: string): string {
  if (locale === 'es-MX') return message;
  const wait = /^Espera (\d+) s antes de volver a intentar\.$/.exec(message);
  if (wait) return `Wait ${wait[1]} seconds before trying again.`;
  const [description, reference] = message.split(' Folio: ', 2);
  const translated = english.get(description ?? '') ?? description ?? message;
  return reference ? `${translated} Reference: ${reference}` : translated;
}

export function translator(locale: Locale) {
  return (message: string) => translate(locale, message);
}
