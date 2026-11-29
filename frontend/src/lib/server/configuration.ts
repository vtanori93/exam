import {
  FRONTEND_API_TIMEOUT_MS,
  FRONTEND_API_URL,
  FRONTEND_COOKIE_SECURE,
} from '$app/env/private';

export function privateConfiguration() {
  return {
    apiUrl: FRONTEND_API_URL,
    timeoutMs: FRONTEND_API_TIMEOUT_MS,
    cookieSecure: FRONTEND_COOKIE_SECURE,
  };
}
