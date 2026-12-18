import {
  APP_STAGE_CAUTIONS,
  APP_STAGE_LABELS,
  APP_STAGE_SHORT_LABELS,
  RELEASE_NOTES,
  RELEASE_VERSION,
  isNonProductionStage,
  resolveAppStage,
} from '@exam-view/shared';
import env from '../../../config/env.js';
import { getPlatformSettings } from './platform-settings.service.js';

/**
 * Public deploy metadata for the shell chip / What’s new popup.
 * Preference: Platform Settings (Mongo) → env APP_* → shared RELEASE_*.
 */
export const getPlatformRelease = async () => {
  let stored = null;
  try {
    const settings = await getPlatformSettings();
    stored = settings?.release && typeof settings.release === 'object' ? settings.release : null;
  } catch {
    stored = null;
  }

  const stage = resolveAppStage({
    appStage: stored?.stage || env.APP_STAGE,
    nodeEnv: env.NODE_ENV,
  });
  const version =
    String(stored?.version || '').trim() ||
    String(env.APP_VERSION || '').trim() ||
    RELEASE_VERSION;

  const title =
    String(stored?.title || '').trim() ||
    RELEASE_NOTES.title ||
    `Version ${version}`;
  const date = String(stored?.date || '').trim() || RELEASE_NOTES.date || '';
  const highlights =
    Array.isArray(stored?.highlights) && stored.highlights.length
      ? stored.highlights.map(String)
      : [...(RELEASE_NOTES.highlights || [])];
  const knownIssues =
    Array.isArray(stored?.known_issues) && stored.known_issues.length
      ? stored.known_issues.map(String)
      : [...(RELEASE_NOTES.knownIssues || [])];
  const cautionOverride = String(stored?.caution || '').trim();
  const caution = isNonProductionStage(stage)
    ? cautionOverride || APP_STAGE_CAUTIONS[stage] || ''
    : '';

  return {
    stage,
    stage_label: APP_STAGE_LABELS[stage] || stage,
    stage_short: APP_STAGE_SHORT_LABELS[stage] || APP_STAGE_LABELS[stage] || stage,
    version,
    is_non_production: isNonProductionStage(stage),
    caution,
    notes: {
      version,
      title,
      date,
      highlights,
      knownIssues,
    },
  };
};
