/* Browser helpers for the bulk fields modal (clipboard paste, sample CSV, row model). */
/* eslint-env browser */
/* eslint-disable curly */

import {
  CENTER_CSR_LOOKUP_DEFAULT_MATCH,
  normalizeLookupFrom,
} from '@exam-view/shared';
import {
  LOOKUP_LOCAL_MATCH_OPTIONS,
  buildLookupMatchFromUi,
} from './centerCsrLookupUi';
import {
  EXAM_FIELD_TYPES,
  AUTO_FILL_OPTIONS,
  OPTIONS_FIELD_TYPES,
  CHOICE_FIELD_TYPES,
  UNIQUE_FIELD_TYPES,
  emptyPhoneValidation,
  isValidRegexPattern,
  normalizeFieldKey,
  slugifyKey,
  isValidFieldKey,
} from './examFieldTypes';
import { getConfigListById, loadConfigDropdownLists } from '../settings/configStorage';
import { parseBulkFields, resolveType, TYPE_ALIASES } from './examBulkFields';
import { normalizeSummaryConfig } from './examSummaryFields';
import {
  DATE_SHIFT_ALL_DAY_KEY,
  FOCUS_MAX_ALL_DAY_COLUMN_KEY,
  FOCUS_TOTAL_CENTER_COLUMN_KEY,
} from './dateShiftsConfig';

export const OPTIONS_SOURCES = [
  { value: 'manual', label: 'Typed' },
  { value: 'config', label: 'Config list' },
  { value: 'table', label: 'Table column' },
  { value: 'userTags', label: 'User tags' },
];

export const BULK_TYPES_BASE = EXAM_FIELD_TYPES.filter(
  (t) =>
    t.value !== 'composite' &&
    t.value !== 'linked' &&
    t.value !== 'combined' &&
    t.value !== 'summary' &&
    t.value !== 'lookup',
);

export const LOOKUP_TYPE = EXAM_FIELD_TYPES.find((t) => t.value === 'lookup');

/** Lookup is Center-CSR-Matching only (business-key join into other Device Master tabs). */
export const bulkTypesForView = (currentView) => {
  if (String(currentView || '').trim() === 'center-csr-matching' && LOOKUP_TYPE) {
    return [...BULK_TYPES_BASE, LOOKUP_TYPE];
  }
  return BULK_TYPES_BASE;
};

/** Paste / type-word matching includes Lookup even when the view dropdown omits it. */
export const BULK_TYPES = LOOKUP_TYPE ? [...BULK_TYPES_BASE, LOOKUP_TYPE] : BULK_TYPES_BASE;

export const isBulkableField = (f, types = BULK_TYPES) =>
  f?.dataType === 'linked' ||
  f?.dataType === 'combined' ||
  f?.dataType === 'summary' ||
  f?.dataType === 'lookup' ||
  types.some((t) => t.value === f?.dataType);

export const INITIAL_ROWS = 5;
export const MAX_ROWS = 100;
export const RESERVED_KEYS = new Set(['id']);

let rowSeq = 0;
export const newRow = (dataType = 'text') => ({
  rid: `r${(rowSeq += 1)}`,
  label: '',
  key: '',
  apiHeader: '',
  keyTouched: false,
  dataType,
  autoFill: 'none',
  layout: 'full',
  required: false,
  unique: false,
  optionsText: '',
  optionsSource: 'manual', // 'manual' | 'config' | 'table' | 'userTags'
  configListId: '',
  userTagIds: [],
  lookupTable: '',
  lookupColumn: '',
  lookupDetail: '',
  linkedRid: '', // Linked value: the row (field) it depends on, and which of its table's columns to show
  linkedColumn: '',
  examFieldKey: '', // From exam: parent exam.values key to mirror
  scheduleRole: '', // Date chips: '' | 'start' | 'end'
  phoneValidationMode: 'none',
  phonePattern: '',
  phoneMessage: '',
  aadhaarEnabled: false,
  aadhaarStatusFieldKey: '',
  aadhaarValidValue: 'Valid',
  aadhaarInvalidValue: 'Not Valid',
  sharedFromView: '',
  sharedFromLabel: '',
  combineKeys: [],
  combineSeparator: ', ',
  focusDateColumn: '',
  formula: '',
  examDayShiftId: '',
  examDayImportRole: '',
  lookupFromView: '',
  lookupFromColumn: '',
  lookupFromMatch: null,
  existingId: null,
  orig: null,
  lockOptions: false,
});

/** A row pre-filled from a saved field, so it can be edited in place. The key stays fixed. */
export const rowFromField = (f) => {
  const pv = f.phoneValidation || {};
  const focusKind =
    f.focusDateColumn === 'totalCenter' || f.focusDateColumn === 'maxAllDay'
      ? f.focusDateColumn
      : f.key === FOCUS_TOTAL_CENTER_COLUMN_KEY
        ? 'totalCenter'
        : f.key === FOCUS_MAX_ALL_DAY_COLUMN_KEY
          ? 'maxAllDay'
          : '';
  return {
    ...newRow(f.dataType === 'aadhaar' || f.aadhaarValidation?.enabled ? 'aadhaar' : f.dataType),
    label: f.label || '',
    key: f.key || '',
    apiHeader: String(f.apiHeader || '').trim() || String(f.label || '').trim(),
    keyTouched: true,
    autoFill: f.autoFill || 'none',
    layout: f.layout || 'full',
    required: Boolean(f.required),
    unique: Boolean(f.unique),
    optionsText: Array.isArray(f.options) ? f.options.join(', ') : '',
    phoneValidationMode: pv.mode || 'none',
    phonePattern: pv.pattern || '',
    phoneMessage: pv.message || '',
    aadhaarEnabled: Boolean(f.aadhaarValidation?.enabled) || f.dataType === 'aadhaar',
    aadhaarStatusFieldKey: String(f.aadhaarValidation?.statusFieldKey || ''),
    aadhaarValidValue: String(f.aadhaarValidation?.validValue || 'Valid'),
    aadhaarInvalidValue: String(f.aadhaarValidation?.invalidValue || 'Not Valid'),
    optionsSource:
      f.optionsSource === 'config' && f.configListId
        ? 'config'
        : f.optionsSource === 'table' && f.tableSource
          ? 'table'
          : f.optionsSource === 'userTags'
            ? 'userTags'
            : 'manual',
    configListId: f.optionsSource === 'config' ? f.configListId || '' : '',
    userTagIds: Array.isArray(f.userTagIds) ? f.userTagIds.map(String) : [],
    lookupTable: f.tableSource?.table || '',
    lookupColumn: f.tableSource?.column || '',
    lookupDetail: f.tableSource?.detailColumn || '',
    linkedKey: f.linkedFrom?.fieldKey || '',
    linkedColumn: f.linkedFrom?.column || '',
    examFieldKey: f.examFieldKey || '',
    scheduleRole: f.scheduleRole === 'start' || f.scheduleRole === 'end' ? f.scheduleRole : '',
    sharedFromView: f.sharedFromView || '',
    sharedFromLabel: f.sharedFromLabel || '',
    combineKeys: Array.isArray(f.combine?.keys) ? f.combine.keys.map(String) : [],
    combineSeparator: f.combine?.separator == null ? ', ' : String(f.combine.separator),
    summary: normalizeSummaryConfig(f.summary),
    lookupFromView: f.lookupFrom?.view || '',
    lookupFromColumn: f.lookupFrom?.column || '',
    lookupFromMatch: f.lookupFrom?.match || null,
    focusDateColumn: focusKind,
    dateShift: f.dateShift && typeof f.dateShift === 'object' ? f.dateShift : undefined,
    formula: f.dataType === 'formula' ? String(f.formula || '') : '',
    examDayShiftId: String(f.examDayShiftId || '').trim(),
    examDayImportRole: String(f.examDayImportRole || '').trim(),
    existingId: f.id,
    orig: f,
    // Any other options source is managed in the single-field editor.
    lockOptions: Boolean(f.optionsSource) && !['manual', 'config', 'table', 'userTags'].includes(f.optionsSource),
  };
};

/** Only choice types can read from a Config list or another table; Tags are always typed. */
export const effectiveSource = (r) => {
  // Smart pick is always a table row picker (not a typed / Config list / tags source).
  if (r?.dataType === 'smartPick') return 'table';
  if (!OPTIONS_FIELD_TYPES.has(r.dataType)) return 'manual';
  if (!CHOICE_FIELD_TYPES.has(r.dataType)) return 'manual';
  return r.optionsSource || 'manual';
};

/** Smart pick / dropdown table lookup, or phone exact-match — can own Linked value fields. */
export const isLookupSourceRow = (r) =>
  Boolean(r?.lookupTable && r?.lookupColumn) &&
  (r.dataType === 'phone' || r.dataType === 'smartPick' || effectiveSource(r) === 'table');

export const optionsPart = (r) => {
  const source = effectiveSource(r);
  return {
    options: OPTIONS_FIELD_TYPES.has(r.dataType) && source === 'manual' ? splitOptions(r.optionsText) : [],
    optionsSource: source,
    configListId: source === 'config' ? r.configListId : '',
    userTagIds: source === 'userTags' ? (r.userTagIds || []).map(String) : [],
    // Multi is only from Multiselect dropdown (or Tags) — not implied by User tags.
    allowMultiple: r.dataType === 'multiselect' || r.dataType === 'tags',
    tableSource:
      source === 'table'
        ? { table: r.lookupTable, column: r.lookupColumn, ...(r.lookupDetail ? { detailColumn: r.lookupDetail } : {}) }
        : undefined,
  };
};

/** Phone fields can exact-match a source table column (SeqView / Vendor) and fill Linked values. */
export const phoneLookupPart = (r) => {
  if (r.dataType !== 'phone') return {};
  if (r.lookupTable && r.lookupColumn) {
    return {
      optionsSource: 'table',
      tableSource: {
        table: r.lookupTable,
        column: r.lookupColumn,
        ...(r.lookupDetail ? { detailColumn: r.lookupDetail } : {}),
      },
    };
  }
  return { optionsSource: 'manual', tableSource: undefined };
};

export const rowToItem = (r, allowUnique = false, { seedApiHeader = false } = {}) => {
  const apiHeader = String(r.apiHeader || '').trim() || (seedApiHeader ? String(r.label || '').trim() : '');
  return {
    label: r.label.trim(),
    key: r.key.trim(),
    ...(apiHeader ? { apiHeader: apiHeader.slice(0, 200) } : {}),
    dataType: r.dataType,
    required:
      r.dataType !== 'linked' &&
      r.dataType !== 'fromExam' &&
      r.dataType !== 'summary' &&
      r.dataType !== 'lookup' &&
      r.autoFill === 'none' &&
      r.required,
    unique: allowUnique && r.unique && UNIQUE_FIELD_TYPES.has(r.dataType),
    ...optionsPart(r),
    ...phoneLookupPart(r),
    ...(r.dataType === 'linked' ? { linkedFrom: { fieldKey: r.linkedFieldKey || '', column: r.linkedColumn } } : {}),
    ...(r.dataType === 'fromExam' ? { examFieldKey: r.examFieldKey || '' } : {}),
    ...((r.dataType === 'date' || r.dataType === 'datetime') &&
    (r.scheduleRole === 'start' || r.scheduleRole === 'end')
      ? { scheduleRole: r.scheduleRole }
      : {}),
    autoFill: r.autoFill,
    layout: r.layout,
    phoneValidation: buildPhoneValidation(r),
    ...(buildAadhaarValidation(r) ? { aadhaarValidation: buildAadhaarValidation(r) } : {}),
    ...(r.sharedFromView ? { sharedFromView: r.sharedFromView } : {}),
    ...(r.sharedFromLabel ? { sharedFromLabel: r.sharedFromLabel } : {}),
    ...(r.dataType === 'combined' && Array.isArray(r.combineKeys) && r.combineKeys.length >= 2
      ? { combine: { keys: r.combineKeys.map(String), separator: r.combineSeparator ?? ', ' } }
      : {}),
    ...(r.dataType === 'summary' && r.summary ? { summary: r.summary } : {}),
    ...(r.dataType === 'lookup' && r.lookupFromView && r.lookupFromColumn
      ? {
          lookupFrom: {
            view: String(r.lookupFromView).trim(),
            column: String(r.lookupFromColumn).trim(),
            match: buildLookupMatchFromUi({
              previous: r.lookupFromMatch,
              localKey: (() => {
                const m = r.lookupFromMatch;
                if (m && typeof m === 'object') {
                  const hit = LOOKUP_LOCAL_MATCH_OPTIONS.find((o) => m[o.value]);
                  if (hit) return hit.value;
                }
                return 'center_code';
              })(),
              sourceKey: (() => {
                const m = r.lookupFromMatch;
                if (m && typeof m === 'object') {
                  const hit = LOOKUP_LOCAL_MATCH_OPTIONS.find((o) => m[o.value]);
                  if (hit) return m[hit.value];
                }
                return CENTER_CSR_LOOKUP_DEFAULT_MATCH.center_code;
              })(),
            }),
          },
        }
      : {}),
    ...(r.focusDateColumn === 'totalCenter' || r.focusDateColumn === 'maxAllDay'
      ? { focusDateColumn: r.focusDateColumn }
      : {}),
    ...(r.dataType === 'formula' ? { formula: String(r.formula || '').trim() } : {}),
    ...(String(r.examDayShiftId || '').trim()
      ? { examDayShiftId: String(r.examDayShiftId).trim() }
      : {}),
    ...(String(r.examDayImportRole || '').trim()
      ? { examDayImportRole: String(r.examDayImportRole).trim() }
      : {}),
  };
};

/** The saved field with this row's edits applied, or null when nothing changed. */
export const changedField = (r, allowUnique = false, opts = {}) => {
  const item = rowToItem(r, allowUnique, opts);
  const o = r.orig;
  const next = {
    ...o,
    label: item.label,
    ...(item.apiHeader ? { apiHeader: item.apiHeader } : { apiHeader: undefined }),
    dataType: item.dataType,
    required: item.required,
    ...(allowUnique ? { unique: item.unique } : {}),
    autoFill: item.autoFill,
    layout: item.layout,
    allowMultiple: item.dataType === 'multiselect' || item.dataType === 'tags',
    ...(r.lockOptions
      ? {}
      : {
          options: item.options,
          optionsSource: item.optionsSource,
          configListId: item.configListId,
          userTagIds: item.userTagIds || [],
          tableSource: item.tableSource,
        }),
    ...(item.dataType === 'phone'
      ? {
          phoneValidation: item.phoneValidation,
          optionsSource: item.optionsSource,
          tableSource: item.tableSource,
        }
      : {}),
    ...(item.dataType === 'linked' ? { linkedFrom: item.linkedFrom } : {}),
    ...(item.dataType === 'fromExam' ? { examFieldKey: item.examFieldKey } : { examFieldKey: undefined }),
    scheduleRole:
      item.dataType === 'date' || item.dataType === 'datetime'
        ? item.scheduleRole === 'start' || item.scheduleRole === 'end'
          ? item.scheduleRole
          : undefined
        : undefined,
    ...(item.dataType === 'combined' && item.combine
      ? { combine: item.combine }
      : item.dataType === 'combined'
        ? {}
        : { combine: undefined }),
    ...(item.dataType === 'summary' && item.summary
      ? { summary: item.summary }
      : { summary: undefined }),
    ...(item.dataType === 'lookup' && item.lookupFrom
      ? { lookupFrom: item.lookupFrom }
      : { lookupFrom: undefined }),
    ...(item.sharedFromView ? { sharedFromView: item.sharedFromView } : {}),
    ...(item.sharedFromLabel ? { sharedFromLabel: item.sharedFromLabel } : {}),
    ...(item.focusDateColumn === 'totalCenter' || item.focusDateColumn === 'maxAllDay'
      ? { focusDateColumn: item.focusDateColumn }
      : { focusDateColumn: undefined }),
    ...(item.dataType === 'formula'
      ? { formula: item.formula || '' }
      : { formula: undefined }),
    ...(item.examDayShiftId
      ? { examDayShiftId: item.examDayShiftId }
      : { examDayShiftId: undefined }),
    ...(item.examDayImportRole
      ? { examDayImportRole: item.examDayImportRole }
      : { examDayImportRole: undefined }),
  };
  const sig = (f) =>
    JSON.stringify([
      f.label,
      f.apiHeader || '',
      f.dataType,
      Boolean(f.required),
      Boolean(f.unique),
      f.autoFill || 'none',
      f.layout || 'full',
      f.options || [],
      f.optionsSource || 'manual',
      f.configListId || '',
      f.userTagIds || [],
      f.tableSource || null,
      f.linkedFrom || null,
      f.examFieldKey || '',
      f.scheduleRole || '',
      f.phoneValidation || null,
      f.combine || null,
      f.summary || null,
      f.lookupFrom || null,
      f.sharedFromView || '',
      f.sharedFromLabel || '',
      f.focusDateColumn || '',
      f.formula || '',
    ]);
  return sig(next) === sig(o) ? null : next;
};

export const buildAadhaarValidation = (row) => {
  const type = row?.dataType;
  if (type !== 'aadhaar' && !row?.aadhaarEnabled) return undefined;
  const statusFieldKey = String(row.aadhaarStatusFieldKey || '').trim();
  if (!statusFieldKey) return undefined;
  return {
    enabled: true,
    statusFieldKey,
    validValue: String(row.aadhaarValidValue || 'Valid').trim() || 'Valid',
    invalidValue: String(row.aadhaarInvalidValue || 'Not Valid').trim() || 'Not Valid',
  };
};

export const buildPhoneValidation = (row) => {
  if (row.dataType !== 'phone') return undefined;
  const mode = row.phoneValidationMode || 'none';
  if (mode === 'none') return emptyPhoneValidation();
  if (mode === 'custom') {
    return {
      mode: 'custom',
      pattern: String(row.phonePattern || '').trim(),
      message: String(row.phoneMessage || '').trim(),
    };
  }
  return { mode, pattern: '', message: String(row.phoneMessage || '').trim() };
};

export const isBlank = (row) =>
  !row.label.trim() &&
  !row.key.trim() &&
  !row.optionsText.trim() &&
  !row.configListId &&
  !row.lookupColumn &&
  !(row.userTagIds || []).length;

export const splitOptions = (text) => [...new Set(String(text).split(',').map((s) => s.trim()).filter(Boolean))];

/** Per-row validation. Blank rows are ignored (no error, not saved). */
export const validateRows = (rows, existingFields, extraReserved, removedIds = []) => {
  // Fields shown as editable rows claim their names in row order; every other field is taken up front.
  // Fields queued for delete (removedIds) free their label/key so recreate-after-delete works before Save.
  const editing = new Set(rows.map((r) => r.existingId).filter(Boolean));
  const removing = new Set(removedIds);
  // Keys already in this grid are owned here — don't flag "Key already used" against a parent
  // copy that Unique-import / ensureFocusDateFields just added to `fields` while Bulk is open.
  const gridKeys = new Set(
    rows.map((r) => String(r.key || '').trim()).filter(Boolean),
  );
  const others = existingFields.filter(
    (f) =>
      !editing.has(f.id) &&
      !removing.has(f.id) &&
      !gridKeys.has(String(f.key || '').trim()),
  );
  const takenKeys = new Map(others.map((f) => [f.key, true]));
  const takenLabels = new Set(others.map((f) => String(f.label).trim().toLowerCase()));
  return rows.map((row) => {
    if (!row.existingId && isBlank(row)) return { blank: true, errors: {} };
    const errors = {};
    const label = row.label.trim();
    const key = row.key.trim();
    const labelKey = label.toLowerCase();

    if (!label) errors.label = 'Label is required';
    else if (takenLabels.has(labelKey)) errors.label = 'Name already used';

    if (!key) errors.key = 'Key is required';
    else if (!isValidFieldKey(key)) errors.key = 'Start with a letter; a-z, 0-9, _';
    else if (!row.existingId && (RESERVED_KEYS.has(key) || extraReserved.has(key) || key.startsWith('sys_'))) errors.key = 'Reserved key';
    else if (takenKeys.has(key)) errors.key = 'Key already used';

    if (!row.lockOptions && OPTIONS_FIELD_TYPES.has(row.dataType)) {
      const source = effectiveSource(row);
      if (source === 'config') {
        if (!row.configListId) errors.optionsText = 'Select a list';
        else if (!getConfigListById(row.configListId)?.options?.length) errors.optionsText = 'List missing or empty';
      } else if (source === 'table') {
        if (!row.lookupTable || !row.lookupColumn) errors.optionsText = 'Select a table and column';
      } else if (source === 'userTags') {
        if (!(row.userTagIds || []).length) errors.optionsText = 'Select at least one tag';
      } else if (!splitOptions(row.optionsText).length) {
        errors.optionsText = 'Add options';
      }
    }

    if (row.dataType === 'linked') {
      const src = rows.find((x) => x.rid === row.linkedRid);
      if (!src || src.rid === row.rid || !isLookupSourceRow(src)) {
        errors.optionsText = 'Fix this link in Groups';
      } else if (!row.linkedColumn) {
        errors.optionsText = 'Fix this link in Groups';
      }
    }

    if (row.dataType === 'phone' && (row.lookupTable || row.lookupColumn) && !isLookupSourceRow(row)) {
      errors.optionsText = 'Select a table and match column';
    }

    if ((row.dataType === 'aadhaar' || row.aadhaarEnabled) && !String(row.aadhaarStatusFieldKey || '').trim()) {
      errors.optionsText = 'Pick the Valid / Not Valid column';
    }

    if (row.dataType === 'fromExam' && !row.examFieldKey) {
      errors.optionsText = 'Pick an exam field';
    }

    if (row.dataType === 'summary' && !normalizeSummaryConfig(row.summary)) {
      errors.optionsText = 'Pick match columns and value columns';
    }

    if (row.dataType === 'lookup') {
      if (!String(row.lookupFromView || '').trim()) {
        errors.optionsText = 'Pick a source tab';
      } else if (!String(row.lookupFromColumn || '').trim()) {
        errors.optionsText = 'Pick a value column';
      } else if (!normalizeLookupFrom({ view: row.lookupFromView, column: row.lookupFromColumn, match: row.lookupFromMatch })) {
        errors.optionsText = 'Pick match key and value column';
      }
    }

    // Max-all-day sum source is resolved from date-shifts; empty formula text is OK.
    const isAllDaySumSourceRow =
      key === DATE_SHIFT_ALL_DAY_KEY || row.dateShift?.kind === 'allDay';
    if (row.dataType === 'formula' && !String(row.formula || '').trim() && !isAllDaySumSourceRow) {
      errors.formula = 'Enter a formula (e.g. {a} / {b} * 100)';
    }

    if (row.dataType === 'phone' && row.phoneValidationMode === 'custom') {
      const pattern = String(row.phonePattern || '').trim();
      if (!pattern) errors.phonePattern = 'Enter a regex pattern';
      else if (!isValidRegexPattern(pattern)) errors.phonePattern = 'Invalid regex';
    }

    if (label) takenLabels.add(labelKey);
    if (key) takenKeys.set(key, true);
    return { blank: false, errors };
  });
};


export const COLUMNS = ['label', 'key', 'type', 'options', 'autofill', 'required', 'unique'];
export const HEADER_WORDS = new Set(['label', 'name', 'field', 'field name', 'field label']);
export const TRUTHY = new Set(['yes', 'y', 'true', '1', 'x', '✓', '✔', 'required', '*']);

/** Parse clipboard text (Excel / Sheets TSV) into a 2D array of strings. */
export const parseGrid = (text) => {
  const grid = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = String(text).replace(/\r\n?/g, '\n');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      grid.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    grid.push(row);
  }
  // Drop trailing fully-empty rows (Excel adds a final newline).
  while (grid.length && grid[grid.length - 1].every((c) => !c.trim())) grid.pop();
  return grid;
};

export const matchAutoFill = (raw) => {
  const w = raw.trim().toLowerCase();
  if (!w) return 'none';
  return AUTO_FILL_OPTIONS.find((o) => o.value.toLowerCase() === w || o.label.toLowerCase().startsWith(w))?.value || null;
};

/** A valid, unused key suggested from a label: `Center Code` → `center_code`, then `_2`, `_3` on clashes. */
export const suggestKey = (label, taken) => {
  let base = normalizeFieldKey(slugifyKey(label)) || 'field';
  if (!/^[a-z]/.test(base) || base === 'id' || base.startsWith('sys_')) base = `f_${base}`.slice(0, 40);
  let key = base;
  for (let n = 2; taken.has(key); n += 1) {
    const suffix = `_${n}`;
    key = `${base.slice(0, 40 - suffix.length)}${suffix}`;
  }
  return key;
};

/** Apply one pasted cell to a row. Returns [patch, problem|null]. */
export const cellPatch = (colName, raw) => {
  const v = String(raw).trim();
  switch (colName) {
    case 'label':
      return [{ label: v.replace(/\*$/, '').trim(), ...(v.endsWith('*') ? { required: true } : {}) }, null];
    case 'key':
      return [{ key: normalizeFieldKey(v), keyTouched: Boolean(v) }, null];
    case 'type': {
      if (!v) return [{}, null];
      const t = resolveType(v, BULK_TYPES);
      return t ? [{ dataType: t }, null] : [{}, `type "${v}"`];
    }
    case 'options': {
      // A pasted cell that is exactly a Config list's name links the field to that list.
      const list = v
        ? loadConfigDropdownLists().find((l) => String(l.name).trim().toLowerCase() === v.toLowerCase())
        : null;
      return list
        ? [{ optionsSource: 'config', configListId: list.id, optionsText: '' }, null]
        : [{ optionsSource: 'manual', configListId: '', optionsText: v }, null];
    }
    case 'autofill': {
      const a = matchAutoFill(v);
      return a ? [{ autoFill: a }, null] : [{}, `auto-fill "${v}"`];
    }
    case 'required':
      return [{ required: TRUTHY.has(v.toLowerCase()) }, null];
    case 'unique':
      return [{ unique: TRUTHY.has(v.toLowerCase()) }, null];
    default:
      return [{}, null];
  }
};

/** Words accepted in the Type column for each dropdown type (label, value and aliases). */
export const TYPE_WORDS = BULK_TYPES.map((t) => {
  const words = new Set([t.label.toLowerCase(), t.value]);
  Object.entries(TYPE_ALIASES).forEach(([alias, target]) => {
    if (target === t.value) words.add(alias);
  });
  return { value: t.value, label: t.label, words: [...words] };
});

export const SAMPLE_CSV = [
  ['Label', 'Key', 'Type', 'Options', 'Required'],
  ['Roll No', 'roll_no', 'text', '', 'yes'],
  ['Candidate Name', 'candidate_name', 'text', '', 'yes'],
  ['Marks', 'marks', 'number', '', 'no'],
  ['Exam Date', 'exam_date', 'date', '', 'no'],
  ['Center', 'center', 'dropdown', 'Lucknow, Delhi, Noida', 'no'],
  ['Present', 'present', 'yes/no', '', 'no'],
]
  .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(','))
  .join('\r\n');

export const downloadSample = () => {
  // BOM so Excel reads the file as UTF-8.
  const blob = new Blob([`\uFEFF${SAMPLE_CSV}\r\n`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'exam-fields-sample.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
