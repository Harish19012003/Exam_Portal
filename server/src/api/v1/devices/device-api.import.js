/**
 * device-api.import.js
 * ────────────────────
 * Response mapping, field resolution, and sync runners.
 * Reads from the API (via callApi), transforms rows, then delegates to import services.
 */
import {
  isEnrollmentRawTab,
  isEnrollmentSourceTab,
  resolveEnrollmentSourceKey,
  enrollmentSourceByKey,
  resolveTrainingReportType,
  summarizeTrainingRows,
  SCAN_BUT_NOT_ENROLL_VIEW,
  SCAN_BUT_NOT_ENROLL_FIELDS,
} from '@exam-view/shared';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import { getCustomFields } from './device-fields.service.js';
import * as devicePresetRepo from '../device-presets/device-preset.repository.js';
import { getCustomFields as getCenterCsrFields } from '../center-csr-matching/center-csr-matching-fields.service.js';
import { dropUniqueConflicts } from '../shared/unique-fields.js';
import { deviceRepository } from './device.repository.js';
import { importDevices } from './device.service.js';
import { importDeviceTabRows, listDeviceTabRows } from './device-tab-import.service.js';
import {
  isDeviceReportFixedView,
  withHardcodedDeviceReportFields,
  stripDeviceReportFixedFields,
} from './deviceReportFixedFields.js';
import { validationError, normalizeView, cleanExamAadhaar, cleanAadhaarTypes, SAMPLE_ROWS } from './device-api.validate.js';
import {
  callApi,
  propValueByNames,
  isCurrentShiftAll,
  TS_PARAM_ROW_KEY,
} from './device-api.fetch.js';
import { loadParamShiftsFromToken } from './device-api.shifts.js';
import { runScanButNotEnrollSync } from './device-api.scan.js';

// ─── Response item extraction ─────────────────────────────────────────────────
export const pickItems = (json, dataPath) => {
  let node = json;
  if (dataPath) {
    for (const part of dataPath.split('.')) {
      node = node != null && typeof node === 'object' ? node[part] : undefined;
    }
  }
  if (!Array.isArray(node)) {
    throw validationError(
      dataPath ? `"${dataPath}" in the response is not a list` : 'The response is not a list. Set a data path such as data.items',
    );
  }
  return node.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
};

const toCell = (v) => {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object')) return v.join(', ');
  return typeof v === 'object' ? JSON.stringify(v) : v;
};

/**
 * Response objects → rows keyed by field key.
 * Match order (case-insensitive): apiHeader → key → label.
 * apiHeader stays stable when the display label changes.
 */
export const mapItems = (items, fields) => {
  const byHeader = new Map();
  const register = (header, fieldKey) => {
    const h = String(header || '').trim().toLowerCase();
    if (h && !byHeader.has(h)) byHeader.set(h, fieldKey);
  };
  fields.forEach((f) => {
    const fieldKey = f.key;
    register(f.apiHeader, fieldKey);
    register(f.key, fieldKey);
    register(f.label, fieldKey);
  });
  const matched = new Set();
  const unmatched = new Set();
  const rows = items
    .map((item) => {
      const row = {};
      Object.entries(item).forEach(([k, v]) => {
        const key = byHeader.get(String(k).toLowerCase());
        if (key) { row[key] = toCell(v); matched.add(k); }
        else { unmatched.add(k); }
      });
      return row;
    })
    .filter((row) => Object.values(row).some((x) => String(x ?? '').trim() !== ''));
  return { rows, matched: [...matched], unmatched: [...unmatched].filter((k) => !matched.has(k)) };
};

// ─── Deduplication helpers ────────────────────────────────────────────────────
const norm = (v) => (v === undefined || v === null ? '' : Array.isArray(v) ? v.join(', ') : String(v).trim());
/** Identity of a record across all device fields, used to recognise rows that are already stored. */
const signature = (fields, row) => JSON.stringify(fields.map((f) => norm(row[f.key])));

// ─── Field resolution ─────────────────────────────────────────────────────────
/** Field defs used to map an API response for a Device Master tab (fast: one read). */
export const getFieldsForView = async (view = 'devices') => {
  const key = normalizeView(view);
  if (key === 'devices') return getCustomFields();
  if (key === 'center-csr-matching') return getCenterCsrFields();
  if (key === SCAN_BUT_NOT_ENROLL_VIEW) return SCAN_BUT_NOT_ENROLL_FIELDS.map((field) => ({ ...field }));
  const extras = await devicePresetRepo.findLatestFieldsByView(key);
  if (isDeviceReportFixedView(key)) {
    return withHardcodedDeviceReportFields(stripDeviceReportFixedFields(extras));
  }
  return extras;
};

/**
 * When syncing a shared enrollment source, map columns from every sibling tab's
 * preset so one fetch stores fields needed by Training / Enrollments / Failed Reason.
 */
export const getFieldsForEnrollmentSync = async (sourceKey) => {
  const source = enrollmentSourceByKey(sourceKey);
  if (!source) return [];
  const views = Array.isArray(source.siblingViews) ? source.siblingViews : [source.canonicalView];
  const lists = await Promise.all(views.map((view) => devicePresetRepo.findLatestFieldsByView(view)));
  const byKey = new Map();
  for (const list of lists) {
    for (const field of Array.isArray(list) ? list : []) {
      if (field?.key && !byKey.has(field.key)) byKey.set(field.key, field);
    }
  }
  return withHardcodedDeviceReportFields(stripDeviceReportFixedFields([...byKey.values()]));
};

// ─── Config type injection ────────────────────────────────────────────────────
/** Force TrustView `type` to the shared enrollment source for this tab. */
export const withEnrollmentSourceType = (config, viewKey) => {
  if (!isEnrollmentSourceTab(viewKey)) return config;
  const sourceKey = resolveEnrollmentSourceKey(viewKey);
  const source = enrollmentSourceByKey(sourceKey);
  if (!source) return config;

  const properties = (Array.isArray(config.properties) ? config.properties : []).filter(
    (p) => String(p?.name || '').trim().toLowerCase() !== 'type',
  );
  properties.push({ name: 'type', value: source.defaultType });
  return { ...config, properties };
};

/** Training: TrustView `type` from Param exam mode + Training aadhaarTypes map. */
export const withTrainingReportType = (config) => {
  const reportType = resolveTrainingReportType({
    examAadhaar: config?.examAadhaar,
    aadhaarTypes: config?.aadhaarTypes,
  });
  const properties = (Array.isArray(config.properties) ? config.properties : []).filter(
    (p) => String(p?.name || '').trim().toLowerCase() !== 'type',
  );
  properties.push({ name: 'type', value: reportType });
  return { ...config, properties };
};

/**
 * Raw enrollment tabs (Aadhaar / Non Aadhaar / Failed Reason):
 * require a filled currentshift (or explicit shift) and always replace.
 */
export const enforceEnrollmentRawFetchRules = (config, viewKey) => {
  if (!isEnrollmentRawTab(viewKey)) return config;
  const currentShift = propValueByNames(config.properties, ['currentshift', 'current_shift']);
  const explicitShift = propValueByNames(config.properties, ['shift', 'shiftid', 'shift_id', 'shift_code']);
  if (isCurrentShiftAll(currentShift) && !explicitShift) {
    throw validationError(
      'Set currentshift to a Param shift id before fetching. Blank or bank pulls every shift and is too large for raw enrollment storage — use Training for multi-shift summaries.',
    );
  }
  return { ...config, mode: 'replace' };
};

export const fieldsForSyncOrTest = async (viewKey, config) => {
  if (!isEnrollmentSourceTab(viewKey)) return getFieldsForView(viewKey);
  const sourceKey = resolveEnrollmentSourceKey(viewKey);
  const fields = await getFieldsForEnrollmentSync(sourceKey);
  if (fields.length) return fields;
  return getFieldsForView(viewKey);
};

// ─── Sync runners ─────────────────────────────────────────────────────────────
/**
 * Training: fetch TrustView for each Param TS shift only, summarize by Centre Code,
 * store unique Device / BioDevice counts and ID lists in device_training (never raw lines).
 */
export const runTrainingSummarySync = async (config, confirmReplace, scopedExamId) => {
  if (!confirmReplace) {
    throw new AppError(
      'Training replace removes existing summary rows. Confirm to continue.',
      409,
      ERROR_CODES.CONFLICT,
    );
  }
  const syncConfig = withTrainingReportType({ ...config, mode: 'replace' });
  const apiResult = await callApi(syncConfig, {
    examId: scopedExamId,
    paramRowKey: TS_PARAM_ROW_KEY,
  });
  const items = pickItems(apiResult.json, syncConfig.dataPath);
  if (!items.length) {
    throw validationError('No rows returned from TrustView for Training.');
  }

  // Summarize from raw TrustView columns (Device ID / Device / BioDevice / …).
  // callApi already stamps Param date + shift on each item.
  const summary = summarizeTrainingRows(items);
  if (!summary.length) {
    throw validationError('No Training summary rows (need Centre Code on the download).');
  }

  const { count, removed, collection } = await importDeviceTabRows('training', summary, scopedExamId, {
    replace: true,
  });
  return {
    success: true,
    imported: count,
    skipped: 0,
    removed,
    view: 'training',
    enrollmentCollection: collection || 'device_training',
    trainingRawRows: items.length,
    trainingSummaryRows: summary.length,
  };
};

/** Pull from the saved API and store the rows. "replace" only removes the old rows after the new ones are saved. */
export const runSync = async (config, confirmReplace, examId, viewKey = 'devices') => {
  const scopedExamId = String(examId || '').trim();
  if (!scopedExamId) throw validationError('examId is required');
  const key = normalizeView(viewKey);

  if (key === 'training') {
    return runTrainingSummarySync(config, confirmReplace, scopedExamId);
  }

  if (key === SCAN_BUT_NOT_ENROLL_VIEW) {
    return runScanButNotEnrollSync(config, confirmReplace, scopedExamId);
  }

  // Param: token loads every shift id, date, name, and ES/TS type.
  if (key === 'devices') {
    return loadParamShiftsFromToken(config, scopedExamId, confirmReplace);
  }

  let syncConfig = enforceEnrollmentRawFetchRules(config, key);
  if (syncConfig.mode === 'replace' && !confirmReplace) {
    throw new AppError('Replacing removes every existing row. Confirm to continue.', 409, ERROR_CODES.CONFLICT);
  }
  syncConfig = withEnrollmentSourceType(syncConfig, key);
  const sourceKey = isEnrollmentSourceTab(key) ? resolveEnrollmentSourceKey(key) : null;

  const [apiResult, fields] = await Promise.all([
    callApi(syncConfig, {
      examId: scopedExamId,
      // Param only uses the single-call catalog path when `type` is a known catalog type.
      paramCatalog: key === 'devices',
    }),
    fieldsForSyncOrTest(key, syncConfig),
  ]);
  if (!fields.length) {
    throw validationError(
      key === 'devices'
        ? 'Add at least one Param field before fetching data.'
        : `Add fields on the ${key} device preset (set API header to the TrustView column name), then fetch again.`,
    );
  }

  const { json } = apiResult;
  const items = pickItems(json, syncConfig.dataPath);
  const { rows } = mapItems(items, fields);
  if (!rows.length) {
    throw validationError(
      "No rows matched this tab's fields. Set each field's API header to the TrustView column name (or match key/label).",
    );
  }

  const operatorDownload = items.some((item) => Object.keys(item).some((k) => /inv id|enrollment count/i.test(k)));
  const filled = new Set();
  rows.forEach((row) => {
    Object.entries(row).forEach(([fieldKey, value]) => {
      if (String(value ?? '').trim()) filled.add(fieldKey);
    });
  });
  if (operatorDownload && [...filled].every((fieldKey) => fieldKey === 'shift')) {
    throw validationError(
      'The download is operator details (INV ID, Name, Phone, Center, Device). Those columns are not on this table, so nothing was saved. Test request can still show the rows.',
    );
  }

  const replace = syncConfig.mode === 'replace';

  if (key === 'devices') {
    // Replace: wipe exam scope once, then insert (no double-write insert-then-delete).
    if (replace) {
      const removedRaw = await deviceRepository.deleteByExamId(scopedExamId);
      const removed = typeof removedRaw === 'number' ? removedRaw : Number(removedRaw?.deletedCount) || 0;
      const { count } = rows.length
        ? await importDevices(rows, scopedExamId, { ignoreExisting: true })
        : { count: 0 };
      return { success: true, imported: count, skipped: 0, removed, view: key };
    }

    const fieldKeys = (fields || []).map((f) => f.key).filter(Boolean);
    const existing = await deviceRepository.listSignatureSlice(scopedExamId, fieldKeys);
    const byUnique = dropUniqueConflicts(fields, rows, existing, { ignoreExisting: false });
    let toImport = byUnique.rows;
    let skipped = byUnique.skipped;
    const seen = new Set(existing.map((r) => signature(fields, r)));
    const before = toImport.length;
    toImport = toImport.filter((row) => {
      const sig = signature(fields, row);
      if (seen.has(sig)) return false;
      seen.add(sig);
      return true;
    });
    skipped += before - toImport.length;
    const { count } = toImport.length
      ? await importDevices(toImport, scopedExamId, { ignoreExisting: true })
      : { count: 0 };
    return { success: true, imported: count, skipped, removed: 0, view: key };
  }

  const existing = await listDeviceTabRows(key, scopedExamId);

  // A record whose unique-field value is already stored (or repeats earlier in the response) is skipped, not an error.
  const byUnique = dropUniqueConflicts(fields, rows, existing, { ignoreExisting: replace });
  let toImport = byUnique.rows;
  let skipped = byUnique.skipped;
  if (!replace) {
    const seen = new Set(existing.map((r) => signature(fields, r)));
    const before = toImport.length;
    toImport = toImport.filter((row) => {
      const sig = signature(fields, row);
      if (seen.has(sig)) return false;
      seen.add(sig);
      return true;
    });
    skipped += before - toImport.length;
  }

  if (key === 'center-csr-matching') {
    throw validationError(
      'Center-CSR-Matching uses its own fields — import CSV on that page for now, or map fields after the table is wired for API fetch.',
    );
  }

  const { count, removed, collection } = toImport.length
    ? await importDeviceTabRows(key, toImport, scopedExamId, { replace })
    : { count: 0, removed: 0, collection: enrollmentSourceByKey(sourceKey)?.collection || '' };
  return {
    success: true,
    imported: count,
    skipped,
    removed,
    view: key,
    enrollmentSource: sourceKey || undefined,
    enrollmentCollection: collection || enrollmentSourceByKey(sourceKey)?.collection || undefined,
  };
};
