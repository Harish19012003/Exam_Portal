import {
  APP_STAGE_CAUTIONS,
  APP_STAGE_LABELS,
  APP_STAGE_SHORT_LABELS,
  RELEASE_NOTES,
  RELEASE_VERSION,
  isNonProductionStage,
  resolveAppStage,
} from '@exam-view/shared';
import { apiClient } from './client';

const unwrap = (response) => response.data?.data ?? response.data;

const viteStage = () =>
  typeof import.meta !== 'undefined' ? String(import.meta.env?.VITE_APP_STAGE || '').trim() : '';
const viteVersion = () =>
  typeof import.meta !== 'undefined' ? String(import.meta.env?.VITE_APP_VERSION || '').trim() : '';

/** Local fallback when the public release endpoint is offline. */
export const buildLocalPlatformRelease = () => {
  const stage = resolveAppStage({
    appStage: viteStage(),
    nodeEnv: import.meta.env?.DEV ? 'development' : 'production',
  });
  const version = viteVersion() || RELEASE_VERSION;
  return {
    stage,
    stage_label: APP_STAGE_LABELS[stage] || stage,
    stage_short: APP_STAGE_SHORT_LABELS[stage] || APP_STAGE_LABELS[stage] || stage,
    version,
    is_non_production: isNonProductionStage(stage),
    caution: isNonProductionStage(stage) ? APP_STAGE_CAUTIONS[stage] || '' : '',
    notes: {
      version: RELEASE_NOTES.version === version ? RELEASE_NOTES.version : version,
      title: RELEASE_NOTES.title || `Version ${version}`,
      date: RELEASE_NOTES.date || '',
      highlights: [...(RELEASE_NOTES.highlights || [])],
      knownIssues: [...(RELEASE_NOTES.knownIssues || [])],
    },
  };
};

export const PLATFORM_RELEASE_DEFAULTS = buildLocalPlatformRelease();

/** Public — no auth. Used by the shell chip and What’s new popup. */
export const fetchPlatformRelease = async () => {
  try {
    const data = unwrap(await apiClient.get('/settings/platform/release'));
    if (!data || typeof data !== 'object') return PLATFORM_RELEASE_DEFAULTS;
    const stage = resolveAppStage({ appStage: data.stage });
    const version = String(data.version || '').trim() || PLATFORM_RELEASE_DEFAULTS.version;
    const notes = data.notes && typeof data.notes === 'object' ? data.notes : {};
    return {
      stage,
      stage_label: data.stage_label || APP_STAGE_LABELS[stage] || stage,
      stage_short:
        data.stage_short ||
        APP_STAGE_SHORT_LABELS[stage] ||
        APP_STAGE_LABELS[stage] ||
        stage,
      version,
      is_non_production: Boolean(data.is_non_production ?? isNonProductionStage(stage)),
      caution: String(data.caution || (isNonProductionStage(stage) ? APP_STAGE_CAUTIONS[stage] : '') || ''),
      notes: {
        version: String(notes.version || version),
        title: String(notes.title || ''),
        date: String(notes.date || ''),
        highlights: Array.isArray(notes.highlights) ? notes.highlights.map(String) : [],
        knownIssues: Array.isArray(notes.knownIssues) ? notes.knownIssues.map(String) : [],
      },
    };
  } catch {
    return PLATFORM_RELEASE_DEFAULTS;
  }
};
