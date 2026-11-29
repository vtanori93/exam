import { defineEnvVars } from '@sveltejs/kit/env';
import { schemas } from './configuration';

export const variables = defineEnvVars({
  FRONTEND_ORIGIN: { schema: (value) => schemas.FRONTEND_ORIGIN(value) },
  FRONTEND_API_URL: { schema: (value) => schemas.FRONTEND_API_URL(value) },
  FRONTEND_API_TIMEOUT_MS: {
    schema: (value) => schemas.FRONTEND_API_TIMEOUT_MS(value),
  },
  FRONTEND_INTERNAL_PORT: {
    schema: (value) => schemas.FRONTEND_INTERNAL_PORT(value),
  },
  FRONTEND_HOST: { schema: (value) => schemas.FRONTEND_HOST(value) },
  FRONTEND_COOKIE_SECURE: {
    schema: (value) => schemas.FRONTEND_COOKIE_SECURE(value),
  },
  INFRA_OTEL_ENDPOINT: {
    schema: (value) => schemas.INFRA_OTEL_ENDPOINT(value),
  },
  INFRA_ENVIRONMENT: { schema: (value) => schemas.INFRA_ENVIRONMENT(value) },
});
