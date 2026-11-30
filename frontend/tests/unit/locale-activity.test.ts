import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveLocale, translator } from '../../src/lib/shared/i18n/locale';
import { createActivity } from '../../src/lib/shared/presentation/activity';
import { saveLocale } from '../../src/lib/shared/i18n/context';

afterEach(() => vi.useRealTimers());

describe('idioma del portal', () => {
  it('usa español de México como respaldo y conserva inglés de México', () => {
    expect(resolveLocale(undefined)).toBe('es-MX');
    expect(resolveLocale('en-US')).toBe('es-MX');
    expect(resolveLocale('en-MX')).toBe('en-MX');
    expect(translator('es-MX')('Iniciar sesión')).toBe('Iniciar sesión');
  });

  it('traduce solicitudes de espera y conserva folios y mensajes desconocidos', () => {
    const translate = translator('en-MX');
    expect(translate('Espera 12 s antes de volver a intentar.')).toBe(
      'Wait 12 seconds before trying again.',
    );
    expect(translate('Mensaje nuevo')).toBe('Mensaje nuevo');
    expect(translate('Mensaje nuevo Folio: ab-12')).toBe(
      'Mensaje nuevo Reference: ab-12',
    );
    expect(translate('Iniciar sesión Folio: ab-12')).toBe(
      'Sign in Reference: ab-12',
    );
    expect(translate('Sin referencia Folio: ')).toBe('Sin referencia');
  });

  it('aplica Secure a las preferencias guardadas bajo HTTPS', () => {
    const document = { cookie: '' };
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', new URL('https://portal.test'));
    try {
      saveLocale('en-MX');
      expect(document.cookie).toBe(
        'portal_locale=en-MX; Path=/; Max-Age=31536000; SameSite=Lax; Secure',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('indicador de actividad', () => {
  it('sigue visible hasta que terminen todas las solicitudes', () => {
    vi.useFakeTimers();
    const activity = createActivity();
    const states: boolean[] = [];
    const unsubscribe = activity.subscribe((entry) => states.push(entry));

    const first = activity.begin();
    const second = activity.begin();
    first();
    first();
    vi.advanceTimersByTime(500);
    expect(states).toEqual([false, true]);

    second();
    vi.advanceTimersByTime(159);
    expect(states).toEqual([false, true]);
    vi.advanceTimersByTime(1);
    expect(states).toEqual([false, true, false]);
    unsubscribe();
  });

  it('cancela la ocultación si empieza una solicitud durante la espera', () => {
    vi.useFakeTimers();
    const activity = createActivity();
    const changed = vi.fn();
    const unsubscribe = activity.subscribe(changed);

    activity.begin()();
    vi.advanceTimersByTime(100);
    const finish = activity.begin();
    vi.advanceTimersByTime(60);
    expect(changed.mock.lastCall).toEqual([true]);

    finish();
    vi.advanceTimersByTime(160);
    expect(changed.mock.lastCall).toEqual([false]);
    unsubscribe();
  });
});
