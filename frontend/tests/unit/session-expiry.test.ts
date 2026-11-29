import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sessionExpiration } from '../../src/lib/modules/auth/infrastructure/session.server';
import { scheduleSessionExpiry } from '../../src/lib/modules/auth/presentation/session-expiry';

const browser = new EventTarget();
const documentEvents = new EventTarget();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', documentEvents);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('cierra la sesión una vez al vencer el plazo sin interacción', () => {
  const expire = vi.fn();
  scheduleSessionExpiry(500, expire);
  vi.advanceTimersByTime(499);
  documentEvents.dispatchEvent(new Event('visibilitychange'));
  expect(expire).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  browser.dispatchEvent(new Event('pageshow'));
  expect(expire).toHaveBeenCalledOnce();
});

it('revisa el vencimiento al volver a una pestaña suspendida', () => {
  const expire = vi.fn();
  scheduleSessionExpiry(500, expire);
  vi.setSystemTime(1000);
  documentEvents.dispatchEvent(new Event('visibilitychange'));
  vi.runAllTimers();
  expect(expire).toHaveBeenCalledOnce();
});

it('cancela el temporizador y los eventos al abandonar el panel', () => {
  const expire = vi.fn();
  const stop = scheduleSessionExpiry(500, expire);
  stop();
  vi.advanceTimersByTime(500);
  browser.dispatchEvent(new Event('pageshow'));
  documentEvents.dispatchEvent(new Event('visibilitychange'));
  expect(expire).not.toHaveBeenCalled();
});

it.each(['invalid', 'a.a.b', 'a.e30.b', 'a.eyJleHAiOiJ0ZXN0In0.b'])(
  'ignora un vencimiento ausente o inválido (%s)',
  (token) => {
    expect(sessionExpiration(token)).toBeUndefined();
  },
);
