/**
 * AI Calling ↔ other portal (POST push + GET pull, can run at the same time).
 *
 * Settings live in the global `system_settings` collection (key `ai_calling_portal`).
 * Rows come from `exam_calling_rows` (the same rows the AI Calling tab shows).
 */
import {
  AI_CALLING_VIEW,
  CENTER_CODE_KEY,
  ERROR_CODES,
  EXAM_DATE_KEY,
  callingPhoneFieldKeys,
  isSharedImportedField,
  normalizeCallingPhone,
} from '@exam-view/shared';

/**
 * Row identity shared by POST and GET:
 * - row_id : MongoDB row id (`id`) — exact, survives edits to any column
 * - fields : a combination of columns (e.g. center_code + exam_date + phone)
 */
export const MATCH_MODES = Object.freeze(['row_id', 'fields']);
const DEFAULT_MATCH_MODE = 'row_id';
const DEFAULT_MATCH_FIELDS = Object.freeze([CENTER_CODE_KEY, EXAM_DATE_KEY]);
const MAX_MATCH_FIELDS = 6;
const SAFE_FIELD_KEY = /^[A-Za-z0-9_]{1,80}$/;

const sanitizeMatchFields = (raw) => {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const k of list) {
    const key = String(k ?? '').trim();
    if (!SAFE_FIELD_KEY.test(key) || out.includes(key)) continue;
    out.push(key);
    if (out.length >= MAX_MATCH_FIELDS) break;
  }
  return out;
};
import { AppError } from '../../../core/errors.js';
import { getSetting, upsertSetting } from '../settings/settings.repository.js';
import * as examRepo from '../exam-tables/exam-table.repository.js';
import * as callingRepo from '../exam-tables/exam-calling.repository.js';
import { onCallingChanged } from '../exam-tables/calling-change.bus.js';
import { validationError } from '../exam-tables/exam-table.service.shared.js';

export const AI_CALLING_PORTAL_KEY = 'ai_calling_portal';
export const POST_TRIGGERS = Object.freeze(['on_save', 'manual', 'scheduled']);
export const GET_TRIGGERS = Object.freeze(['manual', 'scheduled']);

const DEFAULT_POST_TRIGGER = 'on_save';
const DEFAULT_GET_TRIGGER = 'manual';
const DEFAULT_INTERVAL_MINUTES = 15;
const MAX_INTERVAL_MINUTES = 1440;
const ON_SAVE_DEBOUNCE_MS = 2000;
const SCHEDULER_TICK_MS = 60 * 1000;
const HTTP_TIMEOUT_MS = 20 * 1000;

const str = (v) => (v == null ? '' : String(v).trim());

const clampInterval = (raw) => {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return DEFAULT_INTERVAL_MINUTES;
  return Math.min(MAX_INTERVAL_MINUTES, Math.max(1, n));
};

const isHttpUrl = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

/** Raw stored config (includes the API key — server-side only). */
const readStoredConfig = async () => {
  const row = await getSetting(AI_CALLING_PORTAL_KEY);
  const v = row?.setting_value && typeof row.setting_value === 'object' ? row.setting_value : {};
  const postUrl = str(v.post_url ?? v.endpoint_url);
  const getUrl = str(v.get_url);
  return {
    row,
    portal_name: str(v.portal_name),
    api_key: str(v.api_key),
    post_enabled: v.post_enabled !== undefined ? Boolean(v.post_enabled) : Boolean(postUrl),
    post_url: postUrl,
    post_trigger: POST_TRIGGERS.includes(v.post_trigger ?? v.trigger)
      ? (v.post_trigger ?? v.trigger)
      : DEFAULT_POST_TRIGGER,
    post_interval_minutes: clampInterval(
      v.post_interval_minutes ?? v.interval_minutes ?? DEFAULT_INTERVAL_MINUTES,
    ),
    get_enabled: v.get_enabled !== undefined ? Boolean(v.get_enabled) : Boolean(getUrl),
    get_url: getUrl,
    get_trigger: GET_TRIGGERS.includes(v.get_trigger) ? v.get_trigger : DEFAULT_GET_TRIGGER,
    get_interval_minutes: clampInterval(v.get_interval_minutes ?? DEFAULT_INTERVAL_MINUTES),
    match_mode: MATCH_MODES.includes(v.match_mode) ? v.match_mode : DEFAULT_MATCH_MODE,
    match_fields: v.match_fields !== undefined
      ? sanitizeMatchFields(v.match_fields)
      : [...DEFAULT_MATCH_FIELDS],
  };
};

/** Public view for the Settings modal — the API key is never returned, only whether it is set. */
export const getAiCallingPortalSettings = async () => {
  const cfg = await readStoredConfig();
  return {
    portal_name: cfg.portal_name,
    post_enabled: cfg.post_enabled,
    post_url: cfg.post_url,
    post_trigger: cfg.post_trigger,
    post_interval_minutes: cfg.post_interval_minutes,
    get_enabled: cfg.get_enabled,
    get_url: cfg.get_url,
    get_trigger: cfg.get_trigger,
    get_interval_minutes: cfg.get_interval_minutes,
    match_mode: cfg.match_mode,
    match_fields: cfg.match_fields,
    api_key_set: Boolean(cfg.api_key),
    api_key_last4: cfg.api_key ? cfg.api_key.slice(-4) : '',
    updated_at: cfg.row?.updated_at ?? null,
    updated_by: cfg.row?.updated_by ?? null,
  };
};

/** Partial update. Empty `api_key` keeps the saved key; `clear_api_key: true` removes it. */
export const saveAiCallingPortalSettings = async (body, userId) => {
  const current = await readStoredConfig();
  const b = body && typeof body === 'object' ? body : {};

  const portal_name = str(b.portal_name ?? current.portal_name).slice(0, 120);

  const post_enabled = b.post_enabled !== undefined ? Boolean(b.post_enabled) : current.post_enabled;
  const post_url = str(b.post_url ?? b.endpoint_url ?? current.post_url);
  if (post_url && !isHttpUrl(post_url)) {
    throw validationError('POST Endpoint URL must start with http:// or https://');
  }
  const post_trigger = b.post_trigger ?? b.trigger ?? current.post_trigger;
  if (!POST_TRIGGERS.includes(post_trigger)) {
    throw validationError('Choose a valid POST trigger: on save, manual, or scheduled');
  }
  if (b.post_interval_minutes != null && !Number.isFinite(Number(b.post_interval_minutes))) {
    throw validationError('POST interval must be a number of minutes');
  }
  const post_interval_minutes = clampInterval(
    b.post_interval_minutes ?? b.interval_minutes ?? current.post_interval_minutes,
  );

  const get_enabled = b.get_enabled !== undefined ? Boolean(b.get_enabled) : current.get_enabled;
  const get_url = str(b.get_url ?? current.get_url);
  if (get_url && !isHttpUrl(get_url)) {
    throw validationError('GET Endpoint URL must start with http:// or https://');
  }
  const get_trigger = b.get_trigger ?? current.get_trigger;
  if (!GET_TRIGGERS.includes(get_trigger)) {
    throw validationError('Choose a valid GET trigger: manual or scheduled');
  }
  if (b.get_interval_minutes != null && !Number.isFinite(Number(b.get_interval_minutes))) {
    throw validationError('GET interval must be a number of minutes');
  }
  const get_interval_minutes = clampInterval(b.get_interval_minutes ?? current.get_interval_minutes);

  const match_mode = b.match_mode ?? current.match_mode;
  if (!MATCH_MODES.includes(match_mode)) {
    throw validationError('Row identity must be "row_id" or "fields"');
  }
  const match_fields =
    b.match_fields !== undefined ? sanitizeMatchFields(b.match_fields) : current.match_fields;
  if (match_mode === 'fields' && !match_fields.length) {
    throw validationError('Pick at least one column for the row identity combination');
  }

  let api_key = current.api_key;
  if (b.clear_api_key === true) api_key = '';
  else if (str(b.api_key)) api_key = str(b.api_key);

  await upsertSetting(
    AI_CALLING_PORTAL_KEY,
    {
      portal_name,
      api_key,
      post_enabled,
      post_url,
      post_trigger,
      post_interval_minutes,
      get_enabled,
      get_url,
      get_trigger,
      get_interval_minutes,
      match_mode,
      match_fields,
    },
    'AI Calling ↔ other portal POST/GET settings',
    userId,
  );
  return getAiCallingPortalSettings();
};

/* ── POST (Push to other portal) ─────────────────────────────────────────────────────── */

const normalizeMatchPart = (value, isPhone) => {
  let v = value;
  if (v instanceof Date) v = v.toISOString();
  if (Array.isArray(v)) v = v.join(',');
  if (isPhone) return normalizeCallingPhone(v);
  return str(v).toLowerCase();
};

/** Joined identity for one row's values, or '' when any part is blank. */
const buildMatchKey = (values, matchFields, phoneKeySet) => {
  const bag = values && typeof values === 'object' ? values : {};
  const parts = [];
  for (const key of matchFields) {
    const part = normalizeMatchPart(bag[key], phoneKeySet.has(key));
    if (!part) return '';
    parts.push(part);
  }
  return parts.join('|');
};

/** Rows for one exam: the AI Calling view's columns, hidden rows skipped, plus the row identity. */
export const buildAiCallingPayload = async (examId, cfg) => {
  const table = await examRepo.findTableByExamId(examId);
  if (!table) throw validationError('This exam has no table yet');
  const fields = await examRepo.listFields(table.id, AI_CALLING_VIEW);
  const keys = fields.map((f) => f.key);
  const phoneKeySet = new Set(callingPhoneFieldKeys(fields));
  const byFields = cfg?.match_mode === 'fields';
  const matchFields = cfg?.match_fields || [];
  const rows = await callingRepo.listAllLite(examId, fields);
  return rows
    .filter((r) => !r.hidden)
    .map((r) => {
      const values = {};
      keys.forEach((k) => {
        if (Object.prototype.hasOwnProperty.call(r.values || {}, k)) values[k] = r.values[k];
      });
      return {
        id: r.id,
        match_key: byFields ? buildMatchKey(r.values, matchFields, phoneKeySet) || null : r.id,
        ...(byFields
          ? { match: Object.fromEntries(matchFields.map((k) => [k, r.values?.[k] ?? null])) }
          : {}),
        natural_key: r.naturalKey || null,
        date_id: r.dateId || null,
        values,
      };
    });
};

/** Sends the exam's AI Calling rows to the configured POST endpoint. */
export const pushAiCallingRows = async (examId, { source = 'manual' } = {}) => {
  const cfg = await readStoredConfig();
  if (!cfg.post_url) {
    throw validationError('Set the POST Endpoint URL in AI Calling settings first');
  }
  const rows = await buildAiCallingPayload(examId, cfg);
  const body = {
    exam_id: String(examId),
    portal_name: cfg.portal_name || null,
    source,
    match_mode: cfg.match_mode,
    ...(cfg.match_mode === 'fields' ? { match_fields: cfg.match_fields } : {}),
    pushed_at: new Date().toISOString(),
    row_count: rows.length,
    rows,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
  try {
    const res = await fetch(cfg.post_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.api_key ? { Authorization: `Bearer ${cfg.api_key}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new AppError(
        `The other portal answered ${res.status} on POST. Nothing was confirmed.`,
        502,
        ERROR_CODES.INTERNAL_ERROR,
      );
    }
    return { ok: true, status: res.status, row_count: rows.length, pushed_at: body.pushed_at };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new AppError('The other portal did not respond to POST in time.', 502, ERROR_CODES.INTERNAL_ERROR);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
};

/* ── GET (Pull from other portal) ────────────────────────────────────────────────────── */

const extractIncomingRows = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.rows)) return payload.rows;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.rows)) return payload.data.rows;
  return [];
};

/** Avoids re-triggering on_save POST when a GET pull writes into exam_calling_rows. */
const pullingExams = new Set();

/** Fetches rows from the GET endpoint and updates matching `exam_calling_rows`. */
export const pullAiCallingRows = async (examId, { source = 'manual', userId = null } = {}) => {
  const cfg = await readStoredConfig();
  if (!cfg.get_url) {
    throw validationError('Set the GET Endpoint URL in AI Calling settings first');
  }
  const table = await examRepo.findTableByExamId(examId);
  if (!table) throw validationError('This exam has no table yet');
  const fields = await examRepo.listFields(table.id, AI_CALLING_VIEW);
  const phoneKeySet = new Set(callingPhoneFieldKeys(fields));
  const byFields = cfg.match_mode === 'fields';
  const matchFields = cfg.match_fields;
  // GET only writes AI Calling's own columns — never imported (BCL / BOC …) or identity columns.
  const writableKeys = new Set(
    fields
      .filter((f) => f?.key && !isSharedImportedField(f) && !str(f.sharedFromLabel))
      .map((f) => String(f.key))
      .filter((k) => !(byFields && matchFields.includes(k))),
  );

  const url = new URL(cfg.get_url);
  if (!url.searchParams.has('exam_id')) url.searchParams.set('exam_id', String(examId));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
  let incoming;
  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(cfg.api_key ? { Authorization: `Bearer ${cfg.api_key}` } : {}),
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new AppError(
        `The other portal answered ${res.status} on GET.`,
        502,
        ERROR_CODES.INTERNAL_ERROR,
      );
    }
    const json = await res.json();
    incoming = extractIncomingRows(json);
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new AppError('The other portal did not respond to GET in time.', 502, ERROR_CODES.INTERNAL_ERROR);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!incoming.length) {
    return { ok: true, received: 0, matched: 0, updated: 0, source, pulled_at: new Date().toISOString() };
  }

  const existing = await callingRepo.listAllLite(examId, fields);
  const byId = new Map();
  const byNaturalKey = new Map();
  /** Same combination can sit on several slots (same person, one center) — all are updated. */
  const byMatchKey = new Map();

  for (const row of existing) {
    byId.set(String(row.id), row);
    if (row.naturalKey) byNaturalKey.set(String(row.naturalKey), row);
    if (byFields) {
      const k = buildMatchKey(row.values, matchFields, phoneKeySet);
      if (!k) continue;
      if (!byMatchKey.has(k)) byMatchKey.set(k, []);
      byMatchKey.get(k).push(row);
    }
  }

  const patches = [];
  let unmatched = 0;
  for (const item of incoming) {
    if (!item || typeof item !== 'object') continue;
    const bag = item.values && typeof item.values === 'object' ? item.values : item;

    let targets = [];
    if (byFields) {
      const echoed = str(item.match_key).toLowerCase();
      const key =
        echoed ||
        buildMatchKey({ ...bag, ...(item.match && typeof item.match === 'object' ? item.match : {}) }, matchFields, phoneKeySet);
      targets = (key && byMatchKey.get(key)) || [];
    } else {
      const rawId = str(item.match_key ?? item.id ?? item._id ?? item.row_id);
      const rawNat = str(item.natural_key ?? item.naturalKey);
      const hit = (rawId && byId.get(rawId)) || (rawNat && byNaturalKey.get(rawNat)) || null;
      if (hit) targets = [hit];
    }
    if (!targets.length) {
      unmatched += 1;
      continue;
    }

    const patchValues = {};
    for (const [k, val] of Object.entries(bag)) {
      if (writableKeys.has(k)) patchValues[k] = val;
    }
    if (!Object.keys(patchValues).length) continue;
    targets.forEach((t) => patches.push({ id: t.id, values: patchValues }));
  }

  let updated = 0;
  if (patches.length) {
    const eid = String(examId);
    pullingExams.add(eid);
    try {
      updated = await callingRepo.updateRowsIndividual(examId, fields, patches, userId);
    } finally {
      pullingExams.delete(eid);
    }
  }

  return {
    ok: true,
    received: incoming.length,
    matched: patches.length,
    unmatched,
    updated,
    match_mode: cfg.match_mode,
    source,
    pulled_at: new Date().toISOString(),
  };
};

/* ── Background triggers (POST + GET can both run) ───────────────────────────────────── */

const dirtyExamIds = new Set();
const knownExamIds = new Set();
const onSaveTimers = new Map();
let lastScheduledPost = 0;
let lastScheduledGet = 0;
let started = false;

const pushInBackground = async (examId, source) => {
  try {
    await pushAiCallingRows(examId, { source });
    dirtyExamIds.delete(examId);
  } catch (err) {
    console.error(`[ai-calling-portal] POST ${source} failed for exam ${examId}:`, err?.message || err);
  }
};

const pullInBackground = async (examId, source) => {
  try {
    await pullAiCallingRows(examId, { source });
  } catch (err) {
    console.error(`[ai-calling-portal] GET ${source} failed for exam ${examId}:`, err?.message || err);
  }
};

const scheduleOnSave = (examId) => {
  clearTimeout(onSaveTimers.get(examId));
  onSaveTimers.set(
    examId,
    setTimeout(() => {
      onSaveTimers.delete(examId);
      pushInBackground(examId, 'on_save');
    }, ON_SAVE_DEBOUNCE_MS),
  );
};

const runScheduledTick = async () => {
  const cfg = await readStoredConfig();
  const now = Date.now();

  if (
    cfg.post_enabled &&
    cfg.post_trigger === 'scheduled' &&
    cfg.post_url &&
    dirtyExamIds.size &&
    now - lastScheduledPost >= cfg.post_interval_minutes * 60 * 1000
  ) {
    lastScheduledPost = now;
    for (const examId of [...dirtyExamIds]) {
      await pushInBackground(examId, 'scheduled');
    }
  }

  if (
    cfg.get_enabled &&
    cfg.get_trigger === 'scheduled' &&
    cfg.get_url &&
    knownExamIds.size &&
    now - lastScheduledGet >= cfg.get_interval_minutes * 60 * 1000
  ) {
    lastScheduledGet = now;
    for (const examId of [...knownExamIds]) {
      await pullInBackground(examId, 'scheduled');
    }
  }
};

/** Call once at server start. Safe to call repeatedly. */
export const startAiCallingPortalSync = () => {
  if (started) return;
  started = true;

  onCallingChanged((examId) => {
    knownExamIds.add(examId);
    if (pullingExams.has(String(examId))) return;
    dirtyExamIds.add(examId);
    readStoredConfig()
      .then((cfg) => {
        if (cfg.post_enabled && cfg.post_trigger === 'on_save' && cfg.post_url) {
          scheduleOnSave(examId);
        }
      })
      .catch((err) => console.error('[ai-calling-portal] could not read settings:', err?.message || err));
  });

  const timer = setInterval(() => {
    runScheduledTick().catch((err) =>
      console.error('[ai-calling-portal] scheduled tick failed:', err?.message || err),
    );
  }, SCHEDULER_TICK_MS);
  timer.unref?.();
};
