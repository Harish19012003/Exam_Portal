/**
 * instrument.js — Sentry SDK initialization for Node.js + Express.
 * Loaded before the application via `node --import ./src/instrument.js`.
 */
import 'dotenv/config';
import * as Sentry from '@sentry/node';

const dsn = process.env.SENTRY_DSN;
const isProd = process.env.NODE_ENV === 'production';

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.APP_STAGE || process.env.NODE_ENV || 'development',
    ...(process.env.APP_VERSION ? { release: process.env.APP_VERSION } : {}),
    integrations: [
      Sentry.expressIntegration(),
      Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
    ],
    enableLogs: true,
    // Sample 100% of traces locally for verification, 10% in production.
    tracesSampleRate: isProd ? 0.1 : 1.0,
  });
}
