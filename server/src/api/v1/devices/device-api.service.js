/**
 * device-api.service.js
 * ─────────────────────
 * Thin orchestrator — config I/O + public API surface.
 *
 * Consumers (device.controller.js, device-sync.job.js) import exclusively from this
 * file; the split modules below are implementation details.
 *
 * Sub-modules:
 *   device-api.validate.js  — input sanitisation helpers (no I/O)
 *   device-api.fetch.js     — HTTP transport + multi-shift TrustView logic
 *   device-api.import.js    — response mapping, field resolution, sync runners
 */
import * as repo from './device-fields.repository.js';
import { logger } from '../../../core/logger.js';
import { AppError } from '../../../core/errors.js';
import {
  ERROR_CODES,
  isEnrollmentRawTab,
  isEnrollmentSourceTab,
  resolveEnrollmentSourceKey,
  enrollmentSourceByKey,
  summarizeTrainingRows,
  SCAN_BUT_NOT_ENROLL_VIEW,
  SCAN_BUT_NOT_ENROLL_FIELDS,
} from '@exam-view/shared';
import { nextRunAt } from '../seq-views/seq-view-schedule.js';

// ─── Re-export public constants ───────────────────────────────────────────────
export {
  MIN_INTERVAL_MINUTES,
  SECRET_MASK,
} from './device-api.validate.js';

import {
  SECRET_NAME,
  SECRET_MASK,
  validationError,
  cleanConfig,
  withRestored,
  mask,
  normalizeView,
  cleanExamAadhaar,
  cleanAadhaarTypes,
  isCurrentShiftFilterName,
  SAMPLE_ROWS,
} from './device-api.validate.js';

import { callApi, TS_PARAM_ROW_KEY } from './device-api.fetch.js';
import { loadParamShiftsFromToken, previewParamShiftsFromToken } from './device-api.shifts.js';
import {
  previewScanButNotEnroll,
  withScanShiftIdsFromParam,
  withScanShiftProperties,
} from './device-api.scan.js';

import {
  getFieldsForView as _getFieldsForView,
  withTrainingReportType,
  withEnrollmentSourceType,
  enforceEnrollmentRawFetchRules,
  fieldsForSyncOrTest,
  pickItems,
  mapItems,
  runSync,
} from './device-api.import.js';

// ─── Re-export getFieldsForView (public API) ──────────────────────────────────
export const getFieldsForView = _getFieldsForView;

// ─── Shared-connection merge helpers (config-layer only) ──────────────────────
/** True when the tab's own Variables list includes currentshift / current_shift. */
const hasOwnCurrentShiftProperty = (properties) =>
  (Array.isArray(properties) ? properties : []).some((p) => isCurrentShiftFilterName(p?.name));

/**
 * Report tabs share Param's connection: url, headers, auth/login, and token.
 * The tab only overrides report variables (type, shift, …) and import/schedule prefs.
 *
 * `currentshift` inheritance:
 *   - Param Variables `currentshift` is the default for report fetches.
 *   - A report overrides only when its own saved Variables include `currentshift`
 *     (add it on that tab's API settings for a manual one-off shift / all-ES).
 *   - `forUi: true` hides Param's inherited currentshift so the report form only
 *     shows an override the user explicitly added.
 */
const mergeSharedConnection = (shared, viewConfig, viewKey, { forUi = false } = {}) => {
  if (!shared) return viewConfig || null;
  if (!viewConfig || viewKey === 'devices') return shared;

  const ownProps = Array.isArray(viewConfig.properties) ? viewConfig.properties : [];
  const ownHasCurrentShift = hasOwnCurrentShiftProperty(ownProps);

  const byName = new Map();
  for (const p of Array.isArray(shared.properties) ? shared.properties : []) {
    const name = String(p?.name || '').trim();
    if (!name) continue;
    // UI: do not surface Param's currentshift as if it belonged to this report.
    if (forUi && isCurrentShiftFilterName(name)) continue;
    // Fetch: Param currentshift is the default until the report owns an override.
    if (!forUi && isCurrentShiftFilterName(name) && ownHasCurrentShift) continue;
    byName.set(name, { ...p, name });
  }
  for (const p of ownProps) {
    const name = String(p?.name || '').trim();
    if (!name) continue;
    const lower = name.toLowerCase();
    // Connection secrets always come from Param — a stale report-tab token must never win.
    if (lower === 'token' || lower === 'password') continue;
    if (String(p.value || '') === SECRET_MASK) continue;
    byName.set(name, { ...p, name });
  }

  return {
    ...shared,
    properties: [...byName.values()],
    dataPath: viewConfig.dataPath ?? shared.dataPath,
    mode: viewConfig.mode ?? shared.mode,
    schedule: viewConfig.schedule ?? shared.schedule,
    // Connection always from Param.
    url: shared.url,
    method: shared.method,
    headers: shared.headers,
    body: shared.body,
    auth: shared.auth,
    examAadhaar: cleanExamAadhaar(shared.examAadhaar),
    // Training (and similar) own the type strings; fall back to anything left on Param.
    aadhaarTypes: cleanAadhaarTypes(viewConfig?.aadhaarTypes ?? shared?.aadhaarTypes),
  };
};

// ─── Config load helpers ──────────────────────────────────────────────────────
/** Load saved config for a tab, always layered on Param's shared connection for report tabs. */
const loadStoredConfig = async (viewKey, { forUi = false } = {}) => {
  const key = normalizeView(viewKey);
  if (key === 'devices') return repo.getApiConfig();
  const [shared, own] = await Promise.all([repo.getApiConfig(), repo.getApiConfigForView(key)]);
  return mergeSharedConnection(shared, own, key, { forUi });
};

const withState = async (config) => (config ? { ...mask(config), status: await repo.getSyncState() } : null);

const nextRunFrom = (schedule, from = Date.now()) => nextRunAt(schedule, from);

// ─── Public API ───────────────────────────────────────────────────────────────
export const getApiConfig = async (view = 'devices', examId = '') => {
  const key = normalizeView(view);
  // Report UI: hide Param's currentshift unless this tab added its own override.
  let stored = await loadStoredConfig(key, { forUi: key !== 'devices' });
  // Training type is always derived from Param exam Aadhaar / Non Aadhaar — never a stale saved value.
  if (key === 'training' && stored) stored = withTrainingReportType(stored);
  if (key === SCAN_BUT_NOT_ENROLL_VIEW && stored) {
    stored = await withScanShiftIdsFromParam(stored, examId);
  }
  return withState(stored || null);
};

/**
 * Return one stored secret so an admin can view it in the UI.
 * Config GETs stay masked; reveal is opt-in and scoped to a single field.
 */
export const revealApiSecret = async (view = 'devices', kind = 'property', name = '') => {
  const config = await loadStoredConfig(normalizeView(view));
  if (!config) throw new AppError('No API settings saved yet.', 404, ERROR_CODES.NOT_FOUND);

  const k = String(kind || '').trim().toLowerCase();
  const n = String(name || '').trim().toLowerCase();
  const findNamed = (list) => (list || []).find((item) => String(item?.name || '').trim().toLowerCase() === n);

  if (k === 'auth.password' || k === 'password') {
    const value = String(config.auth?.password || '');
    if (!value) throw validationError('No login password is saved.');
    return { kind: 'auth.password', name: 'password', value };
  }

  if (k === 'property' || k === 'properties') {
    if (!n) throw validationError('Variable name is required.');
    const prop = findNamed(config.properties);
    if (!prop?.value) throw validationError(`No saved value for "${name}".`);
    if (!SECRET_NAME.test(prop.name)) throw validationError(`"${prop.name}" is not a secret variable.`);
    return { kind: 'property', name: prop.name, value: String(prop.value) };
  }

  if (k === 'header' || k === 'headers') {
    if (!n) throw validationError('Header name is required.');
    const header = findNamed(config.headers);
    if (!header?.value) throw validationError(`No saved value for header "${name}".`);
    return { kind: 'header', name: header.name, value: String(header.value) };
  }

  if (k === 'auth.header' || k === 'auth.headers') {
    if (!n) throw validationError('Header name is required.');
    const header = findNamed(config.auth?.headers);
    if (!header?.value) throw validationError(`No saved value for login header "${name}".`);
    return { kind: 'auth.header', name: header.name, value: String(header.value) };
  }

  throw validationError('Unknown secret kind. Use property, header, auth.password, or auth.header.');
};

export const saveApiConfig = async (body = {}, userId, view = 'devices') => {
  const key = normalizeView(view);
  if (key === 'devices') {
    const stored = await repo.getApiConfig();
    const config = cleanConfig(withRestored(body, stored));
    // Param owns exam Aadhaar mode only — type strings live on Training.
    config.aadhaarTypes = cleanAadhaarTypes({});
    await repo.saveApiConfig(config, userId);
    const changed = JSON.stringify(stored?.schedule ?? null) !== JSON.stringify(config.schedule);
    if (changed) await repo.saveSyncState({ next_run_at: nextRunFrom(config.schedule) });
    return withState(config);
  }

  const [shared, stored] = await Promise.all([repo.getApiConfig(), repo.getApiConfigForView(key)]);
  const restored = cleanConfig(withRestored(body, stored || shared));
  // Persist report-tab overrides only; connection + examAadhaar stay owned by Param.
  // Drop token/password so old copies on this tab cannot override Param later.
  const reportProperties = (restored.properties || []).filter((p) => {
    const lower = String(p?.name || '').trim().toLowerCase();
    if (lower === 'token' || lower === 'password') return false;
    // Training `type` is derived at fetch time from Param examAadhaar — do not persist a stale value.
    if (key === 'training' && lower === 'type') return false;
    return true;
  });
  const toSave = {
    url: shared?.url || restored.url,
    method: shared?.method || restored.method,
    headers: shared?.headers || restored.headers,
    body: shared?.body || restored.body,
    auth: shared?.auth || restored.auth,
    properties: reportProperties,
    dataPath: restored.dataPath,
    mode: restored.mode,
    schedule: restored.schedule,
    aadhaarTypes: cleanAadhaarTypes(restored.aadhaarTypes),
  };
  await repo.saveApiConfigForView(key, toSave, userId);
  // Return UI-shaped merge (Param currentshift stays inherited, not shown as this tab's).
  let merged = mergeSharedConnection(shared, toSave, key, { forUi: true });
  if (key === 'training' && merged) merged = withTrainingReportType(merged);
  if (key === SCAN_BUT_NOT_ENROLL_VIEW && merged) merged = withScanShiftProperties(merged);
  return withState(merged);
};

/** Resolve config for a test/sync run — form body takes precedence over stored config. */
const resolveConfig = async (body, view = 'devices') => {
  const key = normalizeView(view);
  const stored = await loadStoredConfig(key);
  if (body && Object.keys(body).length) {
    const restored = cleanConfig(withRestored(body, stored));
    if (key === 'devices') return restored;
    const shared = await repo.getApiConfig();
    if (!shared) throw validationError('Set up the shared connection on Param first (gear → Login / token).');
    return mergeSharedConnection(shared, restored, key);
  }
  if (!stored) {
    throw validationError(
      key === 'devices'
        ? 'Set up the API request first'
        : 'Set up the shared connection on Param first (gear → Login / token).',
    );
  }
  return stored;
};

/** Dry run with the form's current values (saved or not); nothing is written. */
export const testApiConfig = async (body, view = 'devices', examId = '') => {
  const viewKey = normalizeView(view);
  let resolved = await resolveConfig(body, viewKey);
  if (viewKey === 'training') resolved = withTrainingReportType(resolved);
  else resolved = withEnrollmentSourceType(resolved, viewKey);
  if (viewKey === 'devices') return previewParamShiftsFromToken(resolved);
  if (viewKey === SCAN_BUT_NOT_ENROLL_VIEW) {
    const compared = await previewScanButNotEnroll(resolved, examId);
    return {
      status: 200,
      itemCount: (compared.summary.shift1Rows || 0) + (compared.summary.shift2Rows || 0),
      importableRows: compared.rows.length,
      responseKeys: SCAN_BUT_NOT_ENROLL_FIELDS.map((field) => field.key),
      matchedKeys: SCAN_BUT_NOT_ENROLL_FIELDS.map((field) => field.label),
      unmatchedKeys: [],
      fieldCount: SCAN_BUT_NOT_ENROLL_FIELDS.length,
      sample: compared.rows.slice(0, SAMPLE_ROWS),
      skippedShifts: [],
      scanSummary: compared.summary,
    };
  }
  const [{ status, json, skippedShifts }, fields] = await Promise.all([
    callApi(resolved, {
      examId,
      paramRowKey: viewKey === 'training' ? TS_PARAM_ROW_KEY : '',
      paramCatalog: viewKey === 'devices',
    }),
    fieldsForSyncOrTest(viewKey, resolved),
  ]);
  const items = pickItems(json, resolved.dataPath);
  const { rows, matched, unmatched } = mapItems(items, fields);
  const sourceKey = isEnrollmentSourceTab(viewKey) ? resolveEnrollmentSourceKey(viewKey) : null;
  let summaryPreview;
  if (viewKey === 'training' && items.length) {
    // Prefer raw TrustView items (Device / Device ID / BioDevice headers) over mapped rows.
    const summary = summarizeTrainingRows(items);
    summaryPreview = {
      rawRows: items.length,
      summaryRows: summary.length,
      sample: summary.slice(0, SAMPLE_ROWS),
    };
  }
  return {
    status,
    itemCount: items.length,
    importableRows: viewKey === 'training' ? summaryPreview?.summaryRows ?? 0 : rows.length,
    responseKeys: [...new Set(items.slice(0, 50).flatMap((i) => Object.keys(i)))],
    matchedKeys: matched,
    unmatchedKeys: unmatched,
    fieldCount: fields.length,
    sample: items.slice(0, SAMPLE_ROWS),
    skippedShifts: skippedShifts || [],
    enrollmentSource: sourceKey || undefined,
    enrollmentCollection: enrollmentSourceByKey(sourceKey)?.collection || undefined,
    trainingSummary: summaryPreview,
  };
};

// ─── Sync entry-point ─────────────────────────────────────────────────────────
let syncing = false;

/** Runs one fetch and records its outcome (shown in the dialog, used to time the next scheduled run). */
export const syncFromApi = async (
  confirmReplace = false,
  trigger = 'manual',
  examId = '',
  view = 'devices',
  modeOverride = '',
) => {
  if (syncing) throw new AppError('A fetch is already running. Try again in a moment.', 409, ERROR_CODES.CONFLICT);
  syncing = true;
  const viewKey = normalizeView(view);
  const stored = await resolveConfig(null, viewKey);
  let mode =
    modeOverride === 'replace' || modeOverride === 'append' ? modeOverride : stored.mode;
  // Raw enrollment + Training always replace (one shift of raw / rewritten summaries).
  if (isEnrollmentRawTab(viewKey) || viewKey === 'training' || viewKey === SCAN_BUT_NOT_ENROLL_VIEW) {
    mode = 'replace';
  }
  const config = { ...stored, mode };
  const record = (status, message) =>
    repo.saveSyncState({
      last_run_at: new Date().toISOString(),
      last_status: status,
      last_message: message,
      last_trigger: trigger,
      next_run_at: nextRunFrom(config.schedule),
    });
  try {
    if (!String(examId || '').trim()) {
      if (trigger === 'schedule') {
        await record('skipped', 'Scheduled sync needs a bio exam; run Fetch from Device Master with an exam selected.');
        return { success: true, imported: 0, skipped: 0, removed: 0 };
      }
      throw validationError('examId is required');
    }
    const result = await runSync(config, confirmReplace, examId, viewKey);
    await record(
      'success',
      `Imported ${result.imported} row${result.imported === 1 ? '' : 's'}${result.skipped ? `, skipped ${result.skipped} already there` : ''}${result.removed ? `, removed ${result.removed} old` : ''}`,
    );
    return result;
  } catch (error) {
    await record('error', String(error.message || 'Fetch failed').slice(0, 300)).catch(() => { });
    throw error;
  } finally {
    syncing = false;
  }
};

/** Load Param shifts from the saved token (shift id, date, name, ES/TS). */
export const loadShiftsFromToken = async (examId, confirmReplace = false) => {
  const config = await resolveConfig(null, 'devices');
  return loadParamShiftsFromToken(config, examId, confirmReplace);
};

/** Called by the scheduler tick: runs a fetch when the schedule is on and its time has come. */
export const runScheduledSyncIfDue = async () => {
  const config = await repo.getApiConfig();
  if (!config?.schedule?.enabled) return false;
  const state = await repo.getSyncState();
  const next = state?.next_run_at ? Date.parse(state.next_run_at) : NaN;
  if (Number.isNaN(next)) {
    await repo.saveSyncState({ next_run_at: nextRunFrom(config.schedule) });
    return false;
  }
  if (next > Date.now()) return false;
  try {
    await syncFromApi(true, 'schedule');
    logger.info('[devices] Scheduled fetch finished');
  } catch (error) {
    logger.warn(`[devices] Scheduled fetch failed: ${error.message}`);
  }
  return true;
};
