/**
 * Platform-wide settings (portal name, support contact, default timezone, maintenance banner,
 * deploy stage / version / What’s new notes).
 * Stored as one JSON document in the generic SystemSetting store under PLATFORM_SETTINGS_KEY.
 * Every reader gets a fully-populated object (defaults filled in), so callers never null-check.
 */
import * as settingsRepository from './settings.repository.js';
import { AppError } from '../../../core/errors.js';
import {
  APP_STAGES,
  ERROR_CODES,
  RELEASE_NOTES,
  RELEASE_VERSION,
  normalizeAppStage,
  resolveAppStage,
} from '@exam-view/shared';
import { URL } from 'node:url';
import { CLOUDINARY_PATHS } from '../../../integrations/cloudinary.js';
import { getCloudinaryConfig } from '../../../services/cloudinary-config.service.js';
import env from '../../../config/env.js';
import {
  cachedPlatformSettings,
  invalidatePlatformSettingsCache,
} from './platform-settings.cache.js';

export const PLATFORM_SETTINGS_KEY = 'platform_settings';

export const ALLOWED_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'Europe/London',
  'Asia/Dubai',
  'Asia/Singapore',
];

/** Heading fonts an admin can pick ('' = the project default). Keep in sync with client/src/constants/headingFonts.js. */
export const ALLOWED_HEADING_FONTS = [
  'Sora',
  'Bricolage Grotesque',
  'Fraunces',
  'Outfit',
  'Plus Jakarta Sans',
  'Manrope',
  'Space Grotesk',
  'Lexend',
  'Playfair Display',
  'DM Serif Display',
];

const defaultReleaseStage = () =>
  resolveAppStage({ appStage: env.APP_STAGE, nodeEnv: env.NODE_ENV });

const defaultReleaseVersion = () =>
  String(env.APP_VERSION || '').trim() || RELEASE_VERSION;

/** Lines for What’s new / known issues (array or newline text). */
const coerceStringList = (value, fallback, { maxItems = 20, maxLen = 240 } = {}) => {
  let list;
  if (value === undefined || value === null) {
    list = fallback ? [...fallback] : [];
  } else if (Array.isArray(value)) {
    list = value;
  } else if (typeof value === 'string') {
    list = value.split('\n');
  } else {
    list = fallback ? [...fallback] : [];
  }
  return list
    .map((item) => str(item))
    .filter(Boolean)
    .map((item) => (item.length > maxLen ? item.slice(0, maxLen) : item))
    .slice(0, maxItems);
};

const RELEASE_HISTORY_MAX = 50;

const withReleaseDefaults = (rawRelease) => {
  const r = rawRelease && typeof rawRelease === 'object' ? rawRelease : {};
  const stage = normalizeAppStage(r.stage) || defaultReleaseStage();
  return {
    stage,
    version: str(r.version) || defaultReleaseVersion(),
    title: str(r.title) || RELEASE_NOTES.title || '',
    date: str(r.date) || RELEASE_NOTES.date || '',
    highlights: coerceStringList(r.highlights, RELEASE_NOTES.highlights, { maxItems: 12, maxLen: 240 }),
    known_issues: coerceStringList(r.known_issues ?? r.knownIssues, RELEASE_NOTES.knownIssues, {
      maxItems: 8,
      maxLen: 240,
    }),
    caution: str(r.caution),
  };
};

/** Snapshot of a past deploy (archived when version bumps). */
const coerceHistoryEntry = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const version = str(raw.version);
  if (!version) return null;
  const stage = normalizeAppStage(raw.stage) || 'development';
  return {
    version: version.slice(0, 40),
    stage,
    title: str(raw.title).slice(0, 120),
    date: str(raw.date).slice(0, 32),
    highlights: coerceStringList(raw.highlights, [], { maxItems: 12, maxLen: 240 }),
    known_issues: coerceStringList(raw.known_issues ?? raw.knownIssues, [], {
      maxItems: 8,
      maxLen: 240,
    }),
    caution: str(raw.caution).slice(0, 400),
    archived_at: str(raw.archived_at) || '',
  };
};

const coerceReleaseHistory = (raw) => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const entry = coerceHistoryEntry(item);
    if (!entry || seen.has(entry.version)) continue;
    seen.add(entry.version);
    out.push(entry);
    if (out.length >= RELEASE_HISTORY_MAX) break;
  }
  return out;
};

const snapshotRelease = (release, archivedAt = '') =>
  coerceHistoryEntry({
    ...release,
    archived_at: archivedAt || new Date().toISOString(),
  });

export const PLATFORM_DEFAULTS = Object.freeze({
  portal_name: 'Exam View',
  support_email: '',
  logo_url: '',
  favicon_url: '',
  default_timezone: 'Asia/Kolkata',
  heading_font: '',
  maintenance: Object.freeze({ enabled: false, message: '' }),
  release: Object.freeze({
    stage: 'development',
    version: RELEASE_VERSION,
    title: RELEASE_NOTES.title || '',
    date: RELEASE_NOTES.date || '',
    highlights: Object.freeze([...(RELEASE_NOTES.highlights || [])]),
    known_issues: Object.freeze([...(RELEASE_NOTES.knownIssues || [])]),
    caution: '',
  }),
  release_history: Object.freeze([]),
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const str = (value) => (typeof value === 'string' ? value.trim() : '');

/** Merge stored data over defaults and coerce types (tolerates old / partial documents). */
const withDefaults = (raw) => {
  const input = raw && typeof raw === 'object' ? raw : {};
  const maintenance = input.maintenance && typeof input.maintenance === 'object' ? input.maintenance : {};
  return {
    portal_name: str(input.portal_name) || PLATFORM_DEFAULTS.portal_name,
    support_email: str(input.support_email),
    logo_url: str(input.logo_url),
    favicon_url: str(input.favicon_url),
    default_timezone: ALLOWED_TIMEZONES.includes(input.default_timezone)
      ? input.default_timezone
      : PLATFORM_DEFAULTS.default_timezone,
    heading_font: ALLOWED_HEADING_FONTS.includes(input.heading_font) ? input.heading_font : '',
    maintenance: {
      enabled: Boolean(maintenance.enabled),
      message: str(maintenance.message),
    },
    release: withReleaseDefaults(input.release),
    release_history: coerceReleaseHistory(input.release_history),
  };
};

export const BRANDING_KINDS = ['logo', 'favicon'];
export const brandingPublicId = (kind) => `${CLOUDINARY_PATHS.BRANDING}/${kind}`;

/** Same-origin static mirror written into client/public/branding. */
const isLocalBrandingUrl = (rawUrl, kind) => {
  const value = String(rawUrl || '').trim();
  return new RegExp(`^/branding/${kind}\\.(png|jpe?g|webp|svg)(\\?.*)?$`, 'i').test(value);
};

/** A branding image must be our Cloudinary upload or a local /branding mirror — never an arbitrary link. */
const isOwnBrandingUrl = (rawUrl, kind, cloudName) => {
  if (isLocalBrandingUrl(rawUrl, kind)) return true;
  try {
    const url = new URL(String(rawUrl));
    if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') {return false;}
    const path = decodeURIComponent(url.pathname);
    return path.startsWith(`/${cloudName}/image/upload/`) && path.includes(`/${brandingPublicId(kind)}`);
  } catch {
    return false;
  }
};

const loadPlatformSettingsFromDb = async () => {
  const row = await settingsRepository.getSetting(PLATFORM_SETTINGS_KEY);
  return withDefaults(row?.setting_value);
};

/** Portal shell settings — Redis/L1 cached (one global key). */
export const getPlatformSettings = async () => cachedPlatformSettings(loadPlatformSettingsFromDb);

/** Safe subset for login / pre-auth pages (no support email or maintenance internals). */
export const getPublicBranding = async () => {
  const s = await getPlatformSettings();
  return {
    portal_name: s.portal_name,
    logo_url: s.logo_url,
    favicon_url: s.favicon_url,
    heading_font: s.heading_font,
  };
};

const invalid = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);

/** Validate a full or partial update and return the cleaned patch. */
export const validatePlatformPatch = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {throw invalid('Invalid settings payload');}
  const patch = {};

  if (body.portal_name !== undefined) {
    const name = str(body.portal_name);
    if (!name) {throw invalid('Portal name is required');}
    if (name.length > 60) {throw invalid('Portal name must be 60 characters or fewer');}
    patch.portal_name = name;
  }

  if (body.support_email !== undefined) {
    const email = str(body.support_email);
    if (email && (!EMAIL_RE.test(email) || email.length > 120)) {throw invalid('Enter a valid support email');}
    patch.support_email = email;
  }

  for (const kind of BRANDING_KINDS) {
    const field = `${kind}_url`;
    if (body[field] !== undefined) {
      const value = str(body[field]);
      if (value.length > 500) {throw invalid(`The ${kind} link is too long`);}
      patch[field] = value;
    }
  }

  if (body.default_timezone !== undefined) {
    if (!ALLOWED_TIMEZONES.includes(body.default_timezone)) {throw invalid('Unsupported timezone');}
    patch.default_timezone = body.default_timezone;
  }

  if (body.heading_font !== undefined) {
    const font = str(body.heading_font);
    if (font && !ALLOWED_HEADING_FONTS.includes(font)) {throw invalid('Unsupported heading font');}
    patch.heading_font = font;
  }

  if (body.maintenance !== undefined) {
    const m = body.maintenance;
    if (!m || typeof m !== 'object') {throw invalid('Invalid maintenance settings');}
    const message = str(m.message);
    if (message.length > 240) {throw invalid('Maintenance message must be 240 characters or fewer');}
    if (m.enabled && !message) {throw invalid('Add a message before turning the maintenance banner on');}
    patch.maintenance = { enabled: Boolean(m.enabled), message };
  }

  if (body.release !== undefined) {
    const r = body.release;
    if (!r || typeof r !== 'object' || Array.isArray(r)) {throw invalid('Invalid release settings');}
    const stage = normalizeAppStage(r.stage);
    if (!stage || !APP_STAGES.includes(stage)) {
      throw invalid('Pick a deploy stage: Development, Testing, Beta, or Production');
    }
    const version = str(r.version);
    if (!version) {throw invalid('Version is required');}
    if (version.length > 40) {throw invalid('Version must be 40 characters or fewer');}
    const title = str(r.title);
    if (title.length > 120) {throw invalid('Release title must be 120 characters or fewer');}
    const date = str(r.date);
    if (date.length > 32) {throw invalid('Release date & time must be 32 characters or fewer');}
    const caution = str(r.caution);
    if (caution.length > 400) {throw invalid('Caution message must be 400 characters or fewer');}
    const highlights = coerceStringList(r.highlights, [], { maxItems: 12, maxLen: 240 });
    const known_issues = coerceStringList(r.known_issues ?? r.knownIssues, [], {
      maxItems: 8,
      maxLen: 240,
    });
    patch.release = { stage, version, title, date, highlights, known_issues, caution };
  }

  if (body.release_history !== undefined) {
    if (!Array.isArray(body.release_history)) {throw invalid('Invalid release history');}
    patch.release_history = coerceReleaseHistory(body.release_history);
  }

  return patch;
};

export const savePlatformSettings = async (body, updatedBy) => {
  const patch = validatePlatformPatch(body);
  for (const kind of BRANDING_KINDS) {
    const value = patch[`${kind}_url`];
    if (value) {
      if (isLocalBrandingUrl(value, kind)) continue;
      const config = await getCloudinaryConfig();
      if (!isOwnBrandingUrl(value, kind, config.cloud_name)) {throw invalid(`Invalid ${kind} image`);}
    }
  }
  const current = await getPlatformSettings();
  const next = { ...current, ...patch };

  // When the version number changes, archive the previous current release into history.
  if (patch.release) {
    const prev = current.release || {};
    const prevVersion = str(prev.version);
    const nextVersion = str(patch.release.version);
    let history = coerceReleaseHistory(
      patch.release_history !== undefined ? patch.release_history : current.release_history,
    );
    if (prevVersion && nextVersion && prevVersion !== nextVersion) {
      const archived = snapshotRelease(prev);
      if (archived) {
        history = [archived, ...history.filter((h) => h.version !== archived.version)].slice(
          0,
          RELEASE_HISTORY_MAX,
        );
      }
    }
    next.release_history = history;
  }

  await settingsRepository.upsertSetting(
    PLATFORM_SETTINGS_KEY,
    next,
    'Platform-wide portal settings',
    updatedBy,
  );
  await invalidatePlatformSettingsCache();
  return next;
};
