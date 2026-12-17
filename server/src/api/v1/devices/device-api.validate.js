/**
 * device-api.validate.js
 * ─────────────────────
 * Pure input-validation helpers for the Device API service layer.
 * No I/O, no repository calls — only checks/sanitises user-supplied values.
 */
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES, isDeviceMasterViewKey } from '@exam-view/shared';
import { isValidTimeZone } from '../seq-views/seq-view-schedule.js';

// ─── Public constants ──────────────────────────────────────────────────────────
export const MIN_INTERVAL_MINUTES = 5;
export const SECRET_MASK = '••••••••';
export const SECRET_NAME = /pass|token|secret|key|auth|credential/i;
export const SAMPLE_ROWS = 3;

// ─── Private limits ───────────────────────────────────────────────────────────
const MAX_INTERVAL_MINUTES = 10080;
const MAX_HEADERS = 20;
const MAX_BODY_CHARS = 20000;
const MAX_PROPERTIES = 30;
const MAX_PROPERTY_VALUE = 2000;

// ─── Validation error factory ─────────────────────────────────────────────────
export const validationError = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);

// ─── View key ─────────────────────────────────────────────────────────────────
export const normalizeView = (view) => {
  const key = String(view || 'devices').trim() || 'devices';
  if (!isDeviceMasterViewKey(key)) throw validationError(`Unknown Device Master page: "${key}"`);
  return key;
};

// ─── Shift-name predicates (also used by fetch + import modules) ──────────────
export const isCurrentShiftFilterName = (name) =>
  /^(currentshift|current_shift)$/i.test(String(name || '').trim());

// ─── Header cleaning ──────────────────────────────────────────────────────────
export const cleanHeaders = (list) => {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw validationError('headers must be a list');
  if (list.length > MAX_HEADERS) throw validationError(`Use at most ${MAX_HEADERS} headers`);
  const seen = new Set();
  return list
    .map((h) => ({ name: String(h?.name ?? '').trim(), value: String(h?.value ?? '') }))
    .filter((h) => h.name || h.value)
    .map((h) => {
      if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(h.name)) throw validationError(`Invalid header name "${h.name}"`);
      if (/[\r\n]/.test(h.value)) throw validationError(`Invalid value for header "${h.name}"`);
      const lower = h.name.toLowerCase();
      if (seen.has(lower)) throw validationError(`Header "${h.name}" is listed twice`);
      seen.add(lower);
      return h;
    });
};

// ─── Property cleaning ────────────────────────────────────────────────────────
export const cleanProperties = (list) => {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw validationError('properties must be a list');
  if (list.length > MAX_PROPERTIES) throw validationError(`Use at most ${MAX_PROPERTIES} script properties`);
  const seen = new Set();
  return list
    .map((p) => ({ name: String(p?.name ?? '').trim(), value: String(p?.value ?? '') }))
    .filter((p) => p.name || p.value)
    .map((p) => {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(p.name)) throw validationError(`Invalid property name "${p.name}". Use letters, numbers and _`);
      if (p.value.length > MAX_PROPERTY_VALUE) throw validationError(`Value of "${p.name}" is too long`);
      if (seen.has(p.name)) throw validationError(`Property "${p.name}" is listed twice`);
      seen.add(p.name);
      return p;
    });
};

// ─── Schedule cleaning ────────────────────────────────────────────────────────
const cleanSchedule = (input) => {
  const enabled = input?.enabled === true;
  const type = ['interval', 'daily', 'weekly'].includes(input?.type) ? input.type : 'interval';

  const intervalMinutes = Math.round(Number(input?.intervalMinutes ?? 60));
  if (type === 'interval' && (!Number.isFinite(intervalMinutes) || intervalMinutes < MIN_INTERVAL_MINUTES || intervalMinutes > MAX_INTERVAL_MINUTES)) {
    throw validationError(`Interval must be between ${MIN_INTERVAL_MINUTES} minutes and 7 days`);
  }

  const time = String(input?.time ?? '09:00');
  if (type !== 'interval' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw validationError('Choose a valid time of day');

  const days = [...new Set((Array.isArray(input?.days) ? input.days : []).map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (type === 'weekly' && !days.length) throw validationError('Choose at least one day of the week');

  const timezone = String(input?.timezone || 'UTC');
  if (!isValidTimeZone(timezone)) throw validationError('Unknown time zone');

  return { enabled, type, intervalMinutes: Number.isFinite(intervalMinutes) ? intervalMinutes : 60, time, days, timezone };
};

// ─── Auth cleaning ────────────────────────────────────────────────────────────
const emptyAuth = () => ({
  enabled: false,
  url: '',
  method: 'POST',
  headers: [],
  body: '',
  username: '',
  password: '',
  tokenPath: 'token',
  tokenProperty: 'token',
});

/** Optional login call that runs before the data request and fills a script property (usually `token`). */
const cleanAuth = (input) => {
  const enabled = input?.enabled === true;
  if (!enabled) return emptyAuth();

  let url;
  try {
    url = new URL(String(input.url ?? '').trim());
  } catch {
    throw validationError('Enter a valid login URL');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw validationError('Only http and https login URLs are supported');
  if (url.username || url.password) throw validationError('Put login credentials in the Username / Password fields, not in the URL');

  const method = String(input.method || 'POST').toUpperCase();
  if (!['GET', 'POST'].includes(method)) throw validationError('Login method must be GET or POST');

  const body = String(input.body ?? '');
  if (body.length > MAX_BODY_CHARS) throw validationError('Login body is too large');
  if (method === 'POST' && body.trim()) {
    try {
      JSON.parse(body);
    } catch {
      throw validationError('Login body must be valid JSON');
    }
  }

  const tokenPath = String(input.tokenPath ?? 'token').trim();
  if (!tokenPath || !/^[\w$-]+(\.[\w$-]+)*$/.test(tokenPath)) {
    throw validationError('Token path looks like token or data.token');
  }

  const tokenProperty = String(input.tokenProperty ?? 'token').trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(tokenProperty)) {
    throw validationError(`Invalid token property name "${tokenProperty}"`);
  }

  return {
    enabled: true,
    url: url.toString(),
    method,
    headers: cleanHeaders(input.headers),
    body,
    username: String(input.username ?? ''),
    password: String(input.password ?? ''),
    tokenPath,
    tokenProperty,
  };
};

// ─── Aadhaar / exam-mode cleaning ────────────────────────────────────────────
/** Training modal: TrustView `type` strings for each Aadhaar mode. */
export const cleanAadhaarTypes = (input) => {
  const src = input && typeof input === 'object' ? input : {};
  const one = (v) => String(v ?? '').trim().slice(0, 120);
  return { aadhaar: one(src.aadhaar), non_aadhaar: one(src.non_aadhaar) };
};

/** Param: whether this exam is Aadhaar or Non Aadhaar (default Non Aadhaar). */
export const cleanExamAadhaar = (value) => {
  const v = String(value ?? '').trim().toLowerCase();
  return v === 'aadhaar' ? 'aadhaar' : 'non_aadhaar';
};

// ─── Full config cleaning ─────────────────────────────────────────────────────
export const cleanConfig = (input = {}) => {
  let url;
  try {
    url = new URL(String(input.url ?? '').trim());
  } catch {
    throw validationError('Enter a valid API URL');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw validationError('Only http and https URLs are supported');
  if (url.username || url.password) throw validationError('Put credentials in a header, not in the URL');

  const method = String(input.method || 'GET').toUpperCase();
  if (!['GET', 'POST'].includes(method)) throw validationError('Method must be GET or POST');

  const body = String(input.body ?? '');
  if (body.length > MAX_BODY_CHARS) throw validationError('Request body is too large');
  if (method === 'POST' && body.trim()) {
    try {
      JSON.parse(body);
    } catch {
      throw validationError('Request body must be valid JSON');
    }
  }

  const dataPath = String(input.dataPath ?? '').trim();
  if (dataPath && !/^[\w$-]+(\.[\w$-]+)*$/.test(dataPath)) throw validationError('Data path looks like data.items');

  const mode = input.mode === 'replace' ? 'replace' : 'append';
  return {
    url: url.toString(),
    method,
    headers: cleanHeaders(input.headers),
    body,
    dataPath,
    mode,
    properties: cleanProperties(input.properties),
    auth: cleanAuth(input.auth),
    schedule: cleanSchedule(input.schedule),
    /** Param-owned: this exam is Aadhaar or Non Aadhaar. */
    examAadhaar: cleanExamAadhaar(input.examAadhaar),
    /** Training-owned: TrustView `type` per mode (ignored when saving Param). */
    aadhaarTypes: cleanAadhaarTypes(input.aadhaarTypes),
  };
};

// ─── Secret masking / restoring ───────────────────────────────────────────────
/** Stored header values are never sent back to the browser; the form echoes this instead. */
export const mask = (config) =>
  config
    ? {
      ...config,
      headers: (config.headers || []).map((h) => ({ ...h, value: h.value ? SECRET_MASK : '' })),
      properties: (config.properties || []).map((p) => (SECRET_NAME.test(p.name) && p.value ? { ...p, value: SECRET_MASK } : p)),
      auth: config.auth
        ? {
          ...config.auth,
          password: config.auth.password ? SECRET_MASK : '',
          headers: (config.auth.headers || []).map((h) => ({ ...h, value: h.value ? SECRET_MASK : '' })),
        }
        : config.auth,
    }
    : null;

/** Masked values keep the secret that is already stored under the same name. */
const restoreMasked = (list, stored, key) => {
  const byName = new Map((stored?.[key] || []).map((h) => [h.name.toLowerCase(), h.value]));
  return list.map((h) => (h.value === SECRET_MASK ? { ...h, value: byName.get(h.name.toLowerCase()) ?? '' } : h));
};

export const withRestored = (body, stored) => {
  const restored = {
    ...body,
    headers: restoreMasked(cleanHeaders(body.headers), stored, 'headers'),
    properties: restoreMasked(cleanProperties(body.properties), stored, 'properties'),
  };
  if (body.auth) {
    restored.auth = {
      ...body.auth,
      password: body.auth.password === SECRET_MASK ? stored?.auth?.password || '' : body.auth.password,
      headers: restoreMasked(cleanHeaders(body.auth.headers), stored?.auth, 'headers'),
    };
  }
  return restored;
};
