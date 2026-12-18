/**
 * Deploy stage + release notes for the portal.
 * Update `RELEASE_VERSION` and `RELEASE_NOTES` when you ship; set APP_STAGE per environment.
 */

export const APP_STAGES = Object.freeze([
  'development',
  'testing',
  'beta',
  'production',
]);

/** Full labels (Settings dropdown, What’s new title). */
export const APP_STAGE_LABELS = Object.freeze({
  development: 'Development',
  testing: 'Testing',
  beta: 'Beta',
  production: 'Production',
});

/** Short labels for the sidebar/footer chip. */
export const APP_STAGE_SHORT_LABELS = Object.freeze({
  development: 'Dev',
  testing: 'Test',
  beta: 'Beta',
  production: 'Prod',
});

/** Short caution copy for non-production stages. */
export const APP_STAGE_CAUTIONS = Object.freeze({
  development: 'This is a Development portal. Features may break, and data can be reset. Do not use it for live exams.',
  testing: 'This is a Testing portal. Errors and incomplete features may appear. Do not treat results as final.',
  beta: 'This is a Beta portal. New features are being tried out and may change or fail unexpectedly.',
});

/**
 * Semver (or build id) shown in the chip / What’s new popup.
 * Override at deploy with APP_VERSION / VITE_APP_VERSION when needed.
 */
export const RELEASE_VERSION = '1.0.1';

/**
 * Notes for the current deploy. Keep highlights short (3–6 bullets).
 * Bump RELEASE_VERSION when you change this so returning users see What’s new again.
 */
export const RELEASE_NOTES = Object.freeze({
  version: RELEASE_VERSION,
  title: 'Platform stage & table loading',
  date: '2026-12-18T00:00',
  highlights: Object.freeze([
    'Search and filters keep the table visible and show a thin top loading strip instead of a full skeleton.',
    'Sidebar/footer show the current deploy stage and version (hidden stage chip in Production).',
    'First visit (and each new version) can open a short What’s new / caution note outside Production.',
  ]),
  knownIssues: Object.freeze([
    'Non-production environments may still show incomplete or test data.',
  ]),
});

export const normalizeAppStage = (raw) => {
  const key = String(raw || '')
    .trim()
    .toLowerCase();
  if (APP_STAGES.includes(key)) return key;
  return '';
};

/** Resolve stage from APP_STAGE, then fall back from NODE_ENV. */
export const resolveAppStage = ({ appStage, nodeEnv } = {}) => {
  const fromEnv = normalizeAppStage(appStage);
  if (fromEnv) return fromEnv;
  const node = String(nodeEnv || '')
    .trim()
    .toLowerCase();
  if (node === 'production') return 'production';
  if (node === 'test') return 'testing';
  return 'development';
};

export const isNonProductionStage = (stage) =>
  normalizeAppStage(stage) !== '' && normalizeAppStage(stage) !== 'production';
