import type { Identity } from '#lib/modules/auth/domain/session.ts';

declare global {
  const __PORTAL_VERSION__: string;
  namespace App {
    interface Error {
      message: string;
      retryUntil?: number;
      requestId?: string;
    }

    interface Locals {
      identity: Identity | null;
      sessionExpired?: boolean;
      sessionExpiresAt?: number;
      sessionUnavailable?: boolean;
    }
  }
}

export {};
