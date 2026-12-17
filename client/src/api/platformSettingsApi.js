import {
  APP_STAGE_LABELS,
  APP_STAGES,
  RELEASE_NOTES,
  RELEASE_VERSION,
  normalizeAppStage,
  resolveAppStage,
} from '@exam-view/shared';
import { apiClient } from './client';

const unwrap = (response) => response.data?.data ?? response.data;

const listOr = (value, fallback) => {
  if (Array.isArray(value)) return value.map(String).map((s) => s.trim()).filter(Boolean);
  if (value === undefined || value === null) return [...(fallback || [])];
  return [...(fallback || [])];
};

const defaultRelease = () => {
  const stage = resolveAppStage({
    appStage: typeof import.meta !== 'undefined' ? import.meta.env?.VITE_APP_STAGE : '',
    nodeEnv: import.meta.env?.DEV ? 'development' : 'production',
  });
  return {
    stage,
    version: RELEASE_VERSION,
    title: RELEASE_NOTES.title || '',
    date: RELEASE_NOTES.date || '',
    highlights: [...(RELEASE_NOTES.highlights || [])],
    known_issues: [...(RELEASE_NOTES.knownIssues || [])],
    caution: '',
  };
};

const mergeHistoryEntry = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const version = String(raw.version || '').trim();
  if (!version) return null;
  return {
    version,
    stage: normalizeAppStage(raw.stage) || 'development',
    title: String(raw.title || '').trim(),
    date: String(raw.date || '').trim(),
    highlights: listOr(raw.highlights, []),
    known_issues: listOr(raw.known_issues ?? raw.knownIssues, []),
    caution: String(raw.caution || '').trim(),
    archived_at: String(raw.archived_at || '').trim(),
  };
};

const mergeReleaseHistory = (raw) => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const entry = mergeHistoryEntry(item);
    if (!entry || seen.has(entry.version)) continue;
    seen.add(entry.version);
    out.push(entry);
  }
  return out;
};

export const PLATFORM_DEFAULTS = {
  portal_name: 'Exam View',
  support_email: '',
  logo_url: '',
  favicon_url: '',
  default_timezone: 'Asia/Kolkata',
  heading_font: '',
  maintenance: { enabled: false, message: '' },
  release: defaultRelease(),
  release_history: [],
};

export const RELEASE_STAGE_OPTIONS = APP_STAGES.map((value) => ({
  value,
  label: APP_STAGE_LABELS[value] || value,
}));

export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST - UTC+05:30)' },
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'America/New_York', label: 'America/New_York (EST - UTC-05:00)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST - UTC+00:00)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST - UTC+04:00)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT - UTC+08:00)' },
];

const mergeRelease = (raw) => {
  const base = defaultRelease();
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    stage: normalizeAppStage(r.stage) || base.stage,
    version: String(r.version || '').trim() || base.version,
    title: String(r.title || '').trim() || base.title,
    date: String(r.date || '').trim() || base.date,
    highlights: listOr(r.highlights, base.highlights),
    known_issues: listOr(r.known_issues ?? r.knownIssues, base.known_issues),
    caution: String(r.caution || '').trim(),
  };
};

export const fetchPlatformSettings = async () => {
  const data = unwrap(await apiClient.get('/settings/platform'));
  return {
    ...PLATFORM_DEFAULTS,
    ...data,
    maintenance: { ...PLATFORM_DEFAULTS.maintenance, ...(data?.maintenance || {}) },
    release: mergeRelease(data?.release),
    release_history: mergeReleaseHistory(data?.release_history),
  };
};

/** Public branding for login / tab icon — no auth required. */
export const fetchPublicBranding = async () => {
  const data = unwrap(await apiClient.get('/settings/platform/branding'));
  return {
    portal_name: data?.portal_name || PLATFORM_DEFAULTS.portal_name,
    logo_url: data?.logo_url || '',
    favicon_url: data?.favicon_url || '',
    heading_font: data?.heading_font || '',
  };
};

export const savePlatformSettings = async (settings) =>
  unwrap(await apiClient.put('/settings/platform', settings));

/** Short-lived signature so a super admin can upload the logo / favicon straight to Cloudinary. */
export const requestBrandingSignature = async (kind) =>
  unwrap(await apiClient.post('/settings/platform/branding/signature', { kind }));

/** Mirror a branding image into client/public/branding (same-origin static fallback). */
export const uploadLocalBranding = async (kind, file) => {
  const body = new FormData();
  body.append('kind', kind);
  body.append('file', file, file.name || `${kind}.webp`);
  return unwrap(await apiClient.post('/settings/platform/branding/local', body));
};

/** Remove the mirrored public branding file for a slot. */
export const deleteLocalBranding = async (kind) =>
  unwrap(await apiClient.delete(`/settings/platform/branding/local/${kind}`));
