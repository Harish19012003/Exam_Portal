import { AppError } from '../../../core/errors.js';
import {
  CALLING_CENTER_ROW_ID_KEY,
  CALLING_DATE_ID_KEY,
  CALLING_EXPAND_MODES,
  CALLING_HIDDEN_KEY,
  CALLING_SYSTEM_KEYS,
  CENTER_CODE_KEY,
  DEFAULT_EXAM_VIEW,
  ERROR_CODES,
  EXAM_DATE_KEY,
  EXAM_DAY_META_KEY,
  EXAM_DAY_VIEW,
  OPERATOR_GUARD_CALLING_VIEW,
  callingNaturalKeyFromValues,
  isExamViewKey,
  isOperatorGuardCallingView,
  isOwnRowSetView,
  isSharedImportedField,
  supportsServerUniqueRollup,
  aadhaarEntryError,
  isAadhaarNumberField,
  normalizeAadhaarValidation,
  normalizeCallingExpand,
  normalizeCallingLabel,
  planCallingTargetsForCenterRow,
  resolveCallingExpandForLabel,
} from '@exam-view/shared';
import * as repo from './exam-table.repository.js';
import * as callingRepo from './exam-calling.repository.js';
import * as presetRepo from '../exam-presets/exam-preset.repository.js';
import {
  buildValuesMongoMatch,
  combineMongoMatch,
  hasActiveQuery,
  rowMatchesQuery,
  safeSearchKeysFromFields,
} from './rowFilterMatch.js';
import { normalizeSequenceField } from '../shared/sequence-fields.js';
import { getEm } from '../../../database/connection.js';
import { ExamCallingRow, ExamRow } from '../../../database/entities/index.js';

const MAX_FIELDS = 100;
const MAX_FEATURES_BYTES = 200000;
const MAX_TEXT = 500;
const MAX_LONG_TEXT = 20000;

import {
  withMeta,
  requireTable,
  normalizeView,
  validationError,
  notFound,
} from './exam-table.service.shared.js';
import {
  collectDisplayDependencyKeys,
  collectUniqueImportDependencyKeys,
  resolveUniqueImportFeaturesForSlim,
  uniqueImportNeedsDateShiftValues,
} from './exam-table.display-deps.js';
import { applyCallingLiveOverlay } from './exam-table.calling-live.js';
import { buildExamDayDateActivityMatch } from './exam-table.exam-day-filter.js';
import { writableViewFields } from './exam-table.writable-fields.js';
import * as examRepository from '../exams/exam.repository.js';
import {
  cachedRead,
  invalidateExamTableCache,
  warmExamTableCache as warmExamTableCacheImpl,
} from './exam-table.cache.js';
import {
  normalizeUniqueRowAggregates,
  normalizeUniqueRowKeys,
  pageUniqueRollupRows,
  rollupRowsByUniqueKeys,
} from './unique-row-rollup.js';
import { cachedUniqueRollup } from './unique-rollup.cache.js';
import {
  assertCallingPhoneBatch,
  assertCallingPhoneNotOnOtherCenter,
  assertCallingPhonePatches,
} from './exam-table.calling-phone-unique.js';
import { withAadhaarStatusPatch, withAadhaarStatusValues } from './exam-table.aadhaar-status.js';
import env from '../../../config/env.js';

const snapshot = async (examId, view = DEFAULT_EXAM_VIEW) => {
  const viewKey = normalizeView(view);
  const table = await repo.findTableByExamId(examId);
  if (!table) return { exists: false, table: null, view: viewKey, fields: [], features: null, views: {} };
  const configs = table.viewConfigs || {};
  const viewSummaries = {};
  Object.entries(configs).forEach(([key, cfg]) => {
    viewSummaries[key] = {
      fieldCount: Array.isArray(cfg?.fields) ? cfg.fields.length : 0,
      hasFeatures: Boolean(cfg?.features),
    };
  });
  const fields = repo.fieldsForViewFromTableSnapshot(table, viewKey);
  const features = configs[viewKey]?.features ?? (viewKey === DEFAULT_EXAM_VIEW ? table.features : null);
  return {
    exists: true,
    table,
    view: viewKey,
    fields,
    features,
    views: viewSummaries,
  };
};

export const getTable = (examId, view, { examValues } = {}) =>
  withMeta(async () =>
    cachedRead(examId, { view }, () => snapshot(examId, view), { kind: 'table', examValues }),
  );

export const listAllFields = (examId) =>
  withMeta(async () => {
    const table = await requireTable(examId);
    return repo.allFieldsFromTableSnapshot(table);
  });

/** Copy a preset's fields (and features) into one tab's config. */
const applyPreset = async (tableId, preset, view) => {
  const fields = cleanFields(preset.fields);
  await repo.applyFields(tableId, fields, view);
  if (preset.features) await repo.saveFeatures(tableId, preset.features, view);
};

export const createTable = (examId, userId, { presetId, view } = {}) =>
  withMeta(async () => {
    const viewKey = normalizeView(view);
    if (!(await repo.examExists(examId))) throw notFound('Exam not found');
    let preset = null;
    if (presetId != null) {
      await presetRepo.ensurePresetTable();
      preset = await presetRepo.findById(String(presetId));
      if (!preset) throw notFound('Preset not found');
    }
    let table = await repo.findTableByExamId(examId);
    if (!table) {
      const tableId = await repo.createTable(examId, userId);
      if (preset) {
        try {
          await applyPreset(tableId, preset, viewKey);
        } catch (error) {
          await repo.dropTable(tableId);
          throw error;
        }
      } else if (viewKey !== DEFAULT_EXAM_VIEW) {
        // Shell starts with empty center-list; ensure requested view exists too.
        await repo.applyFields(tableId, [], viewKey);
      }
    } else if (preset) {
      const current = await repo.listFields(table.id, viewKey);
      if (current.length) {
        throw validationError('This tab already has fields. Use Load preset or Import from another tab instead.');
      }
      await applyPreset(table.id, preset, viewKey);
    } else {
      // Ensure the view slot exists so the client can start building fields.
      const current = await repo.listFields(table.id, viewKey);
      if (!current.length) await repo.applyFields(table.id, [], viewKey);
    }
    const snap = await snapshot(examId, viewKey);
    await invalidateExamTableCache(examId);
    return snap;
  });

/** Keep the builder's definition, but only plain JSON of a sane size. */
const cleanFieldDefinition = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw validationError('Invalid field');
  const key = String(raw.key || '');
  if (!repo.isSafeColumnName(key) || repo.isReservedKey(key)) {
    throw validationError(`Invalid or reserved column key: "${key}"`);
  }
  const label = String(raw.label ?? '').trim();
  if (!label || label.length > 120) throw validationError(`Column "${key}" needs a name (max 120 characters)`);
  const dataType = String(raw.dataType || '');
  // Allow camelCase types (e.g. fromExam) as well as plain lowercase (text, datetime).
  if (!/^[a-z][a-zA-Z]{1,24}$/.test(dataType)) throw validationError(`Column "${key}" has an invalid type`);
  const apiHeader = String(raw.apiHeader ?? '').trim().slice(0, 200);
  let def = JSON.parse(JSON.stringify({ ...raw, key, label, dataType }));
  if (apiHeader) def.apiHeader = apiHeader;
  else delete def.apiHeader;
  if (dataType === 'sequence') {
    def = normalizeSequenceField(def);
  } else if (def.sequence !== undefined) {
    delete def.sequence;
  }
  const aadhaar = normalizeAadhaarValidation(def.aadhaarValidation);
  if (dataType === 'aadhaar') {
    def.aadhaarValidation = aadhaar || {
      enabled: true,
      statusFieldKey: '',
      validValue: 'Valid',
      invalidValue: 'Not Valid',
    };
    def.aadhaarValidation.enabled = true;
  } else if (aadhaar && (dataType === 'text' || dataType === 'number' || dataType === 'code' || dataType === 'mono')) {
    def.aadhaarValidation = aadhaar;
  } else if (def.aadhaarValidation !== undefined) {
    delete def.aadhaarValidation;
  }
  if (JSON.stringify(def).length > 20000) throw validationError(`Column "${key}" configuration is too large`);
  return def;
};

/** Validate a whole list of field definitions (used by table config and presets). */
export const cleanFields = (list) => {
  if (!Array.isArray(list)) throw validationError('fields must be a list');
  if (list.length > MAX_FIELDS) throw validationError(`A table can have at most ${MAX_FIELDS} columns`);
  const fields = list.map(cleanFieldDefinition);
  const keys = fields.map((f) => f.key);
  if (new Set(keys).size !== keys.length) throw validationError('Column keys must be unique');
  return fields;
};

export const saveConfig = (examId, body = {}) =>
  withMeta(async () => {
    const viewKey = normalizeView(body.view);
    const table = await requireTable(examId);
    const current = await repo.listFields(table.id, viewKey);

    let fields = current;
    if (body.fields !== undefined) {
      fields = cleanFields(body.fields);
      const keys = fields.map((f) => f.key);

      const removed = current.filter((f) => !keys.includes(f.key)).map((f) => f.key);
      const usedElsewhere = await repo.keysUsedOutsideView(table.id, viewKey);
      const unusedRemoved = removed.filter((k) => !usedElsewhere.has(k));
      if (unusedRemoved.length && body.confirmDrops !== true) {
        throw new AppError(
          `Removing columns deletes their data permanently. Confirm to remove: ${unusedRemoved.join(', ')}`,
          409,
          ERROR_CODES.CONFLICT,
        );
      }
      try {
        await repo.applyFields(table.id, fields, viewKey);
      } catch (error) {
        throw validationError(`Could not update the table fields: ${error.message}`);
      }
      if (unusedRemoved.length) {
        await repo.stripUnusedKeysFromRows(examId, unusedRemoved);
      }
    }

    if (body.features !== undefined) {
      if (!body.features || typeof body.features !== 'object' || Array.isArray(body.features)) {
        throw validationError('features must be an object');
      }
      if (JSON.stringify(body.features).length > MAX_FEATURES_BYTES) throw validationError('Features are too large');
      await repo.saveFeatures(table.id, body.features, viewKey);
    }
    const snap = await snapshot(examId, viewKey);
    await invalidateExamTableCache(examId);
    return snap;
  });

/* ---------- Rows ---------- */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/;
const TIME_RE = /^\d{2}:\d{2}(:\d{2})?$/;
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const pad2 = (n) => String(n).padStart(2, '0');

/** Build YYYY-MM-DD when the calendar day exists. Two-digit years land in 2000–2099. */
const toIsoDate = (y, m, d) => {
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const fullYear = year < 100 ? 2000 + year : year;
  if (fullYear < 1900 || fullYear > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(fullYear, month - 1, day));
  if (dt.getUTCFullYear() !== fullYear || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return null;
  return `${fullYear}-${pad2(month)}-${pad2(day)}`;
};

/**
 * Spreadsheet dates (`11/19/2026`, `19-11-2026`, `19 Nov 2026`, ISO with a time)
 * become `YYYY-MM-DD`. When both numbers are ≤ 12, the first is the day.
 * Returns null when the text is not a date.
 */
const normalizeDate = (raw) => {
  let s = String(raw ?? '').trim();
  if (!s) return null;
  s = s.replace(/[T ]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/i, '').trim();
  s = s.replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (DATE_RE.test(s)) return s;

  let m = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(s);
  if (m) return toIsoDate(m[1], m[2], m[3]);

  m = /^(\d{1,2})[/. -](\d{1,2})[/. -](\d{2,4})$/.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12 && b <= 12) return toIsoDate(m[3], b, a);
    if (b > 12 && a <= 12) return toIsoDate(m[3], a, b);
    return toIsoDate(m[3], b, a);
  }

  m = /^(\d{1,2})[ -]([A-Za-z]{3,9})[ -](\d{2,4})$/.exec(s);
  if (m) {
    const month = MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (month) return toIsoDate(m[3], month, m[1]);
  }
  m = /^([A-Za-z]{3,9})[ -](\d{1,2})[ -](\d{2,4})$/.exec(s);
  if (m) {
    const month = MONTHS[m[1].slice(0, 3).toLowerCase()];
    if (month) return toIsoDate(m[3], month, m[2]);
  }
  return null;
};

const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** Light validation so bad input is a 400. Returns the value to store. */
const cleanCell = (field, raw) => {
  const type = repo.effectiveType(field);
  const fail = (msg) => validationError(`${field.label}: ${msg}`);
  if (isEmpty(raw)) return type === 'boolean' || type === 'checkbox' || type === 'dot' ? Boolean(raw) : null;

  if (isAadhaarNumberField(field)) {
    const err = aadhaarEntryError(raw, field.label);
    if (err) throw validationError(err);
    return String(raw).replace(/\D+/g, '');
  }

  switch (type) {
    case 'number':
    case 'currency':
    case 'progress':
    case 'rating':
      if (!Number.isFinite(Number(raw))) throw fail('must be a number');
      return Number(raw);
    case 'date': {
      const iso = normalizeDate(raw);
      if (!iso) throw fail('must be a valid date (for example 2026-11-19 or 19/11/2026)');
      return iso;
    }
    case 'datetime':
      if (!DATETIME_RE.test(String(raw))) throw fail('must be a valid date and time');
      return String(raw);
    case 'time':
      if (!TIME_RE.test(String(raw))) throw fail('must be a valid time');
      return String(raw);
    case 'boolean':
    case 'checkbox':
    case 'dot':
      return raw;
    case 'multiselect':
    case 'tags':
    case 'attachment': {
      const list = Array.isArray(raw) ? raw.map(String) : [String(raw)];
      if (list.join('').length > MAX_LONG_TEXT) throw fail('is too long');
      return list;
    }
    case 'formula':
    case 'composite':
    case 'code':
    case 'mono':
    case 'sequence': {
      const v = String(raw);
      if (v.length > MAX_LONG_TEXT) throw fail('is too long');
      return v;
    }
    default: {
      const v = String(raw);
      if (v.length > MAX_TEXT) throw fail(`is too long (max ${MAX_TEXT} characters)`);
      return v;
    }
  }
};

/** Only configured field keys are kept; unknown or system keys are ignored. */
export const cleanRowValues = (fields, input) => {
  const source = input && typeof input === 'object' ? input : {};
  const out = {};
  fields.forEach((f) => {
    if (Object.prototype.hasOwnProperty.call(source, f.key)) out[f.key] = cleanCell(f, source[f.key]);
  });
  // Exam Day per-date status / timestamps live on the Center list row (same spreadsheet).
  if (Object.prototype.hasOwnProperty.call(source, EXAM_DAY_META_KEY)) {
    const meta = source[EXAM_DAY_META_KEY];
    if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
      out[EXAM_DAY_META_KEY] = meta;
    } else if (meta == null) {
      out[EXAM_DAY_META_KEY] = {};
    } else {
      throw validationError('Exam Day meta must be an object');
    }
  }
  // Op/Guard Calling identity / soft-hide keys (not field defs).
  CALLING_SYSTEM_KEYS.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(source, key)) out[key] = source[key];
  });
  return out;
};

const tableAndAllFields = async (examId) => {
  const table = await requireTable(examId);
  return { table, fields: repo.allFieldsFromTableSnapshot(table) };
};

const tableAndViewFields = async (examId, view) => {
  const viewKey = normalizeView(view);
  const table = await requireTable(examId);
  return {
    table,
    view: viewKey,
    fields: repo.fieldsForViewFromTableSnapshot(table, viewKey),
    allFields: repo.allFieldsFromTableSnapshot(table),
  };
};

const assertUniqueCenterCode = async (tableId, allFields, values, excludeRowId = null, view = DEFAULT_EXAM_VIEW) => {
  if (isOwnRowSetView(view)) return;
  if (!allFields.some((f) => f.key === CENTER_CODE_KEY)) return;
  if (!Object.prototype.hasOwnProperty.call(values || {}, CENTER_CODE_KEY)) return;
  const code = values[CENTER_CODE_KEY];
  if (isEmpty(code)) return;
  const wanted = String(code).trim().toLowerCase();
  const existing = await repo.listCenterCodes(tableId, CENTER_CODE_KEY, { view: DEFAULT_EXAM_VIEW });
  const clash = existing.find((row) => {
    if (excludeRowId && String(row.id) === String(excludeRowId)) return false;
    return String(row.code ?? '').trim().toLowerCase() === wanted;
  });
  if (clash) throw validationError(`Center code "${code}" is already used on this exam`);
};

const pairKey = (code, examDate) =>
  `${String(code ?? '').trim().toLowerCase()}\0${String(examDate ?? '').trim().toLowerCase()}`;

/** Exam Day: unique (center_code + exam_date). */
const assertUniqueCenterDate = async (tableId, fields, values, excludeRowId = null) => {
  if (!fields.some((f) => f.key === CENTER_CODE_KEY)) return;
  if (!Object.prototype.hasOwnProperty.call(values || {}, CENTER_CODE_KEY)) return;
  const code = values[CENTER_CODE_KEY];
  if (isEmpty(code)) return;
  const dateField = fields.find((f) => f.key === EXAM_DATE_KEY) || fields.find((f) => f.dataType === 'date');
  const dateKey = dateField?.key || EXAM_DATE_KEY;
  const examDate = values[dateKey];
  if (isEmpty(examDate)) return;
  const wanted = pairKey(code, examDate);
  const existing = await repo.listCenterDatePairs(tableId, {
    centerKey: CENTER_CODE_KEY,
    dateKey,
    view: EXAM_DAY_VIEW,
  });
  const clash = existing.find((row) => {
    if (excludeRowId && String(row.id) === String(excludeRowId)) return false;
    return pairKey(row.code, row.examDate) === wanted;
  });
  if (clash) {
    throw validationError(
      `Center code "${code}" already has an Exam Day row for ${String(examDate).trim()}`,
    );
  }
};

const hasOwnKey = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);

/**
 * Batch form of assertUniqueCenterCode / assertUniqueCenterDate: loads the existing keys once,
 * then checks every patch against the table and against the other patches in the same batch.
 */
const assertUniqueCenterKeysForPatches = async (tableId, fields, allFields, patches, view) => {
  if (!allFields.some((f) => f.key === CENTER_CODE_KEY)) return;
  const ownRowSet = isOwnRowSetView(view);
  const dateField = fields.find((f) => f.key === EXAM_DATE_KEY) || fields.find((f) => f.dataType === 'date');
  const dateKey = dateField?.key || EXAM_DATE_KEY;
  const keyOf = (values) => {
    const code = values?.[CENTER_CODE_KEY];
    if (isEmpty(code)) return null;
    if (!ownRowSet) return String(code).trim().toLowerCase();
    if (!hasOwnKey(values, dateKey) || isEmpty(values[dateKey])) return null;
    return pairKey(code, values[dateKey]);
  };
  const touching = patches.filter(
    (p) => hasOwnKey(p.values, CENTER_CODE_KEY) && (!ownRowSet || hasOwnKey(p.values, dateKey)),
  );
  if (!touching.length) return;

  const existing = ownRowSet
    ? (await repo.listCenterDatePairs(tableId, { centerKey: CENTER_CODE_KEY, dateKey, view: EXAM_DAY_VIEW }))
      .map((row) => ({ id: row.id, key: pairKey(row.code, row.examDate) }))
    : (await repo.listCenterCodes(tableId, CENTER_CODE_KEY, { view: DEFAULT_EXAM_VIEW }))
      .map((row) => ({ id: row.id, key: String(row.code ?? '').trim().toLowerCase() }));
  const touchedIds = new Set(touching.map((p) => String(p.id)));
  const owner = new Map();
  existing.forEach(({ id, key }) => {
    if (key && !touchedIds.has(String(id))) owner.set(key, String(id));
  });
  for (const patch of touching) {
    const key = keyOf(patch.values);
    if (!key) continue;
    const holder = owner.get(key);
    if (holder && holder !== String(patch.id)) {
      const code = patch.values[CENTER_CODE_KEY];
      throw validationError(
        ownRowSet
          ? `Center code "${code}" already has an Exam Day row for ${String(patch.values[dateKey]).trim()}`
          : `Center code "${code}" is already used on this exam`,
      );
    }
    owner.set(key, String(patch.id));
  }
};

const loadListRows = async (examId, options = {}) => {
  const viewKey = normalizeView(options.view);
  const { table, fields } = await tableAndAllFields(examId);
  const includeHidden =
    options.includeHidden === true ||
    options.includeHidden === 1 ||
    options.includeHidden === '1' ||
    String(options.includeHidden || '').toLowerCase() === 'true';

  const slimForRaw = String(options.slimForView || '').trim();
  const slimFor = slimForRaw && isExamViewKey(slimForRaw) ? slimForRaw : '';

  if (isOperatorGuardCallingView(viewKey)) {
    let callingFields = fields;
    let valueKeepKeys = null;
    if (slimFor === OPERATOR_GUARD_CALLING_VIEW || isOperatorGuardCallingView(slimFor)) {
      callingFields = await repo.listFields(table.id, OPERATOR_GUARD_CALLING_VIEW);
      valueKeepKeys = new Set([
        CENTER_CODE_KEY,
        ...CALLING_SYSTEM_KEYS,
        ...callingFields.map((f) => String(f?.key || '').trim()).filter(Boolean),
        ...collectDisplayDependencyKeys(callingFields),
      ]);
    }
    const result = await callingRepo.listRows(examId, callingFields, {
      ...options,
      ...(includeHidden ? {} : { excludeCallingHidden: true }),
      ...(valueKeepKeys ? { valueKeepKeys } : {}),
    });
    const rows = await applyCallingLiveOverlay(table.id, callingFields, result.rows);
    return { ...result, rows, fields };
  }

  // Slim list responses to the open tab’s columns (live view_configs).
  // Also keep combined/summary + Unique-import dependency keys so display paint still works
  // on every exam page (Bio Address, Mock Day, etc.) — not Center list only.
  // Field add/remove on any tab is picked up on the next request.
  let valueKeepKeys = null;
  let valueSlimExtras = null;
  let decodeFields = fields;
  let slimFields = null;
  let slimFeatures = null;
  if (slimFor) {
    slimFields = await repo.listFields(table.id, slimFor);
    const examFeatures =
      repo.readViewConfigs(table)?.[slimFor]?.features ??
      (slimFor === DEFAULT_EXAM_VIEW ? table.features : null);
    let presetFeatures = null;
    if (!collectUniqueImportDependencyKeys(examFeatures).size) {
      // Same fallback as the client: service + view preset Unique-import config.
      try {
        const exam = await examRepository.findAccessRow(examId);
        const service = exam?.values?.service;
        if (service) {
          await presetRepo.ensurePresetTable();
          const preset = await presetRepo.findByServiceAndView(service, slimFor);
          presetFeatures = preset?.features || null;
        }
      } catch {
        presetFeatures = null;
      }
    }
    slimFeatures = resolveUniqueImportFeaturesForSlim(examFeatures, presetFeatures);
    const uniqueDeps = collectUniqueImportDependencyKeys(slimFeatures);
    valueKeepKeys = new Set([
      CENTER_CODE_KEY,
      ...slimFields.map((f) => String(f?.key || '').trim()).filter(Boolean),
      ...collectDisplayDependencyKeys(slimFields),
      ...uniqueDeps,
    ]);
    const needsDateShiftValues =
      slimFor === EXAM_DAY_VIEW ||
      slimFor === DEFAULT_EXAM_VIEW ||
      uniqueImportNeedsDateShiftValues(slimFeatures);
    if (needsDateShiftValues) {
      valueSlimExtras = {
        includeDateShiftKeys: true,
        ...(slimFor === EXAM_DAY_VIEW ? { includeExamDayMeta: true } : {}),
      };
    }
    if (slimFor === EXAM_DAY_VIEW) {
      valueKeepKeys.add(EXAM_DAY_META_KEY);
    }
    const byKey = new Map((fields || []).map((f) => [f.key, f]));
    (slimFields || []).forEach((f) => {
      if (f?.key) byKey.set(f.key, f);
    });
    decodeFields = [...byKey.values()];
  }

  // Exam Day date picker: page only centers that expand for that date (Max Day N > 0).
  // Without this, early Center-list pages can be all zeros → empty Exam Day grid.
  let extraMongoMatch = null;
  const focusDateId = String(options.focusDateId || '').trim();
  if (slimFor === EXAM_DAY_VIEW && focusDateId) {
    const centerFeatures =
      repo.readViewConfigs(table)?.[DEFAULT_EXAM_VIEW]?.features ?? table.features ?? null;
    extraMongoMatch = buildExamDayDateActivityMatch(
      centerFeatures?.dateShifts || null,
      focusDateId,
    );
  }

  const uniqueKeys = normalizeUniqueRowKeys(slimFeatures?.uniqueRowKeys);
  const uniqueAggs = normalizeUniqueRowAggregates(slimFeatures?.uniqueRowAggregates);
  const serverUniqueRollup =
    uniqueKeys.length > 0 &&
    (supportsServerUniqueRollup(viewKey) || supportsServerUniqueRollup(slimFor));

  if (serverUniqueRollup) {
    // Full rolled list is Redis/L1 cached (singleflight). Pages/filters slice from it.
    const rollupParts = {
      view: viewKey,
      slimFor,
      uniqueKeys,
      uniqueAggs,
      focusDateId: options.focusDateId,
      includeHidden,
    };
    const rolled = await cachedUniqueRollup(
      examId,
      rollupParts,
      async () => {
        const allResult = await repo.listRows(table.id, decodeFields, {
          ...options,
          all: true,
          search: '',
          searchKeys: undefined,
          filters: undefined,
          view: viewKey,
          examId: table.examId || examId,
          ...(valueKeepKeys ? { valueKeepKeys } : {}),
          ...(valueSlimExtras ? { valueSlimExtras } : {}),
        });
        return rollupRowsByUniqueKeys(allResult.rows || [], uniqueKeys, uniqueAggs, {
          fields: slimFields || fields,
          focusDateId: options.focusDateId,
        });
      },
      { examValues: options.examValues },
    );
    if (options.all) {
      const filtered = pageUniqueRollupRows(rolled, {
        ...options,
        page: 1,
        limit: Math.max(rolled.length, 1),
      });
      return { ...filtered, page: 1, limit: filtered.total, fields };
    }
    const paged = pageUniqueRollupRows(rolled, options);
    return { ...paged, fields };
  }

  const result = await repo.listRows(table.id, decodeFields, {
    ...options,
    view: viewKey,
    examId: table.examId || examId,
    ...(valueKeepKeys ? { valueKeepKeys } : {}),
    ...(valueSlimExtras ? { valueSlimExtras } : {}),
    ...(extraMongoMatch ? { extraMongoMatch } : {}),
  });
  return { ...result, fields };
};

export const listRows = (examId, options = {}) =>
  withMeta(async () => {
    const { examValues, ...rowOpts } = options || {};
    const viewKey = String(rowOpts.view || rowOpts.slimForView || '');
    // Mark cache key when this view server-rollups Unique-import (Op/Guard List, Bio Address).
    const uniqueRollup =
      !rowOpts.all &&
      (supportsServerUniqueRollup(viewKey) || supportsServerUniqueRollup(rowOpts.slimForView));
    const cacheOpts = uniqueRollup ? { ...rowOpts, uniqueRollup: true } : rowOpts;
    // Pass examValues so Unique-import full-list cache can reuse the ACL gate.
    return cachedRead(
      examId,
      cacheOpts,
      () => loadListRows(examId, { ...rowOpts, examValues }),
      { examValues },
    );
  });

export const getRow = (examId, rowId) =>
  withMeta(async () => {
    const { table, fields } = await tableAndAllFields(examId);
    // Prefer Calling collection when the id lives there.
    const calling = await callingRepo.findRow(examId, fields, rowId);
    if (calling) {
      const callingFields = await repo.listFields(table.id, OPERATOR_GUARD_CALLING_VIEW);
      const [live] = await applyCallingLiveOverlay(table.id, callingFields, [calling]);
      return live || calling;
    }
    const row = await repo.findRow(table.id, fields, rowId);
    if (!row) throw notFound('Row not found');
    return row;
  });

export const createRow = (examId, body, userId) =>
  withMeta(async () => {
    const viewKey = normalizeView(body?.view);
    const { table, fields, allFields } = await tableAndViewFields(examId, viewKey);
    if (!fields.length) throw validationError('Add at least one column before adding rows');
    const writable = writableViewFields(fields, viewKey);
    if (!writable.length) throw validationError('Add at least one editable column before adding rows');
    const cleaned = withAadhaarStatusValues(fields, cleanRowValues(writable, body?.values));
    if (isOperatorGuardCallingView(viewKey)) {
      await assertCallingPhoneNotOnOtherCenter(examId, fields, cleaned);
      const naturalKey =
        callingNaturalKeyFromValues(cleaned, 'max_day_n') ||
        `manual::${Date.now()}::${Math.random().toString(36).slice(2, 8)}`;
      const id = await callingRepo.insertRow(examId, writable, cleaned, userId, {
        naturalKey,
      });
      const row = await callingRepo.findRow(examId, allFields, id);
      await invalidateExamTableCache(examId);
      return row;
    }
    if (isOwnRowSetView(viewKey)) {
      await assertUniqueCenterDate(table.id, fields, cleaned);
    } else {
      await assertUniqueCenterCode(table.id, allFields, cleaned, null, viewKey);
    }
    const id = await repo.insertRow(table.id, writable, cleaned, userId, { view: viewKey });
    const row = await repo.findRow(table.id, allFields, id);
    await invalidateExamTableCache(examId);
    return row;
  });

/** Bulk create: validates every row, loads existing center codes once, inserts valid rows in one flush. */
export const createRows = (examId, body, userId) =>
  withMeta(async () => {
    const viewKey = normalizeView(body?.view);
    const { table, fields, allFields } = await tableAndViewFields(examId, viewKey);
    if (!fields.length) throw validationError('Add at least one column before adding rows');
    const writable = writableViewFields(fields, viewKey);
    if (!writable.length) throw validationError('Add at least one editable column before adding rows');
    const input = Array.isArray(body?.rows) ? body.rows : [];
    const ownRows = isOwnRowSetView(viewKey);
    const callingRows = isOperatorGuardCallingView(viewKey);

    // Calling allows many rows per center×date — skip center uniqueness.
    const checkCode =
      !callingRows &&
      (allFields.some((f) => f.key === CENTER_CODE_KEY) || fields.some((f) => f.key === CENTER_CODE_KEY));
    const seen = new Set();
    if (checkCode) {
      if (ownRows) {
        const dateField =
          fields.find((f) => f.key === EXAM_DATE_KEY) || fields.find((f) => f.dataType === 'date');
        const dateKey = dateField?.key || EXAM_DATE_KEY;
        const existing = await repo.listCenterDatePairs(table.id, {
          centerKey: CENTER_CODE_KEY,
          dateKey,
          view: EXAM_DAY_VIEW,
        });
        existing.forEach((r) => {
          const k = pairKey(r.code, r.examDate);
          if (k !== '\0') seen.add(k);
        });
      } else {
        const existing = await repo.listCenterCodes(table.id, CENTER_CODE_KEY, {
          view: DEFAULT_EXAM_VIEW,
        });
        existing.forEach((r) => {
          const c = String(r.code ?? '').trim().toLowerCase();
          if (c) seen.add(c);
        });
      }
    }

    const valid = [];
    const failures = [];
    const dateField =
      fields.find((f) => f.key === EXAM_DATE_KEY) || fields.find((f) => f.dataType === 'date');
    const dateKey = dateField?.key || EXAM_DATE_KEY;
    input.forEach((raw, index) => {
      try {
        const cleaned = withAadhaarStatusValues(fields, cleanRowValues(writable, raw));
        if (
          checkCode &&
          Object.prototype.hasOwnProperty.call(cleaned, CENTER_CODE_KEY) &&
          !isEmpty(cleaned[CENTER_CODE_KEY])
        ) {
          if (ownRows) {
            const k = pairKey(cleaned[CENTER_CODE_KEY], cleaned[dateKey]);
            if (seen.has(k)) {
              throw validationError(
                `Center code "${cleaned[CENTER_CODE_KEY]}" already has an Exam Day row for ${String(cleaned[dateKey] ?? '').trim() || '(no date)'}`,
              );
            }
            seen.add(k);
          } else {
            const code = String(cleaned[CENTER_CODE_KEY]).trim().toLowerCase();
            if (seen.has(code)) {
              throw validationError(`Center code "${cleaned[CENTER_CODE_KEY]}" is already used on this exam`);
            }
            seen.add(code);
          }
        }
        valid.push(cleaned);
      } catch (err) {
        failures.push({ index, message: err?.message || 'Invalid row' });
      }
    });

    if (callingRows) {
      if (valid.length) {
        try {
          await assertCallingPhoneBatch(examId, fields, valid);
        } catch (err) {
          failures.push({ index: 0, message: err?.message || 'Phone conflict' });
          return { created: 0, failures };
        }
      }
      const items = valid.map((cleaned, i) => ({
        values: cleaned,
        naturalKey:
          callingNaturalKeyFromValues(cleaned, 'max_day_n') ||
          `manual::${Date.now()}::${i}::${Math.random().toString(36).slice(2, 6)}`,
      }));
      const created = items.length
        ? await callingRepo.insertRowsChunked(examId, writable, items, userId)
        : 0;
      if (created) await invalidateExamTableCache(examId);
      return { created, failures };
    }

    const created = valid.length
      ? valid.length > 200
        ? await repo.insertRowsChunked(table.id, writable, valid, userId, { view: viewKey })
        : await repo.insertRows(table.id, writable, valid, userId, { view: viewKey })
      : 0;
    if (created) await invalidateExamTableCache(examId);
    return { created, failures };
  });

/** Slim id→matchKey index for CSV Update / Upsert (no full row download). */
export const listMatchKeyIndex = (examId, fieldKey, view) =>
  withMeta(async () => {
    const viewKey = normalizeView(view);
    const table = await requireTable(examId);
    if (isOperatorGuardCallingView(viewKey)) {
      const key = String(fieldKey || '').trim();
      if (!key) return [];
      const em = getEm();
      const docs = await em.aggregate(ExamCallingRow, [
        { $match: { exam_id: String(examId) } },
        { $project: { id: 1, value: `$values.${key}` } },
      ]);
      return (docs || []).map((d) => ({ id: String(d.id ?? d._id), value: d.value }));
    }
    return repo.listMatchKeyIndex(table.id, fieldKey, { examId, view: viewKey });
  });

/** Set-filter option counts from Mongo (full exam / current search+other filters). */
export const listRowFacets = (examId, options = {}) =>
  withMeta(async () => {
    const viewKey = normalizeView(options.view);
    const table = await requireTable(examId);
    if (isOperatorGuardCallingView(viewKey)) {
      return { facets: {} };
    }
    const keys = Array.isArray(options.keys) ? options.keys : [];
    return repo.listRowFacets(table.id, keys, {
      examId,
      view: viewKey,
      search: options.search,
      searchKeys: options.searchKeys,
      filters: options.filters,
    });
  });

export const updateRow = (examId, rowId, body, userId) =>
  withMeta(async () => {
    const viewKey = normalizeView(body?.view);
    const { table, fields, allFields } = await tableAndViewFields(examId, viewKey);
    const writableFields = writableViewFields(fields, viewKey);
    const cleanedRaw = cleanRowValues(writableFields, body?.values);
    if (isOperatorGuardCallingView(viewKey)) {
      const existing = await callingRepo.findRow(examId, allFields, rowId);
      if (!existing) throw notFound('Row not found');
      const cleaned = withAadhaarStatusPatch(fields, existing.values, cleanedRaw);
      const nextValues = { ...(existing.values || {}), ...cleaned };
      if (existing.dateId && !nextValues[CALLING_DATE_ID_KEY]) {
        nextValues[CALLING_DATE_ID_KEY] = existing.dateId;
      }
      await assertCallingPhoneNotOnOtherCenter(examId, fields, nextValues, {
        excludeIds: [String(rowId)],
        changedKeys: Object.keys(cleaned),
      });
      const naturalKey =
        existing.naturalKey ||
        callingNaturalKeyFromValues(nextValues, 'max_day_n') ||
        String(rowId);
      await callingRepo.updateRow(examId, writableFields, rowId, nextValues, userId, {
        naturalKey,
      });
      const row = await callingRepo.findRow(examId, allFields, rowId);
      await invalidateExamTableCache(examId);
      return row;
    }
    const existingRow = await repo.findRow(table.id, allFields, rowId);
    if (!existingRow) throw notFound('Row not found');
    const cleaned = withAadhaarStatusPatch(fields, existingRow.values, cleanedRaw);
    if (isOwnRowSetView(viewKey)) {
      await assertUniqueCenterDate(table.id, fields, cleaned, rowId);
    } else {
      await assertUniqueCenterCode(table.id, allFields, cleaned, rowId, viewKey);
    }
    if (!(await repo.updateRow(table.id, writableFields, rowId, cleaned, userId))) {
      throw notFound('Row not found');
    }
    const row = await repo.findRow(table.id, allFields, rowId);
    await invalidateExamTableCache(examId);
    return row;
  });

/**
 * Mass Edit: same values patch for many rows.
 * body.all === true → every row;
 * else body.filters / body.search → match then update;
 * else body.ids (required non-empty).
 */
export const bulkUpdateRows = (examId, body, userId) =>
  withMeta(async () => {
    const viewKey = normalizeView(body?.view);
    const { table, fields } = await tableAndViewFields(examId, viewKey);
    const writableFields = writableViewFields(fields, viewKey);
    if (!writableFields.length) throw validationError('No editable columns on this tab');
    const cleaned = cleanRowValues(writableFields, body?.values);
    if (!Object.keys(cleaned).length) throw validationError('No field values to update');
    const touchesAadhaar = (fields || []).some((field) => {
      const cfg = normalizeAadhaarValidation(field?.aadhaarValidation);
      if (!cfg) return false;
      return (
        Object.prototype.hasOwnProperty.call(cleaned, field.key) ||
        (cfg.statusFieldKey && Object.prototype.hasOwnProperty.call(cleaned, cfg.statusFieldKey))
      );
    });
    const all = Boolean(body?.all);
    const ids = Array.isArray(body?.ids) ? body.ids.map(String).filter(Boolean) : [];
    const filterQuery = {
      search: body?.search,
      filters: body?.filters,
      searchKeys: body?.searchKeys,
    };
    const useFilter = !all && !ids.length && hasActiveQuery(filterQuery);
    if (!all && !ids.length && !useFilter) {
      throw validationError('Provide row ids, filters/search, or set all: true');
    }
    // Center-code uniqueness across a mass edit is too ambiguous — block that key.
    if (Object.prototype.hasOwnProperty.call(cleaned, CENTER_CODE_KEY)) {
      throw validationError('Center code cannot be mass-edited; update rows individually');
    }

    let targetIds = all ? null : ids;
    if (isOperatorGuardCallingView(viewKey)) {
      if (useFilter) {
        const q = {
          ...filterQuery,
          searchKeys:
            filterQuery.searchKeys?.length
              ? filterQuery.searchKeys
              : safeSearchKeysFromFields(fields),
        };
        const mongoExtra = buildValuesMongoMatch(q);
        if (mongoExtra != null) {
          const em = getEm();
          const docs = await em.aggregate(ExamCallingRow, [
            { $match: combineMongoMatch({ exam_id: String(examId) }, mongoExtra) },
            { $project: { id: 1 } },
          ]);
          targetIds = (docs || []).map((d) => String(d.id ?? d._id));
        } else {
          const listed = await callingRepo.listAllLite(examId, fields);
          targetIds = listed
            .filter((row) => rowMatchesQuery(row.values, filterQuery))
            .map((row) => row.id);
        }
        if (!targetIds.length) return { updated: 0, all: false, filtered: true, ids: [] };
      } else if (all) {
        // Ids only — no full values hydrate for mass edit.
        const em = getEm();
        const docs = await em.aggregate(ExamCallingRow, [
          { $match: { exam_id: String(examId) } },
          { $project: { id: 1 } },
        ]);
        targetIds = (docs || []).map((d) => String(d.id ?? d._id));
        if (!targetIds.length) return { updated: 0, all: true, filtered: false, ids: [] };
      }
      let patches = (targetIds || []).map((id) => ({ id, values: cleaned }));
      if (patches.length) {
        const existing = await callingRepo.findRowsByIds(
          examId,
          fields,
          patches.map((p) => p.id),
        );
        const byId = new Map(existing.map((r) => [String(r.id), r]));
        if (touchesAadhaar) {
          patches = patches.map((patch) => ({
            ...patch,
            values: withAadhaarStatusPatch(fields, byId.get(String(patch.id))?.values, patch.values),
          }));
        }
        await assertCallingPhonePatches(examId, fields, byId, patches);
      }
      const updated = await callingRepo.updateRowsIndividual(
        examId,
        writableFields,
        patches,
        userId,
      );
      if (updated) await invalidateExamTableCache(examId);
      return {
        updated,
        all,
        filtered: Boolean(useFilter),
        ids: all ? undefined : targetIds,
      };
    }

    if (useFilter) {
      const q = {
        ...filterQuery,
        searchKeys:
          filterQuery.searchKeys?.length
            ? filterQuery.searchKeys
            : safeSearchKeysFromFields(fields),
      };
      const mongoExtra = buildValuesMongoMatch(q);
      if (mongoExtra != null) {
        const em = getEm();
        const docs = await em.aggregate(ExamRow, [
          {
            $match: combineMongoMatch(
              { exam_id: String(examId), ...repo.rowViewMatch(viewKey) },
              mongoExtra,
            ),
          },
          { $project: { id: 1 } },
        ]);
        targetIds = (docs || []).map((d) => String(d.id ?? d._id));
      } else {
        const listed = await repo.listRowValues(table.id, fields, { view: viewKey });
        targetIds = listed
          .filter((row) => rowMatchesQuery(row.values, filterQuery))
          .map((row) => row.id);
      }
      if (!targetIds.length) {
        return { updated: 0, all: false, filtered: true, ids: [] };
      }
    } else if (all) {
      // Native updateMany on the whole exam — no id listing.
      targetIds = null;
    }

    if (touchesAadhaar) {
      let idsForAadhaar = targetIds;
      if (!idsForAadhaar) {
        const listed = await repo.listRowValues(table.id, fields, { view: viewKey });
        idsForAadhaar = listed.map((row) => row.id);
      }
      const existing = await repo.findRowsByIds(table.id, fields, idsForAadhaar);
      const patches = (existing || []).map((row) => ({
        id: row.id,
        values: withAadhaarStatusPatch(fields, row.values, cleaned),
      }));
      const updated = await repo.updateRowsIndividual(
        table.id,
        writableFields,
        patches,
        userId,
        { chunkSize: 200 },
      );
      if (updated) await invalidateExamTableCache(examId);
      return {
        updated,
        all,
        filtered: Boolean(useFilter),
        ids: all ? undefined : targetIds,
      };
    }

    const updated = await repo.updateRowsBulk(
      table.id,
      writableFields,
      cleaned,
      userId,
      targetIds,
    );
    if (updated) await invalidateExamTableCache(examId);
    return {
      updated,
      all,
      filtered: Boolean(useFilter),
      ids: all ? undefined : targetIds,
    };
  });

/**
 * Patch multiple rows with individual values in batch (used by Bulk Import / paste update).
 * @param {string} examId
 * @param {Array<{ id: string, values: object }>} patches
 * @param {string} userId
 * @param {object} [options]
 */
export const bulkPatchRows = (examId, patches, userId, options = {}) =>
  withMeta(async () => {
    const viewKey = normalizeView(options?.view);
    const { table, fields, allFields } = await tableAndViewFields(examId, viewKey);
    const writableFields = writableViewFields(fields, viewKey);
    if (!writableFields.length) throw validationError('No editable columns on this tab');
    const list = Array.isArray(patches) ? patches.filter((p) => p?.id) : [];
    if (!list.length) return { updated: 0 };

    const cleanedPatches = [];
    for (const p of list) {
      const cleaned = cleanRowValues(writableFields, p.values);
      if (Object.keys(cleaned).length > 0) {
        cleanedPatches.push({ id: p.id, values: cleaned });
      }
    }

    if (cleanedPatches.length) {
      const existing = isOperatorGuardCallingView(viewKey)
        ? await callingRepo.findRowsByIds(
            examId,
            fields,
            cleanedPatches.map((p) => p.id),
          )
        : await repo.findRowsByIds(
            table.id,
            fields,
            cleanedPatches.map((p) => p.id),
          );
      const byId = new Map((existing || []).map((r) => [String(r.id), r]));
      cleanedPatches.forEach((patch, index) => {
        cleanedPatches[index] = {
          ...patch,
          values: withAadhaarStatusPatch(fields, byId.get(String(patch.id))?.values, patch.values),
        };
      });
      if (isOperatorGuardCallingView(viewKey)) {
        await assertCallingPhonePatches(examId, fields, byId, cleanedPatches);
      } else {
        await assertUniqueCenterKeysForPatches(table.id, fields, allFields || fields, cleanedPatches, viewKey);
      }
    }

    if (isOperatorGuardCallingView(viewKey)) {
      const updated = await callingRepo.updateRowsIndividual(
        examId,
        writableFields,
        cleanedPatches,
        userId,
        { chunkSize: 200 },
      );
      if (updated) await invalidateExamTableCache(examId);
      return { updated };
    }

    const updated = await repo.updateRowsIndividual(
      table.id,
      writableFields,
      cleanedPatches,
      userId,
      { chunkSize: 200 },
    );
    if (updated) await invalidateExamTableCache(examId);
    return { updated };
  });

export const getRowsByIds = (examId, rowIds) =>
  withMeta(async () => {
    const { table, fields } = await tableAndAllFields(examId);
    const ids = (rowIds || []).map(String);
    const fromCalling = await callingRepo.findRowsByIds(examId, fields, ids);
    const found = new Set(fromCalling.map((r) => String(r.id)));
    const rest = ids.filter((id) => !found.has(String(id)));
    const fromShared = rest.length ? await repo.findRowsByIds(table.id, fields, rest) : [];
    return [...fromCalling, ...fromShared];
  });

export const deleteRows = (examId, rowIds) =>
  withMeta(async () => {
    const table = await requireTable(examId);
    const ids = (Array.isArray(rowIds) ? rowIds : [rowIds]).map(String).filter(Boolean);
    if (!ids.length) throw validationError('No rows to delete');
    const callingDeleted = await callingRepo.deleteRows(examId, ids);
    if (callingDeleted) {
      await invalidateExamTableCache(examId);
      return { success: true, deleted: callingDeleted };
    }
    const deleted = await repo.deleteRows(table.id, ids);
    if (deleted) await invalidateExamTableCache(examId);
    return { success: true, deleted };
  });

const deletedCount = (res) => {
  if (typeof res === 'number' && Number.isFinite(res)) return res;
  const n = res?.affectedRows ?? res?.deletedCount ?? res?.modifiedCount;
  return Number(n) || 0;
};

/** Bulk delete: `{ all: true, view }` wipes the view's row bag in one Mongo delete. */
export const deleteRowsByScope = (examId, { all = false, view } = {}) =>
  withMeta(async () => {
    const table = await requireTable(examId);
    if (!all) throw validationError('Specify all: true to delete the full table');
    if (isOperatorGuardCallingView(view)) {
      const deleted = deletedCount(await callingRepo.deleteAllForExam(examId));
      await invalidateExamTableCache(examId);
      return { success: true, deleted, view: OPERATOR_GUARD_CALLING_VIEW };
    }
    const deleted = deletedCount(await repo.deleteAllSharedRows(table.id));
    await invalidateExamTableCache(examId);
    return { success: true, deleted, view: view || DEFAULT_EXAM_VIEW };
  });

/**
 * Expand / soft-hide Op/Guard Calling rows from Center list (chunked for progress UI).
 * Body/options: { centerOffset, centerLimit } — process a slice of Center rows per request.
 */
export { syncCallingRows } from './exam-table.calling-sync.js';

/** Called when an exam is deleted so explore metadata/rows are not left behind. */
export const dropTableForExam = async (examId) => {
  await callingRepo.deleteAllForExam(examId);
  await repo.dropTableForExam(examId);
  await invalidateExamTableCache(examId);
};

/** Prefetch Today/Last-7 center-list pages when CACHE_WARM_ON_BOOT=true. */
export const warmTableCaches = async () => {
  if (!env.CACHE_WARM_ON_BOOT) return;
  await warmExamTableCacheImpl(
    (id, opts) => loadListRows(id, opts),
    (id, view) => snapshot(id, view),
  );
};

/** Apply matching service presets to a new exam’s tabs (create / import). */
export { bootstrapTableFromServicePresets } from './exam-table.bootstrap.js';
