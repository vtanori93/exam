import type { Status } from '../domain/customer';
import type { Locale } from '#lib/shared/i18n/locale.ts';

const labels: Record<Status, string> = {
  ACTIVE: 'Activo',
  PENDING: 'Pendiente',
  BLOCKED: 'Bloqueado',
};

const formatters = new Map<Locale, Intl.DateTimeFormat>(
  (['es-MX', 'en-MX'] as const).map((locale) => [
    locale,
    new Intl.DateTimeFormat(locale, {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }),
  ]),
);

export function formatStatus(status: Status): string {
  return labels[status];
}

export function formatDate(isoDate: string, locale: Locale): string {
  return formatters.get(locale)?.format(new Date(isoDate)) ?? isoDate;
}
