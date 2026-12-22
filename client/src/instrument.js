import * as Sentry from '@sentry/react';

const dsn = import.meta.env.VITE_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: import.meta.env.VITE_APP_STAGE || import.meta.env.MODE,
    ...(import.meta.env.VITE_APP_VERSION ? { release: import.meta.env.VITE_APP_VERSION } : {}),
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration(),
      Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
    ],
    enableLogs: true,
    // Sample 100% of traces locally for verification, 10% in production.
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
    tracePropagationTargets: [/^\//, /^http:\/\/localhost:7002/],
    // Session Replay: 10% of sessions in production (100% locally), 100% on error.
    replaysSessionSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
    replaysOnErrorSampleRate: 1.0,
  });
}
