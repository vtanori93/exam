import type { Status } from '../domain/customer';
import type { Locale } from '#lib/shared/i18n/locale.ts';

const labels: Record<Status, string> = {
  ACTIVE: 'Activo',
  PENDING: 'Pendiente',
  BLOCKED: 'Bloqueado',
};

const dateOptions = {
  timeZone: 'America/Mexico_City',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
} as const satisfies Intl.DateTimeFormatOptions;

const formatters: Record<Locale, Intl.DateTimeFormat> = {
  'es-MX': new Intl.DateTimeFormat('es-MX', dateOptions),
  'en-MX': new Intl.DateTimeFormat('en-MX', dateOptions),
};

export function formatStatus(status: Status): string {
  return labels[status];
}

export function formatDate(isoDate: string, locale: Locale): string {
  return formatters[locale].format(new Date(isoDate));
}
