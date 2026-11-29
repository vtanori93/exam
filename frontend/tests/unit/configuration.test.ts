import { expect, it } from 'vitest';
import { readConfigurationFile } from '../../node-configuration.ts';
import { schemas } from '../../src/configuration.ts';

it('conserva caracteres literales y rechaza claves duplicadas', () => {
  const entry = String.raw`FRONTEND_API_URL='https://example.test/a\'b/$x %23' # nota`;
  expect(readConfigurationFile(entry).get('FRONTEND_API_URL')).toBe(
    "https://example.test/a'b/$x %23",
  );
  expect(() => readConfigurationFile(`${entry}\n${entry}`)).toThrow(
    'duplicada',
  );
});

it('rechaza una URL con credenciales y un timeout fuera de intervalo', () => {
  expect(() =>
    schemas.FRONTEND_API_URL('https://test:synthetic@example.test'),
  ).toThrow(
    /^FRONTEND_API_URL: se espera una URL HTTP válida sin credenciales\.$/,
  );
  expect(() => schemas.FRONTEND_API_TIMEOUT_MS('0')).toThrow(
    'FRONTEND_API_TIMEOUT_MS',
  );
});

it('aplica los valores predeterminados y normaliza URLs válidas', () => {
  expect(schemas.FRONTEND_ORIGIN(undefined)).toBe('http://localhost:3000');
  expect(schemas.FRONTEND_ORIGIN('https://Example.MX:443/')).toBe(
    'https://example.mx',
  );
  expect(schemas.FRONTEND_API_URL('https://example.mx/private')).toBe(
    'https://example.mx/private',
  );
  expect(schemas.FRONTEND_API_TIMEOUT_MS(undefined)).toBe(5000);
  expect(schemas.FRONTEND_INTERNAL_PORT('65535')).toBe(65535);
  expect(schemas.FRONTEND_HOST(undefined)).toBe('0.0.0.0');
  expect(schemas.FRONTEND_HOST('::1')).toBe('::1');
  expect(schemas.FRONTEND_COOKIE_SECURE(undefined)).toBe('auto');
  expect(schemas.FRONTEND_COOKIE_SECURE('auto')).toBe('auto');
  expect(schemas.FRONTEND_COOKIE_SECURE('always')).toBe('always');
  expect(schemas.INFRA_OTEL_ENDPOINT('')).toBeUndefined();
  expect(schemas.INFRA_OTEL_ENDPOINT('http://collector:4318')).toBe(
    'http://collector:4318/',
  );
  expect(schemas.INFRA_ENVIRONMENT(undefined)).toBe('local');
  expect(schemas.INFRA_ENVIRONMENT('test-mx')).toBe('test-mx');
});

it.each([
  'ftp://example.mx',
  'https://user@example.mx',
  'https://example.mx/#section',
  'https://example.mx/?query=value',
  'https://example.mx/private',
  'host sin esquema',
])('rechaza orígenes inválidos (%s)', (origin) => {
  expect(() => schemas.FRONTEND_ORIGIN(origin)).toThrow('FRONTEND_ORIGIN');
});

it('rechaza valores inválidos de host, puerto, cookie y entorno', () => {
  expect(() => schemas.FRONTEND_INTERNAL_PORT('65536')).toThrow('65535');
  expect(() => schemas.FRONTEND_INTERNAL_PORT('2.5')).toThrow('entero');
  expect(() => schemas.FRONTEND_HOST('https://example.mx')).toThrow(
    'host inválido',
  );
  expect(() => schemas.FRONTEND_COOKIE_SECURE('never')).toThrow(
    'auto o always',
  );
  expect(() => schemas.INFRA_ENVIRONMENT('test.mx')).toThrow(
    'entorno inválido',
  );
});
