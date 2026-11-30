import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ExamDayImportChecklist from './ExamDayImportChecklist.jsx';
import { AlertCircle, CheckCircle2, Check, ChevronDown, Copy, CornerDownRight, CalendarDays, Download, GripVertical, Info, Link2, ListPlus, Network, Pin, PinOff, Plus, Rows3, Search, Sparkles, Trash2, X } from 'lucide-react';
import {
  CENTER_CSR_LOOKUP_DEFAULT_MATCH,
  DEFAULT_EXAM_VIEW,
  EXAM_DAY_VIEW,
  examViewLabel,
  importedSourceLabel,
  normalizeLookupFrom,
  sourceNameInitials,
} from '@exam-view/shared';
import {
  LOOKUP_LOCAL_MATCH_OPTIONS,
  buildLookupMatchFromUi,
  lookupChipText,
  lookupSourceViewLabel,
} from './centerCsrLookupUi';
import {
  buildMissingExamDayImportFields,
  getExamDayImportFieldPlan,
  isExamDayTimestampField,
  orderExamDayImportFields,
} from './examDayExpand';
import { useConfirm } from '../../feedback';
import {
  EXAM_FIELD_TYPES,
  AUTO_FILL_OPTIONS,
  OPTIONS_FIELD_TYPES,
  CHOICE_FIELD_TYPES,
  DATE_LINK_TYPES,
  PHONE_VALIDATION_PRESETS,
  UNIQUE_FIELD_TYPES,
  emptyPhoneValidation,
  isValidRegexPattern,
  normalizeFieldKey,
  slugifyKey,
  isValidFieldKey,
} from './examFieldTypes';
import { SearchableSelect } from './SearchableSelect';
import { getConfigListById, loadConfigDropdownLists } from '../settings/configStorage';
import { fetchConfigLists } from '../settings/configListApi';
import { listLookupSources } from './tableLookupApi';
import { parseBulkFields, resolveType, toFieldDefinition, TYPE_ALIASES } from './examBulkFields';
import { SCHEDULE_ROLE_OPTIONS } from './examDateWindow';
import { TagPickCellButton } from './TagMultiPicker';
import { listAssignableTags } from './assigneeApi';
import { ImportFieldsFromTabModal } from './ImportFieldsFromTabModal';
import { SummaryColumnModal } from './SummaryColumnModal';
import { LookupColumnModal } from './LookupColumnModal';
import { normalizeSummaryConfig, summaryChipText } from './examSummaryFields';
import {
  focusDateTargetsFromAggregates,
  normalizeUniqueRowAggregates,
  normalizeUniqueRowKeys,
  uniqueRowKeysLabel,
} from './examUniqueRows';
import {
  DATE_SHIFT_ALL_DAY_KEY,
  DATE_SHIFT_ALL_DAY_TYPES,
  DATE_SHIFT_COLUMN_COLORS,
  DATE_SHIFT_COLUMN_WIDTH_MAX,
  DATE_SHIFT_COLUMN_WIDTH_MIN,
  DATE_SHIFT_SUMMARY_TYPES,
  FOCUS_MAX_ALL_DAY_COLUMN_KEY,
  FOCUS_TOTAL_CENTER_COLUMN_KEY,
  aggregateShiftValues,
  allDayColumnLabel,
  dateShiftsConfigEqual,
  emptyAllDayColumn,
  emptyDateShiftColumnWidths,
  emptyDateShiftsConfig,
  emptySummaryColumn,
  ensureFocusDateFields,
  isFocusDateField,
  hexWithAlpha,
  newShiftColumn,
  normalizeColumnColor,
  normalizeDateShiftColumnWidths,
  normalizeDateShiftsConfig,
  resolveDateShiftColumnWidth,
  shiftMaxColumnLabel,
  summaryColumnLabel,
} from './dateShiftsConfig';

/** Compact px width field for All day / Shifts / Summary (right side). */
const DateShiftPxInput = ({ value, onChange, disabled = false, label = 'Width' }) => {
  const px = resolveDateShiftColumnWidth(value);
  return (
    <label className={`exams-date-shifts-px${disabled ? ' is-disabled' : ''}`} title={`${label} in pixels`}>
      <span className="exams-date-shifts-px-label sr-only">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={DATE_SHIFT_COLUMN_WIDTH_MIN}
        max={DATE_SHIFT_COLUMN_WIDTH_MAX}
        step={4}
        value={px}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.value)}
        onBlur={(e) => onChange?.(resolveDateShiftColumnWidth(e.target.value))}
        aria-label={label}
      />
      <span className="exams-date-shifts-px-unit" aria-hidden="true">
        px
      </span>
    </label>
  );
};

/** Inline color: 2 presets + free picker — sits on the type row. */
const DateShiftColumnColorPicker = ({ value, onChange, disabled = false, label = 'Column color' }) => {
  const color = normalizeColumnColor(value);
  const isCustom = Boolean(color) && !DATE_SHIFT_COLUMN_COLORS.includes(color);
  return (
    <div
      className={`exams-date-shifts-color-inline${disabled ? ' is-disabled' : ''}`}
      role="group"
      aria-label={label}
    >
      <div className="exams-date-shifts-color-presets">
        {DATE_SHIFT_COLUMN_COLORS.map((hex) => (
          <button
            key={hex}
            type="button"
            className={`exams-date-shifts-color-dot${color === hex ? ' is-active' : ''}`}
            style={{ backgroundColor: hex }}
            disabled={disabled}
            aria-pressed={color === hex}
            aria-label={`Use ${hex}`}
            title={hex}
            onClick={() => onChange(color === hex ? '' : hex)}
          />
        ))}
      </div>
      <label
        className={`exams-date-shifts-color-well${color ? ' is-filled' : ''}${isCustom ? ' is-custom' : ''}`}
        title={color ? `${label}: ${color}` : `${label} (pick any color)`}
        style={color ? { backgroundColor: color } : undefined}
      >
        <input
          type="color"
          value={color || '#5c43fa'}
          disabled={disabled}
          onChange={(e) => onChange(normalizeColumnColor(e.target.value))}
          aria-label={`${label} picker`}
        />
      </label>
      {color ? (
        <button
          type="button"
          className="exams-date-shifts-color-clear"
          disabled={disabled}
          onClick={() => onChange('')}
          title="Clear color"
          aria-label={`Clear ${label}`}
        >
          ×
        </button>
      ) : null}
    </div>
  );
};

const OPTIONS_SOURCES = [
  { value: 'manual', label: 'Typed' },
  { value: 'config', label: 'Config list' },
  { value: 'table', label: 'Table column' },
  { value: 'userTags', label: 'User tags' },
];

const BULK_TYPES_BASE = EXAM_FIELD_TYPES.filter(
  (t) =>
    t.value !== 'composite' &&
    t.value !== 'linked' &&
    t.value !== 'combined' &&
    t.value !== 'summary' &&
    t.value !== 'lookup',
);

const LOOKUP_TYPE = EXAM_FIELD_TYPES.find((t) => t.value === 'lookup');

/** Lookup is Center-CSR-Matching only (business-key join into other Device Master tabs). */
const bulkTypesForView = (currentView) => {
  if (String(currentView || '').trim() === 'center-csr-matching' && LOOKUP_TYPE) {
    return [...BULK_TYPES_BASE, LOOKUP_TYPE];
  }
  return BULK_TYPES_BASE;
};

/** Paste / type-word matching includes Lookup even when the view dropdown omits it. */
const BULK_TYPES = LOOKUP_TYPE ? [...BULK_TYPES_BASE, LOOKUP_TYPE] : BULK_TYPES_BASE;

const isBulkableField = (f, types = BULK_TYPES) =>
  f?.dataType === 'linked' ||
  f?.dataType === 'combined' ||
  f?.dataType === 'summary' ||
  f?.dataType === 'lookup' ||
  types.some((t) => t.value === f?.dataType);

const INITIAL_ROWS = 5;
const MAX_ROWS = 100;
const RESERVED_KEYS = new Set(['id']);

let rowSeq = 0;
const newRow = (dataType = 'text') => ({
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
const rowFromField = (f) => {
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
    ...newRow(f.dataType),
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
const effectiveSource = (r) => {
  if (!OPTIONS_FIELD_TYPES.has(r.dataType)) return 'manual';
  if (!CHOICE_FIELD_TYPES.has(r.dataType)) return 'manual';
  return r.optionsSource || 'manual';
};

/** Dropdown/status table lookup, or phone exact-match lookup — can own Linked value fields. */
const isLookupSourceRow = (r) =>
  Boolean(r?.lookupTable && r?.lookupColumn) &&
  (effectiveSource(r) === 'table' || r.dataType === 'phone');

const optionsPart = (r) => {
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
const phoneLookupPart = (r) => {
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

const rowToItem = (r, allowUnique = false, { seedApiHeader = false } = {}) => {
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
const changedField = (r, allowUnique = false, opts = {}) => {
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

const buildPhoneValidation = (row) => {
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

const isBlank = (row) =>
  !row.label.trim() &&
  !row.key.trim() &&
  !row.optionsText.trim() &&
  !row.configListId &&
  !row.lookupColumn &&
  !(row.userTagIds || []).length;

const splitOptions = (text) => [...new Set(String(text).split(',').map((s) => s.trim()).filter(Boolean))];

/** Per-row validation. Blank rows are ignored (no error, not saved). */
const validateRows = (rows, existingFields, extraReserved, removedIds = []) => {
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
        errors.optionsText = 'Pick the field it depends on';
      } else if (!row.linkedColumn) {
        errors.optionsText = 'Pick a column';
      }
    }

    if (row.dataType === 'phone' && (row.lookupTable || row.lookupColumn) && !isLookupSourceRow(row)) {
      errors.optionsText = 'Select a table and match column';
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


const COLUMNS = ['label', 'key', 'type', 'options', 'autofill', 'required', 'unique'];
const HEADER_WORDS = new Set(['label', 'name', 'field', 'field name', 'field label']);
const TRUTHY = new Set(['yes', 'y', 'true', '1', 'x', '✓', '✔', 'required', '*']);

/** Parse clipboard text (Excel / Sheets TSV) into a 2D array of strings. */
const parseGrid = (text) => {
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

const matchAutoFill = (raw) => {
  const w = raw.trim().toLowerCase();
  if (!w) return 'none';
  return AUTO_FILL_OPTIONS.find((o) => o.value.toLowerCase() === w || o.label.toLowerCase().startsWith(w))?.value || null;
};

/** A valid, unused key suggested from a label: `Center Code` → `center_code`, then `_2`, `_3` on clashes. */
const suggestKey = (label, taken) => {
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
const cellPatch = (colName, raw) => {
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
const TYPE_WORDS = BULK_TYPES.map((t) => {
  const words = new Set([t.label.toLowerCase(), t.value]);
  Object.entries(TYPE_ALIASES).forEach(([alias, target]) => {
    if (target === t.value) words.add(alias);
  });
  return { value: t.value, label: t.label, words: [...words] };
});

const SAMPLE_CSV = [
  ['Label', 'Key', 'Type', 'Options', 'Auto-fill', 'Required'],
  ['Roll No', 'roll_no', 'text', '', 'none', 'yes'],
  ['Candidate Name', 'candidate_name', 'text', '', 'none', 'yes'],
  ['Marks', 'marks', 'number', '', 'none', 'no'],
  ['Exam Date', 'exam_date', 'date', '', 'today', 'no'],
  ['Center', 'center', 'dropdown', 'Lucknow, Delhi, Noida', 'none', 'no'],
  ['Present', 'present', 'yes/no', '', 'none', 'no'],
]
  .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(','))
  .join('\r\n');

const downloadSample = () => {
  // BOM so Excel reads the file as UTF-8.
  const blob = new Blob([`﻿${SAMPLE_CSV}\r\n`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'exam-fields-sample.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const BulkFieldsModal = ({
  fields,
  onClose,
  onAdd,
  title = 'Bulk add fields',
  /** Where the user is editing, e.g. "Field preset · Bio-Metric · Mock Day". */
  workingContext = '',
  labelPlaceholder = 'e.g. Exam Type',
  keyPlaceholder = 'exam_type',
  reservedKeys = [],
  allowUnique = false,
  saving = false,
  error = '',
  examSourceFields = [],
  /** When set with currentView, enables “Import from tab” on an exam page. */
  examId = null,
  currentView = null,
  /** Other field presets — enables “Import from preset” on Settings → Field presets. */
  presetSources = null,
  sourcesEmptyHint = '',
  /** Open the Import picker as soon as Bulk add opens (rail shortcut “+ Import from preset”). */
  autoOpenImport = false,
  /** Prefill Import’s source preset (from the rail preset dropdown). */
  initialImportPresetId = '',
  /** Current preset service — maps sharedFromView → source preset name for badges. */
  currentServiceValue = '',
  /** Existing unique-import config (features) so Import can re-edit it. */
  uniqueRowKeys = null,
  uniqueRowAggregates = null,
  /** Apply unique keys / count / sum as soon as Import finishes (don’t wait for Bulk Save). */
  onUniqueImportChange = null,
  /** Apply a field delete to the parent draft immediately so reopen doesn’t bring it back. */
  onFieldRemoved = null,
  /** Date × shift column template stored on features.dateShifts. */
  dateShifts = null,
  /**
   * Date shifts are Center list only. Defaults from `currentView === center-list`.
   * Pass false to hide even on Center list.
   */
  enableDateShifts = null,
  /** Center-list–hidden shift ids — skip those families in Exam Day import checklist. */
  hiddenExamDayShiftIds = null,
  /**
   * Device Master presets: show API header column (TrustView response key).
   * Stable when Label changes later; seeds from Label when empty on save.
   */
  enableApiHeader = false,
}) => {
  const examFieldOptions = (examSourceFields || [])
    .filter((f) => f?.key)
    .map((f) => ({ value: f.key, label: f.label || f.key }));
  const viewBulkTypes = useMemo(() => bulkTypesForView(currentView), [currentView]);
  const sourceLabelOpts = {
    presets: Array.isArray(presetSources) ? presetSources : [],
    preferredService: currentServiceValue,
  };
  const initialRows = () => {
    let existing = fields
      .filter((f) => isBulkableField(f, viewBulkTypes))
      .map((f) => {
        const row = rowFromField(f);
        // Backfill preset name for older imports that only stored the view key.
        if (row.sharedFromView && !row.sharedFromLabel) {
          const resolved = importedSourceLabel(row, sourceLabelOpts);
          if (resolved && resolved !== examViewLabel(row.sharedFromView)) {
            row.sharedFromLabel = resolved;
          }
        }
        return row;
      });
    // Exam Day: counts → Max Day N → Reached → Status → Max Status → First/Last T.
    if (String(currentView || '') === EXAM_DAY_VIEW) {
      existing = orderExamDayImportFields(existing);
    }
    // A Linked value points at the row (field) it reads from.
    existing.forEach((r) => {
      if (r.linkedKey) r.linkedRid = existing.find((x) => x.key === r.linkedKey)?.rid || '';
    });
    return [...existing, ...Array.from({ length: INITIAL_ROWS }, () => newRow())];
  };
  const [rows, setRows] = useState(initialRows);
  const existingCount = rows.filter((r) => r.existingId).length;
  const maxRows = MAX_ROWS + existingCount;
  const bodyRef = useRef(null);
  const focusHandleRidRef = useRef(null);
  useEffect(() => {
    const rid = focusHandleRidRef.current;
    if (!rid) return;
    focusHandleRidRef.current = null;
    tableRef.current?.querySelector(`[data-grip="${rid}"]`)?.focus();
  });
  const tableRef = useRef(null);
  const focusRidRef = useRef(null);

  const [tab, setTab] = useState('fields'); // 'fields' | 'dateShifts' | 'deps'
  /** Filter Bulk fields table by label / key / type. */
  const [fieldSearch, setFieldSearch] = useState('');
  const showDateShifts =
    enableDateShifts == null
      ? String(currentView || '') === DEFAULT_EXAM_VIEW
      : Boolean(enableDateShifts);
  const showExamDayImport = String(currentView || '') === EXAM_DAY_VIEW;
  // null = auto (collapsed when ready, open when columns are missing); boolean = user choice
  const [examDayOpenPref, setExamDayOpenPref] = useState(null);
  useEffect(() => {
    if (!showDateShifts && tab === 'dateShifts') setTab('fields');
  }, [showDateShifts, tab]);

  /** Center list date×shift template for this service — drives S1/S2 suggestions. */
  const centerListDateShiftsForExamDay = useMemo(() => {
    if (!showExamDayImport) return null;
    const list = Array.isArray(presetSources) ? presetSources : [];
    const svc = String(currentServiceValue || '').trim().toLowerCase();
    const centerPresets = list.filter(
      (p) => String(p?.view || DEFAULT_EXAM_VIEW) === DEFAULT_EXAM_VIEW,
    );
    const sameService = svc
      ? centerPresets.filter((p) => String(p?.serviceValue || '').trim().toLowerCase() === svc)
      : [];
    const pick = sameService[0] || centerPresets[0] || null;
    return pick?.features?.dateShifts || null;
  }, [showExamDayImport, presetSources, currentServiceValue]);

  const examDayImportPlan = useMemo(() => {
    if (!showExamDayImport) return null;
    const fieldLike = rows
      .filter((r) => String(r.key || '').trim() || String(r.label || '').trim())
      .map((r) => ({
        key: String(r.key || '').trim(),
        label: String(r.label || '').trim(),
        dataType: r.dataType,
        examDayShiftId: r.examDayShiftId,
        examDayImportRole: r.examDayImportRole,
        formula: r.formula,
      }));
    return getExamDayImportFieldPlan({
      fields: fieldLike,
      centerListDateShifts: centerListDateShiftsForExamDay,
      hiddenShiftIds: hiddenExamDayShiftIds,
    });
  }, [showExamDayImport, rows, centerListDateShiftsForExamDay, hiddenExamDayShiftIds]);

  const addExamDayImportColumns = () => {
    if (!examDayImportPlan) return;
    const fieldLike = rows
      .filter((r) => String(r.key || '').trim())
      .map((r) => ({
        key: String(r.key || '').trim(),
        label: String(r.label || '').trim(),
        dataType: r.dataType,
        examDayShiftId: r.examDayShiftId,
        examDayImportRole: r.examDayImportRole,
        formula: r.formula,
      }));
    const missing = buildMissingExamDayImportFields({
      fields: fieldLike,
      centerListDateShifts: centerListDateShiftsForExamDay,
      hiddenShiftIds: hiddenExamDayShiftIds,
    });
    setRows((prev) => {
      const used = new Set(prev.map((r) => String(r.key || '').trim()).filter(Boolean));
      const additions = [];
      let next = prev.map((r) => ({ ...r }));

      const applyDefToRow = (row, def) => {
        row.label = def.label;
        row.key = def.key;
        row.keyTouched = true;
        row.dataType = def.dataType;
        row.examDayShiftId = def.examDayShiftId || '';
        row.examDayImportRole = def.examDayImportRole || '';
        if (def.optionsText || (Array.isArray(def.options) && def.options.length)) {
          row.optionsSource = 'manual';
          row.optionsText = def.optionsText || def.options.join(', ');
        }
        if (def.formula != null) row.formula = String(def.formula || '');
        return row;
      };

      missing.forEach((def) => {
        if (def.updateExisting) {
          const idx = next.findIndex((r) => String(r.key || '').trim() === def.key);
          if (idx >= 0) {
            next[idx] = applyDefToRow({ ...next[idx] }, def);
          }
          return;
        }
        if (used.has(def.key)) return;
        used.add(def.key);
        const row = applyDefToRow(newRow(def.dataType), def);
        additions.push(row);
      });

      // Pull every First/Last T. to the bottom (before blank rows / Created·Modify on the table).
      const blanks = [];
      const filled = [];
      [...next, ...additions].forEach((r) => {
        const empty =
          !r.existingId && !String(r.label || '').trim() && !String(r.key || '').trim();
        if (empty) blanks.push(r);
        else filled.push(r);
      });
      const seenRid = new Set();
      const seenKey = new Set();
      const uniqueFilled = [];
      filled.forEach((r) => {
        const key = String(r.key || '').trim();
        if (seenRid.has(r.rid)) return;
        if (key && seenKey.has(key)) return;
        seenRid.add(r.rid);
        if (key) seenKey.add(key);
        uniqueFilled.push(r);
      });
      next = [
        ...orderExamDayImportFields(uniqueFilled),
        ...(blanks.length ? blanks : [newRow()]),
      ];
      const focusAdd = additions.find((a) => !isExamDayTimestampField(a)) || additions[0];
      focusRidRef.current = focusAdd?.rid || null;
      return next.slice(0, maxRows);
    });
    setTab('fields');
  };
  const initialDateShifts = useMemo(
    () => normalizeDateShiftsConfig(dateShifts || emptyDateShiftsConfig()),
    // Only seed from the prop when the modal mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [shiftDraft, setShiftDraft] = useState(() => {
    const cfg = normalizeDateShiftsConfig(dateShifts || emptyDateShiftsConfig());
    return {
      summaryColumn: { ...cfg.summaryColumn },
      allDayColumn: { ...cfg.allDayColumn },
      columnWidths: { ...cfg.columnWidths },
      // Keep one blank row so the user can type immediately.
      shifts: cfg.shifts.length ? cfg.shifts.map((s) => ({ ...s })) : [newShiftColumn()],
    };
  });
  const dateShiftsDirty = useMemo(() => {
    if (!showDateShifts) return false;
    const next = normalizeDateShiftsConfig({
      summaryColumn: shiftDraft.summaryColumn,
      allDayColumn: shiftDraft.allDayColumn,
      columnWidths: shiftDraft.columnWidths,
      shifts: shiftDraft.shifts,
      dates: initialDateShifts.dates,
    });
    return !dateShiftsConfigEqual(initialDateShifts, next);
  }, [shiftDraft, initialDateShifts, showDateShifts]);
  const columnWidths = normalizeDateShiftColumnWidths(shiftDraft.columnWidths);
  const filledShiftCount = shiftDraft.shifts.filter((s) => String(s.label || '').trim()).length;
  const shiftMaxCount = shiftDraft.shifts.filter(
    (s) => String(s.label || '').trim() && s.maxEnabled,
  ).length;
  const summaryOn = Boolean(shiftDraft.summaryColumn?.enabled);
  const allDayOn = Boolean(shiftDraft.allDayColumn?.enabled);
  const summaryHeader = summaryColumnLabel(shiftDraft.summaryColumn);
  const allDayHeader = allDayColumnLabel(shiftDraft.allDayColumn);
  const confirm = useConfirm();
  const [removedIds, setRemovedIds] = useState([]); // existing field ids to delete on save
  /** User deleted Date Total Center / Date Max All Day — don’t auto-reinsert them this session. */
  const [suppressedFocusKeys, setSuppressedFocusKeys] = useState(() => new Set());
  /** Ids already pushed to the parent draft via onFieldRemoved (don’t count as discardable). */
  const liveRemovedIdsRef = useRef(new Set());
  const [lookupSources, setLookupSources] = useState([]);
  const [assignableTags, setAssignableTags] = useState([]);
  const [importOpen, setImportOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryEditRid, setSummaryEditRid] = useState(null);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupEditRid, setLookupEditRid] = useState(null);
  /** Open Import modal scrolled to Unique import (edit existing unique key / count / sum). */
  const [importFocusUnique, setImportFocusUnique] = useState(false);
  /** Composite unique row keys / aggregates from “Unique import” — applied on Save via meta. */
  const [pendingUniqueRowKeys, setPendingUniqueRowKeys] = useState(null);
  const [pendingUniqueRowAggregates, setPendingUniqueRowAggregates] = useState(null);
  const hasUniqueImportConfig =
    (Array.isArray(uniqueRowKeys) && uniqueRowKeys.length > 0) ||
    (Array.isArray(pendingUniqueRowKeys) && pendingUniqueRowKeys.length > 0) ||
    (Array.isArray(uniqueRowAggregates) && uniqueRowAggregates.length > 0) ||
    (Array.isArray(pendingUniqueRowAggregates) && pendingUniqueRowAggregates.length > 0);
  const activeUniqueKeys = useMemo(
    () =>
      normalizeUniqueRowKeys(
        Array.isArray(pendingUniqueRowKeys) ? pendingUniqueRowKeys : uniqueRowKeys,
      ),
    [pendingUniqueRowKeys, uniqueRowKeys],
  );
  const activeUniqueAggregates = useMemo(
    () =>
      normalizeUniqueRowAggregates(
        Array.isArray(pendingUniqueRowAggregates)
          ? pendingUniqueRowAggregates
          : uniqueRowAggregates,
      ),
    [pendingUniqueRowAggregates, uniqueRowAggregates],
  );
  /** Per field key → roles in Unique import (unique key / count target / sum target or source). */
  const uniqueRoleByKey = useMemo(() => {
    const map = new Map();
    const add = (key, role) => {
      const k = String(key || '').trim();
      if (!k) return;
      const prev = map.get(k) || [];
      if (!prev.includes(role)) map.set(k, [...prev, role]);
    };
    activeUniqueKeys.forEach((k, i) => add(k, `unique · ${i + 1}`));
    let hasCount = false;
    let hasAllDaySum = false;
    activeUniqueAggregates.forEach((rule) => {
      if (rule.op === 'count') {
        hasCount = true;
        add(rule.targetKey, 'count');
      }
      if (rule.op === 'sum') {
        add(rule.targetKey, 'sum');
        if (rule.sourceKey) add(rule.sourceKey, 'sum src');
        if (
          rule.sourceKey === DATE_SHIFT_ALL_DAY_KEY ||
          /allday/i.test(String(rule.sourceKey || ''))
        ) {
          hasAllDaySum = true;
        }
      }
      if (rule.whereKey) add(rule.whereKey, 'where');
    });
    if (hasCount) add(FOCUS_TOTAL_CENTER_COLUMN_KEY, 'date count');
    if (hasAllDaySum) add(FOCUS_MAX_ALL_DAY_COLUMN_KEY, 'date max');
    return map;
  }, [activeUniqueKeys, activeUniqueAggregates]);

  // Presets / pages: show Date Total Center & Date Max All Day when Unique import needs them.
  // Skip keys the user deleted this session; always de-dupe by key (import + ensure can race).
  useEffect(() => {
    const { countTargetKey, sumTargetKey } = focusDateTargetsFromAggregates(activeUniqueAggregates);
    if (!countTargetKey && !sumTargetKey) return;
    setRows((prev) => {
      const filled = prev.filter((r) => String(r.key || '').trim());
      const blanks = prev.filter((r) => !String(r.key || '').trim());
      const stubFields = [];
      const stubSeen = new Set();
      for (const r of filled) {
        const k = String(r.key || '').trim();
        if (!k || stubSeen.has(k)) continue;
        stubSeen.add(k);
        stubFields.push({
          key: r.key,
          label: r.label,
          dataType: r.dataType || 'text',
          focusDateColumn: r.focusDateColumn,
          id: r.existingId || r.rid,
        });
      }
      const { fields: ensured, changed } = ensureFocusDateFields(stubFields, {
        countTargetKey: suppressedFocusKeys.has(FOCUS_TOTAL_CENTER_COLUMN_KEY)
          ? ''
          : countTargetKey,
        sumTargetKey: suppressedFocusKeys.has(FOCUS_MAX_ALL_DAY_COLUMN_KEY) ? '' : sumTargetKey,
      });
      const byKey = new Map(filled.map((r) => [String(r.key || '').trim(), r]));
      const parentByKey = new Map(
        (Array.isArray(fields) ? fields : [])
          .filter((f) => f?.key)
          .map((f) => [String(f.key).trim(), f]),
      );
      const nextFilled = [];
      const outSeen = new Set();
      for (const f of ensured) {
        const k = String(f.key || '').trim();
        if (!k || outSeen.has(k) || suppressedFocusKeys.has(k)) continue;
        outSeen.add(k);
        const existing = byKey.get(k);
        if (existing) {
          nextFilled.push({
            ...existing,
            focusDateColumn: f.focusDateColumn || existing.focusDateColumn,
            label: existing.label || f.label,
            dataType:
              k === FOCUS_TOTAL_CENTER_COLUMN_KEY || k === FOCUS_MAX_ALL_DAY_COLUMN_KEY
                ? 'number'
                : existing.dataType,
          });
        } else {
          // Prefer the parent field (may already exist from ExamFieldBuilder ensure).
          const parent = parentByKey.get(k);
          if (parent?.id) {
            nextFilled.push({
              ...rowFromField(parent),
              existingId: parent.id,
              orig: {
                label: parent.label || '',
                key: parent.key || '',
                dataType: parent.dataType || 'number',
              },
              keyTouched: true,
              focusDateColumn: f.focusDateColumn || parent.focusDateColumn,
            });
          } else {
            nextFilled.push({
              ...rowFromField({ ...f, id: undefined, dataType: 'number' }),
              existingId: null,
              orig: null,
              keyTouched: true,
              focusDateColumn: f.focusDateColumn,
            });
          }
        }
      }
      // Keep any non-focus filled rows that ensure dropped, still de-duped.
      for (const r of filled) {
        const k = String(r.key || '').trim();
        if (!k || outSeen.has(k)) continue;
        outSeen.add(k);
        nextFilled.push(r);
      }
      const next = [...nextFilled, ...blanks];
      if (!changed && next.length === prev.length) {
        const same = next.every((r, i) => r.rid === prev[i]?.rid && r.key === prev[i]?.key);
        if (same) return prev;
      }
      return next;
    });
  }, [activeUniqueAggregates, suppressedFocusKeys, fields]);
  const uniqueImportSummary = useMemo(() => {
    if (!activeUniqueKeys.length && !activeUniqueAggregates.length) return '';
    const keyPart = activeUniqueKeys.length
      ? `Unique key: ${uniqueRowKeysLabel(
          rows.map((r) => ({ key: r.key, label: r.label })),
          activeUniqueKeys,
        ) || activeUniqueKeys.join(' · ')}`
      : '';
    const resultPart = activeUniqueAggregates
      .map((rule) => {
        const target =
          rows.find((r) => r.key === rule.targetKey)?.label || rule.targetKey;
        const whereField =
          rule.whereKey &&
          (rows.find((r) => r.key === rule.whereKey)?.label || rule.whereKey);
        const whereOpLabel =
          rule.whereOp === 'neq'
            ? '≠'
            : rule.whereOp === 'filled'
              ? 'filled'
              : rule.whereOp === 'empty'
                ? 'empty'
                : '=';
        const wherePart = whereField
          ? rule.whereOp === 'filled' || rule.whereOp === 'empty'
            ? ` where ${whereField} ${whereOpLabel}`
            : ` where ${whereField} ${whereOpLabel} ${rule.whereValue || ''}`
          : '';
        if (rule.op === 'count') return `Count${wherePart} → ${target}`;
        const source =
          rows.find((r) => r.key === rule.sourceKey)?.label || rule.sourceKey || 'source';
        return `Sum(${source})${wherePart} → ${target}`;
      })
      .join(' · ');
    return [keyPart, resultPart].filter(Boolean).join(' · ');
  }, [activeUniqueKeys, activeUniqueAggregates, rows]);

  const openImportModal = (focusUnique = false) => {
    setImportFocusUnique(Boolean(focusUnique));
    setImportOpen(true);
  };
  const canImportFromExam = Boolean(examId && currentView);
  // Explicit null = feature off; [] still shows the button (empty state inside the modal).
  const canImportFromPreset = !examId && Array.isArray(presetSources);
  const canImportShared = canImportFromExam || canImportFromPreset;
  useEffect(() => {
    if (autoOpenImport && canImportShared) openImportModal(false);
    // Only on open — the shortcut should not re-trigger after the picker closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    let cancelled = false;
    listLookupSources()
      .then((rows) => {
        if (!cancelled) setLookupSources(rows);
      })
      .catch(() => {});
    listAssignableTags()
      .then((rows) => {
        if (!cancelled) setAssignableTags(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const reservedSet = useMemo(() => new Set(reservedKeys), [reservedKeys]);
  const validation = useMemo(
    () => validateRows(rows, fields, reservedSet, removedIds),
    [rows, fields, reservedSet, removedIds],
  );
  const filled = validation.filter((v) => !v.blank);
  const errorCount = filled.filter((v) => Object.keys(v.errors).length).length;
  const validCount = filled.length - errorCount;
  // Linked rows point at their source by row id while editing; saving needs that field's key.
  const resolvedRows = useMemo(
    () =>
      rows.map((r) =>
        r.dataType === 'linked'
          ? { ...r, linkedFieldKey: rows.find((x) => x.rid === r.linkedRid)?.key.trim() || '' }
          : r,
      ),
    [rows],
  );
  const changedIds = useMemo(
    () => new Set(resolvedRows.filter((r) => r.existingId && changedField(r)).map((r) => r.rid)),
    [resolvedRows],
  );
  const newCount = rows.filter((r, i) => !r.existingId && !validation[i].blank).length;
  const updateCount = changedIds.size;
  const fieldPending = newCount + updateCount + removedIds.length;
  const uniqueKeysDirty = Array.isArray(pendingUniqueRowKeys) && pendingUniqueRowKeys.length > 0;
  const uniqueAggregatesDirty =
    Array.isArray(pendingUniqueRowAggregates) && pendingUniqueRowAggregates.length > 0;
  const uniqueImportDirty = uniqueKeysDirty || uniqueAggregatesDirty;
  // Drag reorder alone must unlock Save — content signatures do not change.
  const orderDirty = useMemo(() => {
    const original = (fields || []).filter((f) => isBulkableField(f, viewBulkTypes)).map((f) => `id:${f.id}`).join('\0');
    const current = rows
      .filter((r, i) => r.existingId || !validation[i].blank)
      .map((r) => (r.existingId ? `id:${r.existingId}` : `key:${String(r.key || '').trim()}`))
      .join('\0');
    return Boolean(original || current) && original !== current;
  }, [fields, rows, validation, viewBulkTypes]);
  const pending =
    fieldPending + (dateShiftsDirty ? 1 : 0) + (uniqueImportDirty ? 1 : 0) + (orderDirty ? 1 : 0);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        // An open dropdown menu takes the first Escape; the next one closes the modal.
        if (document.querySelector('.exams-search-select-portal')) {
          document.dispatchEvent(new MouseEvent('mousedown'));
          return;
        }
        requestClose();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
    // requestClose closes over latest pending counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirm, onClose, pending, removedIds, newCount, updateCount, dateShiftsDirty, uniqueImportDirty, orderDirty]);

  useEffect(() => {
    if (!focusRidRef.current) return;
    const el = bodyRef.current?.querySelector(`[data-rid="${focusRidRef.current}"] [data-col="label"]`);
    focusRidRef.current = null;
    el?.focus();
  }, [rows.length]);

  const update = (rid, patch) =>
    setRows((prev) => {
      const role = patch.scheduleRole;
      const exclusive = role === 'start' || role === 'end';
      return prev.map((r) => {
        if (r.rid === rid) return { ...r, ...patch };
        // Only one field can be Schedule start / Schedule end.
        if (exclusive && r.scheduleRole === role) return { ...r, scheduleRole: '' };
        return r;
      });
    });

  const setLabel = (rid, label) =>
    setRows((prev) =>
      prev.map((r) => {
        if (r.rid !== rid) return r;
        const next = { ...r, label };
        if (!r.keyTouched) next.key = label.trim() ? normalizeFieldKey(slugifyKey(label)) : '';
        return next;
      })
    );

  const addRow = (afterRid) => {
    setRows((prev) => {
      if (prev.length >= maxRows) return prev;
      const lastExisting = prev.reduce((n, r, i) => (r.existingId ? i : n), -1);
      const idx = Math.max(afterRid ? prev.findIndex((r) => r.rid === afterRid) : prev.length - 1, lastExisting);
      const source = prev[idx] || prev[prev.length - 1];
      const row = newRow(source?.dataType || 'text');
      focusRidRef.current = row.rid;
      const copy = [...prev];
      copy.splice(idx + 1, 0, row);
      return copy;
    });
  };

  const removeRow = (rid) => {
    const target = rows.find((r) => r.rid === rid);
    if (!target) return;
    const focusKey = String(target.key || '').trim();
    if (focusKey && isFocusDateField(target)) {
      setSuppressedFocusKeys((prev) => new Set([...prev, focusKey]));
    }
    if (target.existingId) {
      setRemovedIds((prev) => (prev.includes(target.existingId) ? prev : [...prev, target.existingId]));
      // Stick the delete on the parent draft immediately (preset / page form).
      if (typeof onFieldRemoved === 'function') {
        liveRemovedIdsRef.current.add(target.existingId);
        onFieldRemoved(target.existingId);
      }
    }
    setRows((prev) => {
      const next = prev.filter((r) => r.rid !== rid);
      return next.some((r) => !r.existingId) ? next : [...next, newRow()];
    });
  };

  const requestClose = async () => {
    const liveGone = liveRemovedIdsRef.current;
    const unsyncedRemoves = removedIds.filter((id) => !liveGone.has(id)).length;
    const discardable =
      newCount +
      updateCount +
      unsyncedRemoves +
      (dateShiftsDirty ? 1 : 0) +
      (uniqueImportDirty ? 1 : 0) +
      (orderDirty ? 1 : 0);
    if (discardable > 0) {
      const ok = await confirm({
        title: 'Discard unsaved changes?',
        message:
          'Edits in Bulk add are not kept unless you click Save. Deleted fields that were already removed from the list stay removed.',
        confirmLabel: 'Discard',
        destructive: true,
      });
      if (!ok) return;
    }
    onClose();
  };

  // Column pinning: columns 0..pinCount (# / Label / Key / Type) stay put while scrolling sideways; null = none.
  // Label (column 1) is pinned by default so rows stay identifiable when scrolling right.
  const [pinCount, setPinCount] = useState(1);
  const [pinLefts, setPinLefts] = useState([]);
  // Config lists for the Options cell. Start from the local cache, then refresh from the server.
  const [configLists, setConfigLists] = useState(loadConfigDropdownLists);
  useEffect(() => {
    let cancelled = false;
    fetchConfigLists()
      .then((lists) => {
        if (!cancelled) setConfigLists(lists);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const configListChoices = useMemo(
    () => configLists.map((l) => ({ value: l.id, label: `${l.name} (${(l.options || []).length})` })),
    [configLists],
  );
  const [notice, setNotice] = useState('');
  // Type help tooltip: opens on hover/focus, or stays open after a click until dismissed.
  const [tip, setTip] = useState(null); // { top, left, maxHeight, pinned }
  const tipTimer = useRef(null);

  const showTip = (btn, pinned = false) => {
    clearTimeout(tipTimer.current);
    const r = btn.getBoundingClientRect();
    const width = Math.min(380, window.innerWidth * 0.92);
    const left = Math.max(8, Math.min(r.left - 8, window.innerWidth - width - 8));
    const top = r.bottom + 8;
    setTip((prev) => ({
      top,
      left,
      width,
      maxHeight: Math.max(160, window.innerHeight - top - 16),
      pinned: pinned || Boolean(prev?.pinned),
    }));
  };
  const hideTip = (force = false) => {
    clearTimeout(tipTimer.current);
    tipTimer.current = setTimeout(() => setTip((prev) => (prev && (force || !prev.pinned) ? null : prev)), force ? 0 : 150);
  };

  useEffect(() => {
    if (!tip?.pinned) return undefined;
    const close = (e) => {
      if (!e.target.closest?.('.exams-bulk-tooltip, .exams-bulk-info-btn')) setTip(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [tip?.pinned]);

  useEffect(() => () => clearTimeout(tipTimer.current), []);

  /**
   * Spreadsheet-style paste: a block of cells lands at the focused cell and spreads
   * right across columns and down across rows (new rows are added as needed).
   * Text with `|` and no tabs still uses the `Label | type | options` shorthand.
   */
  const handlePaste = (e, rid, colName) => {
    const text = e.clipboardData?.getData('text') || '';
    if (!/[\n\t]/.test(text.trim()) && !(colName === 'label' && text.includes('|'))) return;
    e.preventDefault();

    let grid;
    if (!text.includes('\t') && text.includes('|')) {
      const { items } = parseBulkFields(text, [], { types: EXAM_FIELD_TYPES });
      grid = items
        .filter((i) => i.label)
        .map((i) => [`${i.label}${i.required ? '*' : ''}`, '', i.error ? '' : i.dataType, i.options.join(', ')]);
      colName = 'label';
    } else {
      grid = parseGrid(text);
    }
    if (!grid.length) return;

    const startCol = Math.max(COLUMNS.indexOf(colName), 0);
    // Skip a pasted header row ("Label, Key, Type, ...") when pasting from the first column.
    if (startCol === 0 && grid.length > 1 && HEADER_WORDS.has(grid[0][0].trim().toLowerCase())) grid.shift();

    const problems = new Set();
    let added = 0;
    let updated = 0;
    const startIdx = Math.max(rows.findIndex((r) => r.rid === rid), 0);
    // Pasting while a saved field is focused must never overwrite rows by position:
    // match pasted rows to saved fields by key (or label), and put the rest in blank rows.
    const matchMode = Boolean(rows[startIdx]?.existingId);
    const norm = (v) => String(v ?? '').replace(/\*$/, '').trim().toLowerCase();
    const next = [...rows];
    const touched = new Set();
    grid.forEach((cols, ri) => {
      let idx = startIdx + ri;
      if (matchMode) {
        const at = (name) => {
          const ci = COLUMNS.indexOf(name) - startCol;
          return ci >= 0 ? cols[ci] : undefined;
        };
        const k = norm(at('key'));
        const l = norm(at('label'));
        idx = next.findIndex((r, i) => r.existingId && !touched.has(i) && (k ? r.key === k : l && norm(r.label) === l));
        if (idx < 0) idx = next.findIndex((r, i) => !r.existingId && !touched.has(i) && isBlank(r));
        if (idx < 0) idx = next.length;
      }
      if (idx >= maxRows) return;
      if (!next[idx]) {
        next[idx] = newRow(next[next.length - 1]?.dataType);
        added += 1;
      } else if (next[idx].existingId) updated += 1;
      touched.add(idx);
      let row = next[idx];
      cols.forEach((raw, ci) => {
        const col = COLUMNS[startCol + ci];
        if (!col) return;
        // A blank pasted Key cell means "suggest one", not "clear it".
        if (col === 'key' && (!String(raw).trim() || row.existingId)) return;
        const [patch, problem] = cellPatch(col, raw);
        if (problem) problems.add(problem);
        row = { ...row, ...patch };
      });
      next[idx] = row;
    });

    // Suggest keys for pasted rows that have a label but no key of their own,
    // keeping them unique against existing fields and every other row.
    const taken = new Set([...fields.map((f) => f.key), ...reservedKeys]);
    next.forEach((r, i) => {
      if (r.key && (r.keyTouched || !touched.has(i))) taken.add(r.key);
    });
    touched.forEach((i) => {
      const r = next[i];
      if (!r || r.keyTouched || !r.label.trim()) return;
      const key = suggestKey(r.label, taken);
      taken.add(key);
      next[i] = { ...r, key };
    });
    setRows(next.slice(0, maxRows));
    setNotice(
      `Pasted ${grid.length} row${grid.length === 1 ? '' : 's'}` +
        (added ? ` (${added} new)` : '') +
        (updated ? ` · ${updated} existing updated` : '') +
        (problems.size ? ` · ignored unknown ${[...problems].slice(0, 3).join(', ')}` : '')
    );
  };

  const fieldSearchQ = String(fieldSearch || '').trim().toLowerCase();
  const visibleFieldRows = useMemo(() => {
    const list = rows.map((row, i) => ({ row, i }));
    if (!fieldSearchQ) return list;
    return list.filter(({ row }) => {
      const label = String(row.label || '').toLowerCase();
      const key = String(row.key || '').toLowerCase();
      const apiHeader = String(row.apiHeader || '').toLowerCase();
      const type = String(row.dataType || '').toLowerCase();
      return (
        label.includes(fieldSearchQ) ||
        key.includes(fieldSearchQ) ||
        apiHeader.includes(fieldSearchQ) ||
        type.includes(fieldSearchQ)
      );
    });
  }, [rows, fieldSearchQ]);

  /* ---------- Reorder rows (drag the handle, or Alt+Up / Alt+Down on it) ---------- */
  const [dragRid, setDragRid] = useState(null);
  const [dragOverRid, setDragOverRid] = useState(null);
  /** Soft glide: auto-scroll `.exams-bulk-body` when dragging near top/bottom edges. */
  const isFieldDraggingRef = useRef(false);
  const dragPointerYRef = useRef(null);
  const dragScrollRafRef = useRef(0);

  const stopFieldDragAutoScroll = useCallback(() => {
    if (dragScrollRafRef.current) {
      cancelAnimationFrame(dragScrollRafRef.current);
      dragScrollRafRef.current = 0;
    }
    dragPointerYRef.current = null;
  }, []);

  const tickFieldDragAutoScroll = useCallback(() => {
    dragScrollRafRef.current = 0;
    if (!isFieldDraggingRef.current) return;
    const el = bodyRef.current;
    const y = dragPointerYRef.current;
    if (!el || y == null) return;

    const EDGE = 48;
    const MAX_SPEED = 16;
    const rect = el.getBoundingClientRect();
    let dy = 0;
    if (y < rect.top + EDGE) {
      const t = Math.min(1, Math.max(0, 1 - (y - rect.top) / EDGE));
      dy = -Math.ceil(MAX_SPEED * t);
    } else if (y > rect.bottom - EDGE) {
      const t = Math.min(1, Math.max(0, 1 - (rect.bottom - y) / EDGE));
      dy = Math.ceil(MAX_SPEED * t);
    }
    if (dy) el.scrollTop += dy;

    dragScrollRafRef.current = requestAnimationFrame(tickFieldDragAutoScroll);
  }, []);

  const noteFieldDragPointer = useCallback(
    (clientY) => {
      if (!isFieldDraggingRef.current) return;
      dragPointerYRef.current = clientY;
      if (!dragScrollRafRef.current) {
        dragScrollRafRef.current = requestAnimationFrame(tickFieldDragAutoScroll);
      }
    },
    [tickFieldDragAutoScroll],
  );

  useEffect(
    () => () => {
      isFieldDraggingRef.current = false;
      stopFieldDragAutoScroll();
    },
    [stopFieldDragAutoScroll],
  );

  const moveRow = (fromRid, toRid) => {
    if (!fromRid || !toRid || fromRid === toRid) return;
    setRows((prev) => {
      const from = prev.findIndex((r) => r.rid === fromRid);
      const to = prev.findIndex((r) => r.rid === toRid);
      if (from < 0 || to < 0) return prev;
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const nudgeRow = (rid, delta) => {
    setRows((prev) => {
      const from = prev.findIndex((r) => r.rid === rid);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
    focusHandleRidRef.current = rid;
  };

  const duplicateRow = (rid) =>
    setRows((prev) => {
      if (prev.length >= maxRows) return prev;
      const idx = prev.findIndex((r) => r.rid === rid);
      const lastExisting = prev.reduce((n, r, i) => (r.existingId ? i : n), -1);
      const copy = { ...prev[idx], rid: newRow().rid, label: '', key: '', keyTouched: false, existingId: null, orig: null, lockOptions: false };
      focusRidRef.current = copy.rid;
      const next = [...prev];
      next.splice(Math.max(idx, lastExisting) + 1, 0, copy);
      return next;
    });

  const clearAll = () => {
    setRemovedIds([]);
    setRows(initialRows());
    setNotice('');
  };

  /** Keep first row per key; blank rows stay. Prevents Unique-import / ensure races. */
  const dedupeRowsByKey = (list = []) => {
    const seen = new Set();
    const out = [];
    for (const r of list) {
      const k = String(r?.key || '').trim();
      if (!k) {
        out.push(r);
        continue;
      }
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(r);
    }
    return out;
  };

  const insertBulkRows = (additions, notice) => {
    if (!additions.length) {
      setNotice('Those fields are already in this list.');
      return;
    }
    setRows((prev) => {
      const have = new Set(
        prev.map((r) => String(r.key || '').trim()).filter(Boolean),
      );
      const fresh = [];
      for (const row of additions) {
        const k = String(row?.key || '').trim();
        if (!k || have.has(k)) continue;
        have.add(k);
        fresh.push(row);
      }
      if (!fresh.length) return dedupeRowsByKey(prev);
      const blankStart = prev.findIndex(
        (r) => !r.existingId && !String(r.label || '').trim() && !String(r.key || '').trim(),
      );
      const merged =
        blankStart < 0
          ? [...prev, ...fresh]
          : [...prev.slice(0, blankStart), ...fresh, ...prev.slice(blankStart)];
      return dedupeRowsByKey(merged).slice(0, maxRows);
    });
    setNotice(notice);
    setTab('fields');
  };

  const openSummaryModal = (rid = null) => {
    setSummaryEditRid(rid);
    setSummaryOpen(true);
  };

  const openLookupModal = (rid = null) => {
    setLookupEditRid(rid);
    setLookupOpen(true);
  };

  const handleLookupSave = (cfg) => {
    if (!cfg || !lookupEditRid) return;
    update(lookupEditRid, {
      dataType: 'lookup',
      lookupFromView: cfg.view,
      lookupFromColumn: cfg.column,
      lookupFromMatch: cfg.match,
      autoFill: 'none',
      required: false,
    });
    setNotice('Lookup updated. Save to keep it.');
  };

  const handleSummarySave = (built) => {
    const summary = normalizeSummaryConfig(built?.summary);
    if (!summary) return;
    if (summaryEditRid) {
      const existing = rows.find((r) => r.rid === summaryEditRid);
      update(summaryEditRid, {
        label: built.label,
        summary,
        dataType: 'summary',
        autoFill: 'none',
        required: false,
        ...(existing?.existingId ? {} : { key: built.key, keyTouched: true }),
      });
      setNotice('Summary column updated. Save to keep it.');
      return;
    }
    insertBulkRows(
      [{
        ...newRow('summary'),
        label: built.label,
        key: built.key,
        keyTouched: true,
        summary,
        autoFill: 'none',
        required: false,
      }],
      'Summary column added. Save to keep it.',
    );
  };

  /** Pull shared / combined columns from another tab or preset into this bulk grid. */
  const handleImportFromTab = (result) => {
    const home = String(result?.sourceView || '').trim();
    const sourceLabel =
      String(result?.sourceLabel || '').trim() || (home ? examViewLabel(home) : '');
    const sourceNotice = sourceLabel || examViewLabel(home);
    const haveKeys = new Set(rows.map((r) => String(r.key || '').trim()).filter(Boolean));
    const nextUniqueKeys = normalizeUniqueRowKeys(result?.uniqueRowKeys);
    const aggregatesProvided = Object.prototype.hasOwnProperty.call(
      result || {},
      'uniqueRowAggregates',
    );
    const nextUniqueAggregates = aggregatesProvided
      ? normalizeUniqueRowAggregates(result.uniqueRowAggregates)
      : null;
    if (nextUniqueKeys.length) setPendingUniqueRowKeys(nextUniqueKeys);
    // Only replace aggregates when the modal explicitly sent them (never wipe on keys-only).
    if (aggregatesProvided) {
      setPendingUniqueRowAggregates(nextUniqueAggregates);
    }
    // Count / sum must hit features immediately — waiting for Bulk Save left Days Total Center at 0.
    if (nextUniqueKeys.length || aggregatesProvided) {
      onUniqueImportChange?.({
        ...(nextUniqueKeys.length ? { uniqueRowKeys: nextUniqueKeys } : {}),
        ...(aggregatesProvided ? { uniqueRowAggregates: nextUniqueAggregates } : {}),
      });
    }
    const uniqueLabel = nextUniqueKeys.length
      ? uniqueRowKeysLabel(
          [
            ...rows.map((r) => ({ key: r.key, label: r.label })),
            ...(Array.isArray(result?.fields) ? result.fields : []),
          ],
          nextUniqueKeys,
        )
      : '';
    const skippedIncomplete = Number(result?.skippedIncompleteAggregates) || 0;
    const aggNotice = Array.isArray(nextUniqueAggregates) && nextUniqueAggregates.length
      ? ` · ${nextUniqueAggregates.length} result field${nextUniqueAggregates.length === 1 ? '' : 's'}${
          skippedIncomplete
            ? ` (skipped ${skippedIncomplete} incomplete)`
            : ''
        }`
      : skippedIncomplete
        ? ` · skipped ${skippedIncomplete} incomplete calculation${skippedIncomplete === 1 ? '' : 's'}`
        : '';

    if (result?.combinedField) {
      const f = result.combinedField;
      if (haveKeys.has(f.key)) {
        setNotice(`“${f.label || f.key}” is already in this list.`);
        return;
      }
      const sharedFromLabel = String(f.sharedFromLabel || sourceLabel || '').trim();
      const row = rowFromField({ ...f, id: undefined });
      insertBulkRows(
        [
          {
            ...row,
            rid: newRow().rid,
            existingId: null,
            orig: null,
            keyTouched: true,
            sharedFromView: f.sharedFromView || home,
            sharedFromLabel,
            combineKeys: f.combine?.keys || [],
            combineSeparator: f.combine?.separator ?? ', ',
          },
        ],
        `Added combined column “${f.label}” from ${sourceNotice}. Save to keep it.`,
      );
      return;
    }

    const pickedFields = Array.isArray(result?.fields) ? result.fields : Array.isArray(result) ? result : [];
    const renamedCount = Number(result?.renamedCount) || 0;
    const additions = pickedFields
      .filter((f) => f?.key && !haveKeys.has(f.key))
      .map((f) => {
        const sharedFromLabel = String(f.sharedFromLabel || sourceLabel || '').trim();
        // Renamed copies are independent columns; same-key imports stay shared.
        const isCopy = Boolean(f.importRenamedFrom);
        const sharedFromView = isCopy ? '' : String(f.sharedFromView || home || '').trim();
        const { importRenamedFrom: _renamed, ...fieldRest } = f;
        const row = rowFromField({
          ...fieldRest,
          id: undefined,
          sharedFromView: sharedFromView || undefined,
          sharedFromLabel,
        });
        return {
          ...row,
          rid: newRow().rid,
          existingId: null,
          orig: null,
          sharedFromView,
          sharedFromLabel,
          keyTouched: true,
        };
      });

    // Date Total Center / Date Max All Day are added by the unique-aggregates effect
    // (single path — adding here too raced and duplicated keys).

    if (!additions.length) {
      if (nextUniqueKeys.length || aggregatesForFocus.length || skippedIncomplete) {
        setNotice(
          examId
            ? `Unique import active: ${uniqueLabel || nextUniqueKeys.join(' · ')}${aggNotice}.`
            : `Unique import set to ${uniqueLabel || nextUniqueKeys.join(' · ')}${aggNotice}. Save the preset to keep it.`,
        );
        setTab('fields');
        return;
      }
      setNotice('Those fields are already in this list.');
      return;
    }

    const renameNotice =
      renamedCount > 0
        ? ` · ${renamedCount} key${renamedCount === 1 ? '' : 's'} prefixed (edit labels as you like)`
        : '';
    insertBulkRows(
      additions,
      nextUniqueKeys.length
        ? examId
          ? `Imported ${additions.length} field${additions.length === 1 ? '' : 's'} from ${sourceNotice} with unique key ${uniqueLabel || nextUniqueKeys.join(' · ')}${aggNotice}${renameNotice}.`
          : `Imported ${additions.length} field${additions.length === 1 ? '' : 's'} from ${sourceNotice} with unique key ${uniqueLabel || nextUniqueKeys.join(' · ')}${aggNotice}${renameNotice}. Save the preset to keep them.`
        : `Imported ${additions.length} field${additions.length === 1 ? '' : 's'} from ${sourceNotice}${renameNotice}. Save to keep them.`,
    );
  };

  const handleKeyDown = (e, row, isLast) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.tagName === 'INPUT') {
      const tr = e.target.closest('tr');
      const sib = e.key === 'ArrowDown' ? tr?.nextElementSibling : tr?.previousElementSibling;
      const target = sib?.querySelector(`[data-col="${e.target.dataset.col}"]`);
      if (target) {
        e.preventDefault();
        target.focus();
      }
      return;
    }
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type === 'text') {
      e.preventDefault();
      if (isLast) addRow(row.rid);
      else {
        const next = e.target.closest('tr')?.nextElementSibling?.querySelector(`[data-col="${e.target.dataset.col}"]`);
        next?.focus();
      }
    }
  };

  const addShiftRow = (afterId) => {
    setShiftDraft((prev) => {
      const row = newShiftColumn();
      const idx = afterId ? prev.shifts.findIndex((s) => s.id === afterId) : prev.shifts.length - 1;
      const next = [...prev.shifts];
      next.splice(Math.max(idx, -1) + 1, 0, row);
      return { ...prev, shifts: next };
    });
  };

  const updateShiftLabel = (id, label) =>
    setShiftDraft((prev) => ({
      ...prev,
      shifts: prev.shifts.map((s) => (s.id === id ? { ...s, label } : s)),
    }));

  const updateShiftWidth = (id, px) =>
    setShiftDraft((prev) => ({
      ...prev,
      shifts: prev.shifts.map((s) =>
        s.id === id ? { ...s, width: resolveDateShiftColumnWidth(px) } : s,
      ),
    }));

  const updateShiftMaxEnabled = (id, maxEnabled) =>
    setShiftDraft((prev) => ({
      ...prev,
      shifts: prev.shifts.map((s) => (s.id === id ? { ...s, maxEnabled: Boolean(maxEnabled) } : s)),
    }));

  const removeShiftRow = (id) =>
    setShiftDraft((prev) => {
      const next = prev.shifts.filter((s) => s.id !== id);
      return { ...prev, shifts: next.length ? next : [newShiftColumn()] };
    });

  const [dragShiftId, setDragShiftId] = useState(null);
  const [dragOverShiftId, setDragOverShiftId] = useState(null);

  const moveShift = (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return;
    setShiftDraft((prev) => {
      const from = prev.shifts.findIndex((s) => s.id === fromId);
      const to = prev.shifts.findIndex((s) => s.id === toId);
      if (from < 0 || to < 0) return prev;
      const next = [...prev.shifts];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return { ...prev, shifts: next };
    });
  };

  const nudgeShift = (id, delta) =>
    setShiftDraft((prev) => {
      const from = prev.shifts.findIndex((s) => s.id === id);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= prev.shifts.length) return prev;
      const next = [...prev.shifts];
      [next[from], next[to]] = [next[to], next[from]];
      return { ...prev, shifts: next };
    });

  const clearShifts = () =>
    setShiftDraft({
      summaryColumn: emptySummaryColumn(),
      allDayColumn: emptyAllDayColumn(),
      columnWidths: emptyDateShiftColumnWidths(),
      shifts: [newShiftColumn()],
    });

  const patchSummary = (patch) =>
    setShiftDraft((prev) => ({
      ...prev,
      summaryColumn: { ...emptySummaryColumn(), ...prev.summaryColumn, ...patch },
    }));

  const patchAllDay = (patch) =>
    setShiftDraft((prev) => ({
      ...prev,
      allDayColumn: { ...emptyAllDayColumn(), ...prev.allDayColumn, ...patch },
    }));

  const patchColumnWidth = (kind, px) =>
    setShiftDraft((prev) => ({
      ...prev,
      columnWidths: {
        ...emptyDateShiftColumnWidths(),
        ...prev.columnWidths,
        [kind]: resolveDateShiftColumnWidth(px),
      },
    }));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!pending) return;
    // Feature-only / order-only saves must not be blocked by Fields-tab errors.
    const metaOnly =
      fieldPending === 0 &&
      removedIds.length === 0 &&
      (dateShiftsDirty || uniqueImportDirty) &&
      !orderDirty;
    const orderOnly = orderDirty && fieldPending === 0 && removedIds.length === 0;
    if (errorCount && !metaOnly && !orderOnly) return;
    const skipFieldPayload = metaOnly || orderOnly;
    const apiHeaderOpts = { seedApiHeader: Boolean(enableApiHeader) };
    const items = skipFieldPayload
      ? []
      : resolvedRows
          .filter((r, i) => !r.existingId && !validation[i].blank)
          .map((r) => rowToItem(r, allowUnique, apiHeaderOpts));
    const updated = skipFieldPayload
      ? []
      : resolvedRows.filter((r) => r.existingId).map((r) => changedField(r, allowUnique, apiHeaderOpts)).filter(Boolean);
    const newDefs = items.map((item, i) => toFieldDefinition(item, fields.length + i + 1));
    // Row order = field order: existing fields by id, new ones by key.
    const order =
      metaOnly && !orderDirty
        ? []
        : resolvedRows
            .filter((r, i) => r.existingId || !validation[i].blank)
            .map((r) => (r.existingId ? `id:${r.existingId}` : `key:${r.key.trim()}`));
    const meta = {
      ...(dateShiftsDirty
        ? {
            // Keep previously selected Center-list dates; this tab only edits the template.
            dateShifts: normalizeDateShiftsConfig({
              summaryColumn: shiftDraft.summaryColumn,
              allDayColumn: shiftDraft.allDayColumn,
              columnWidths: shiftDraft.columnWidths,
              shifts: shiftDraft.shifts,
              dates: initialDateShifts.dates,
            }),
          }
        : {}),
      ...(uniqueKeysDirty ? { uniqueRowKeys: pendingUniqueRowKeys } : {}),
      ...(uniqueImportDirty
        ? {
            uniqueRowAggregates: Array.isArray(pendingUniqueRowAggregates)
              ? pendingUniqueRowAggregates
              : [],
          }
        : {}),
    };
    onAdd(newDefs, updated, skipFieldPayload ? [] : removedIds, order, meta);
  };

  /* ---------- Dependencies: lookup fields and the Linked values that follow them ---------- */
  const columnsOf = (tableKey) => lookupSources.find((t) => t.table === tableKey)?.columns || [];
  const columnLabel = (tableKey, column) => columnsOf(tableKey).find((c) => c.key === column)?.label || column;
  const tableLabelOf = (tableKey) => lookupSources.find((t) => t.table === tableKey)?.label || tableKey;

  const linkedRows = rows.filter((r) => r.dataType === 'linked');
  const sourceRows = rows.filter((r) => r.dataType !== 'linked' && isLookupSourceRow(r));
  const orphanRows = linkedRows.filter((l) => !sourceRows.some((s) => s.rid === l.linkedRid));

  const LINK_TARGET_NEW = '__new__';

  const removeLinked = (row) => {
    if (row.existingId) setRemovedIds((prev) => (prev.includes(row.existingId) ? prev : [...prev, row.existingId]));
    setRows((prev) => prev.filter((r) => r.rid !== row.rid));
  };

  const snapshotBeforeLink = (row) =>
    row.preLinkedSnapshot || {
      dataType: row.dataType,
      optionsSource: row.optionsSource,
      lookupTable: row.lookupTable,
      lookupColumn: row.lookupColumn,
      lookupDetail: row.lookupDetail,
      optionsText: row.optionsText,
      configListId: row.configListId,
      userTagIds: row.userTagIds,
      formula: row.formula,
    };

  const revertFromLinked = (row) => {
    const snap = row.preLinkedSnapshot;
    if (snap && typeof snap === 'object') {
      return {
        ...row,
        dataType: snap.dataType || 'text',
        optionsSource: snap.optionsSource || 'manual',
        lookupTable: snap.lookupTable || '',
        lookupColumn: snap.lookupColumn || '',
        lookupDetail: snap.lookupDetail || '',
        optionsText: snap.optionsText || '',
        configListId: snap.configListId || '',
        userTagIds: snap.userTagIds || [],
        formula: snap.formula || '',
        linkedRid: '',
        linkedColumn: '',
        preLinkedSnapshot: undefined,
      };
    }
    return {
      ...row,
      dataType: 'text',
      linkedRid: '',
      linkedColumn: '',
      preLinkedSnapshot: undefined,
    };
  };

  /** Dedicated autofill field (not a converted existing column). */
  const isDedicatedLinked = (row) =>
    row?.dataType === 'linked' &&
    !row.preLinkedSnapshot &&
    !(row.existingId && row.orig?.dataType && row.orig.dataType !== 'linked');

  const insertLinkedRow = (source, column, intoRows) => {
    const label = columnLabel(source.lookupTable, column);
    const taken = new Set([...intoRows.map((r) => r.key), ...fields.map((f) => f.key)].filter(Boolean));
    const row = {
      ...newRow('linked'),
      label,
      key: suggestKey(label, taken),
      keyTouched: true,
      linkedRid: source.rid,
      linkedColumn: column,
    };
    const at = intoRows.findIndex((r) => r.rid === source.rid);
    if (at < 0) return [...intoRows, row];
    let end = at;
    intoRows.forEach((r, i) => {
      if (r.dataType === 'linked' && r.linkedRid === source.rid) end = Math.max(end, i);
    });
    const next = [...intoRows];
    next.splice(end + 1, 0, row);
    return next;
  };

  /** Fields that can show a SeqView/Vendor column (existing) or stay as insert-new. */
  const eligibleLinkTargets = (source, currentLinked) =>
    rows.filter((r) => {
      if (!r || r.rid === source.rid) return false;
      if (
        r.dataType === 'fromExam' ||
        r.dataType === 'combined' ||
        r.dataType === 'summary' ||
        r.dataType === 'lookup' ||
        r.dataType === 'formula'
      ) {
        return false;
      }
      if (r.dataType === 'phone') return false;
      if (r.dataType === 'linked' && r.rid !== currentLinked?.rid) return false;
      // Same-table row pickers (e.g. SeqrView Name) can be reused as phone-match targets.
      if (isLookupSourceRow(r) && r.lookupTable !== source.lookupTable) return false;
      if (!r.label?.trim() && !r.key?.trim() && !r.existingId) return false;
      return true;
    });

  /**
   * Map a ticked source column onto either a new Linked field or an existing field
   * (converted to Linked). Pass LINK_TARGET_NEW to insert/keep a dedicated field.
   */
  const setLinkedTarget = (source, column, currentLinked, targetRid) => {
    if (!source || !column || !currentLinked) return;
    const wantNew = !targetRid || targetRid === LINK_TARGET_NEW;
    const cur = rows.find((r) => r.rid === currentLinked.rid);
    if (!cur || cur.dataType !== 'linked') return;

    if (wantNew) {
      if (isDedicatedLinked(cur)) return;
      setRows((prev) => {
        let next = prev.map((r) => (r.rid === cur.rid ? revertFromLinked(r) : r));
        if (!next.some((r) => r.dataType === 'linked' && r.linkedRid === source.rid && r.linkedColumn === column)) {
          next = insertLinkedRow(source, column, next);
        }
        return next;
      });
      return;
    }

    if (targetRid === cur.rid) return;
    const target = rows.find((r) => r.rid === targetRid);
    if (!target || target.rid === source.rid) return;

    if (isDedicatedLinked(cur) && cur.existingId) {
      setRemovedIds((ids) => (ids.includes(cur.existingId) ? ids : [...ids, cur.existingId]));
    }

    setRows((prev) => {
      let next = [...prev];
      const liveCur = next.find((r) => r.rid === cur.rid);
      if (!liveCur) return prev;

      if (isDedicatedLinked(liveCur)) {
        next = next.filter((r) => r.rid !== liveCur.rid);
      } else {
        next = next.map((r) => (r.rid === liveCur.rid ? revertFromLinked(r) : r));
      }

      return next.map((r) =>
        r.rid === target.rid
          ? {
              ...r,
              dataType: 'linked',
              linkedRid: source.rid,
              linkedColumn: column,
              preLinkedSnapshot: snapshotBeforeLink(r),
              lookupTable: '',
              lookupColumn: '',
              lookupDetail: '',
              optionsSource: 'manual',
            }
          : r,
      );
    });
  };

  /** Tick / untick one column of a lookup field's table as a Linked value. */
  const toggleLinked = (source, column) => {
    const existing = rows.find((r) => r.dataType === 'linked' && r.linkedRid === source.rid && r.linkedColumn === column);
    if (existing) {
      if (!isDedicatedLinked(existing)) {
        setRows((prev) => prev.map((r) => (r.rid === existing.rid ? revertFromLinked(r) : r)));
        return;
      }
      removeLinked(existing);
      return;
    }
    setRows((prev) => insertLinkedRow(source, column, prev));
  };

  // Pinned columns need real widths for their `left` offsets (fixed table layout stretches them).
  useLayoutEffect(() => {
    const table = tableRef.current;
    if (!table || pinCount == null) return undefined;
    const measure = () => {
      const ths = Array.from(table.querySelectorAll('thead th')).slice(0, 4);
      let left = 0;
      const lefts = ths.map((th) => {
        const at = left;
        left += th.getBoundingClientRect().width;
        return at;
      });
      setPinLefts((prev) =>
        prev.length === lefts.length && prev.every((v, i) => Math.abs(v - lefts[i]) < 0.5) ? prev : lefts,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(table);
    return () => observer.disconnect();
  }, [pinCount]);

  // colIdx: 0 = #, 1 = Label, 2 = Key, (3 = API header when enabled), then Type…
  const pinned = (colIdx, base = '') => {
    if (pinCount == null || colIdx > pinCount) return { className: base || undefined };
    return {
      className: `${base} is-pinned${colIdx === pinCount ? ' pin-edge' : ''}`.trim(),
      style: { left: pinLefts[colIdx] ?? 0 },
    };
  };

  const pinButton = (colIdx, label) => {
    const active = pinCount === colIdx;
    return (
      <button
        type="button"
        className={`exams-bulk-info-btn exams-bulk-pin-btn${active ? ' is-open' : ''}`}
        onClick={() => setPinCount(active ? null : colIdx)}
        aria-pressed={active}
        aria-label={active ? 'Unpin columns' : `Pin columns up to ${label}`}
        title={active ? 'Unpin columns' : `Pin columns up to ${label}`}
      >
        {active ? <PinOff size={13} /> : <Pin size={13} />}
      </button>
    );
  };

  const cellError = (i, col) => validation[i].errors[col];

  const jumpToFirstError = () => {
    const idx = validation.findIndex((v) => !v.blank && Object.keys(v.errors).length);
    if (idx < 0) return;
    const rid = rows[idx]?.rid;
    const errKeys = Object.keys(validation[idx].errors);
    setTab('fields');
    window.requestAnimationFrame(() => {
      const el = document.querySelector(`tr[data-rid="${rid}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const input =
        (errKeys[0] && el?.querySelector(`[data-col="${errKeys[0]}"]`)) ||
        el?.querySelector('input, select, textarea');
      if (input && typeof input.focus === 'function') input.focus();
    });
  };

  const firstErrorSummary = useMemo(() => {
    const idx = validation.findIndex((v) => !v.blank && Object.keys(v.errors).length);
    if (idx < 0) return '';
    const errs = validation[idx].errors;
    const msg = Object.values(errs)[0] || 'needs fixing';
    const label = String(rows[idx]?.label || rows[idx]?.key || `Row ${idx + 1}`).trim();
    return `${label}: ${msg}`;
  }, [validation, rows]);

  const summaryEditRow = rows.find((r) => r.rid === summaryEditRid) || null;
  const summaryPageFields = rows
    .filter((r) => String(r.key || '').trim() && r.rid !== summaryEditRid && r.dataType !== 'summary')
    .map((r) => ({ key: String(r.key).trim(), label: r.label || r.key, dataType: r.dataType }));
  const summaryTakenKeys = rows
    .filter((r) => r.rid !== summaryEditRid)
    .map((r) => String(r.key || '').trim())
    .filter(Boolean);
  const lookupInitial = useMemo(() => {
    if (!lookupEditRid) return null;
    const row = rows.find((r) => r.rid === lookupEditRid);
    if (!row) return null;
    return {
      lookupFrom: {
        view: row.lookupFromView,
        column: row.lookupFromColumn,
        match: row.lookupFromMatch,
      },
    };
  }, [lookupEditRid, rows]);

  return createPortal(
    <div className="exams-bulk-overlay" onClick={requestClose}>
      <form
        className="exams-bulk-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="exams-bulk-header">
          <div className="exams-bulk-heading">
            <h2 className="exams-bulk-title">
              <ListPlus size={16} /> {title}
            </h2>
            {workingContext ? (
              <p className="exams-bulk-sub" title={workingContext}>
                Working on: <strong>{workingContext}</strong>
              </p>
            ) : null}
          </div>
          <button type="button" className="exams-drawer-close compact" onClick={requestClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="exams-bulk-headrow">
        <div className="exams-bulk-tabs" role="tablist" aria-label="Bulk add sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'fields'}
            className={`exams-bulk-tab${tab === 'fields' ? ' active' : ''}`}
            onClick={() => setTab('fields')}
          >
            <ListPlus size={14} /> Fields
            <span className="exams-bulk-tab-count">{rows.filter((r, i) => !validation[i].blank).length}</span>
          </button>
          {showDateShifts && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'dateShifts'}
            className={`exams-bulk-tab${tab === 'dateShifts' ? ' active' : ''}`}
            onClick={() => setTab('dateShifts')}
          >
            <CalendarDays size={14} /> Date shifts
            <span className="exams-bulk-tab-count">{filledShiftCount}</span>
          </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'deps'}
            className={`exams-bulk-tab${tab === 'deps' ? ' active' : ''}`}
            onClick={() => setTab('deps')}
          >
            <Network size={14} /> Dependencies
            <span className="exams-bulk-tab-count">{linkedRows.length}</span>
            {orphanRows.length > 0 && <span className="exams-bulk-tab-warn" title="Needs attention" aria-label="Needs attention" />}
          </button>
        </div>

        {tab === 'fields' && (
        <div className="exams-bulk-toolbar">
          <label className="exams-bulk-search">
            <Search size={14} strokeWidth={2} aria-hidden="true" />
            <input
              type="search"
              value={fieldSearch}
              onChange={(e) => setFieldSearch(e.target.value)}
              placeholder="Search fields…"
              aria-label="Search fields by label, key, or type"
            />
            {fieldSearch ? (
              <button
                type="button"
                className="exams-bulk-search-clear"
                onClick={() => setFieldSearch('')}
                aria-label="Clear search"
              >
                <X size={14} strokeWidth={2} />
              </button>
            ) : null}
          </label>
          <span
            className="exams-bulk-tip"
            title={`Columns: Label · Key · Type · Options · Auto-fill · Required${allowUnique ? ' · Unique' : ''}. Existing fields are listed first and can be edited in place; a new row's key fills in from its label.`}
          >
            <Info size={14} aria-hidden="true" />
            <span className="exams-bulk-tip-text">Paste rows from Excel or Sheets into any cell.</span>
          </span>
          <span className="exams-bulk-toolbar-actions">
            <button type="button" className="exams-text-add-btn" onClick={() => addRow()} disabled={rows.length >= maxRows}>
              <Plus size={14} /> Add row
            </button>
            {canImportShared && (
              <button
                type="button"
                className="exams-text-add-btn"
                onClick={() => openImportModal(false)}
                title={
                  canImportFromPreset
                    ? 'Import shared columns from another field preset'
                    : 'Import shared columns from another exam page'
                }
              >
                <Sparkles size={14} /> {canImportFromPreset ? 'Import from preset' : 'Import from tab'}
              </button>
            )}
            <button
              type="button"
              className="exams-text-add-btn"
              onClick={() => openSummaryModal(null)}
              title="Add a read-only column that joins matching rows from a page you choose"
            >
              <Rows3 size={14} /> Summary column
            </button>
            {canImportShared && (
              <button
                type="button"
                className="exams-text-add-btn"
                onClick={() => openImportModal(true)}
                title={
                  hasUniqueImportConfig
                    ? 'Edit unique key and count / sum result fields'
                    : 'Set unique import key and count / sum results'
                }
              >
                <Link2 size={14} /> {hasUniqueImportConfig ? 'Edit unique import' : 'Unique import'}
              </button>
            )}
            <button type="button" className="exams-text-add-btn" onClick={downloadSample}>
              <Download size={14} /> Sample file
            </button>
            <button type="button" className="exams-text-add-btn" onClick={clearAll}>
              Clear all
            </button>
          </span>
        </div>
        )}

        {tab === 'fields' && uniqueImportSummary ? (
          <button
            type="button"
            className="exams-bulk-unique-banner"
            onClick={() => canImportShared && openImportModal(true)}
            title="Click to edit Unique import"
          >
            <Link2 size={14} aria-hidden="true" />
            <span>{uniqueImportSummary}</span>
            <span className="exams-bulk-unique-banner-hint">Edit</span>
          </button>
        ) : null}

        {tab === 'fields' && showExamDayImport && examDayImportPlan ? (
          (() => {
          const examDayOpen = examDayOpenPref ?? !examDayImportPlan.ready;
          const presentCount = examDayImportPlan.items.filter((it) => it.present).length;
          return (
          <div
            className={`exams-bulk-examday-banner${examDayImportPlan.ready ? ' is-ready' : ''}${examDayOpen ? '' : ' is-collapsed'}`}
            role="region"
            aria-label="Center list import columns"
          >
            <div className="exams-bulk-examday-banner-head">
              <button
                type="button"
                className="exams-bulk-examday-toggle"
                onClick={() => setExamDayOpenPref(!examDayOpen)}
                aria-expanded={examDayOpen}
                aria-controls="exams-bulk-examday-checklist"
                title={examDayOpen ? 'Collapse' : 'Show import columns'}
              >
                <ChevronDown size={16} aria-hidden="true" className="exams-bulk-examday-chevron" />
                <CalendarDays size={15} aria-hidden="true" />
                <span className="exams-bulk-examday-banner-copy">
                  <strong>
                    Center list → Exam Day import
                    <span className="exams-bulk-examday-count">
                      {presentCount}/{examDayImportPlan.items.length} columns
                    </span>
                    {examDayImportPlan.missing.length ? (
                      <span className="exams-bulk-examday-missing">
                        {examDayImportPlan.missing.length} missing
                      </span>
                    ) : null}
                  </strong>
                  {examDayOpen ? (
                    <span
                      title={
                        examDayImportPlan.ready
                          ? undefined
                          : 'Center Code and other BCL fields stay via Import from preset.'
                      }
                    >
                      {examDayImportPlan.ready
                        ? 'Ready — on the Exam Day tab, use Import from Center list to fill rows.'
                        : 'Needed so Import from Center list can fill exam date, shift counts, Reached, and status.'}
                    </span>
                  ) : null}
                </span>
              </button>
              {!examDayImportPlan.ready ? (
                <button
                  type="button"
                  className="exams-bulk-examday-add-btn"
                  onClick={addExamDayImportColumns}
                >
                  <Plus size={14} /> Add missing columns
                </button>
              ) : (
                <span className="exams-bulk-examday-ready">
                  <CheckCircle2 size={14} aria-hidden="true" /> Ready
                </span>
              )}
            </div>
            {examDayOpen ? (
              <ExamDayImportChecklist plan={examDayImportPlan} id="exams-bulk-examday-checklist" />
            ) : null}
          </div>
          );
          })()
        ) : null}

        {tab === 'dateShifts' && (
        <div className="exams-bulk-toolbar">
          <span
            className="exams-bulk-tip"
            title="Define shift column labels once. On Center list, each selected exam date gets this same set. Renaming a date later keeps the shift values. Labels are yours — nothing is hardcoded."
          >
            <Info size={14} aria-hidden="true" />
          </span>
          <span className="exams-bulk-toolbar-actions">
            <button type="button" className="exams-text-add-btn" onClick={() => addShiftRow()}>
              <Plus size={14} /> Add shift
            </button>
            <button type="button" className="exams-text-add-btn" onClick={clearShifts}>
              Clear shifts
            </button>
          </span>
        </div>
        )}
        </div>
        {notice && (
          <div className="exams-bulk-notice" role="status">
            {notice}
          </div>
        )}

        {tab === 'dateShifts' && (
          <div className="exams-bulk-body exams-bulk-date-shifts">
            <div className="exams-date-shifts-layout">
              <section className="exams-date-shifts-panel" aria-label="Date shift columns">
                <p className="exams-date-shifts-flow" aria-hidden="true">
                  <span>Shift Max</span>
                  <span aria-hidden="true">→</span>
                  <span>All day</span>
                  <span aria-hidden="true">→</span>
                  <span>Shifts</span>
                  <span aria-hidden="true">→</span>
                  <span>Summary</span>
                </p>

                {/* 1. All day — before date groups */}
                <div className={`exams-date-shifts-step${allDayOn ? ' is-on' : ''}`}>
                  <div className="exams-date-shifts-step-head">
                    <span className="exams-date-shifts-step-badge">1</span>
                    <label className="exams-date-shifts-option-toggle" title="Before all date columns">
                      <input
                        type="checkbox"
                        checked={allDayOn}
                        onChange={(e) => {
                          if (e.target.checked) {
                            patchAllDay({
                              enabled: true,
                              type: shiftDraft.allDayColumn?.type || 'max',
                            });
                          } else {
                            patchAllDay({ enabled: false });
                          }
                        }}
                      />
                      <strong>All day</strong>
                    </label>
                    <button
                      type="button"
                      className="exams-bulk-info-btn"
                      title="With Summary on: aggregates each date’s Summary (Max Day N). With Summary off: aggregates all shift cells across dates. Does not use shift Max columns. Placed before all date columns."
                      aria-label="About all-day column"
                    >
                      <Info size={13} />
                    </button>
                  </div>
                  <div className="exams-date-shifts-type-row">
                    <div
                      className={`exams-date-shifts-type-seg${allDayOn ? '' : ' is-disabled'}`}
                      role="radiogroup"
                      aria-label="All-day column type"
                      aria-disabled={!allDayOn}
                    >
                      {DATE_SHIFT_ALL_DAY_TYPES.map((t) => {
                        const active = allDayOn && (shiftDraft.allDayColumn?.type || 'max') === t.value;
                        return (
                          <button
                            key={t.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={!allDayOn}
                            className={`exams-date-shifts-type-btn${active ? ' is-active' : ''}`}
                            onClick={() => patchAllDay({ enabled: true, type: t.value })}
                            title={t.hint}
                          >
                            {t.label}
                          </button>
                        );
                      })}
                    </div>
                    <DateShiftColumnColorPicker
                      value={shiftDraft.allDayColumn?.color}
                      onChange={(color) => patchAllDay({ color })}
                      disabled={!allDayOn}
                      label="All day column color"
                    />
                    <DateShiftPxInput
                      label="All day width"
                      value={columnWidths.allDay}
                      disabled={!allDayOn}
                      onChange={(px) => patchColumnWidth('allDay', px)}
                    />
                  </div>
                  {allDayOn && (shiftDraft.allDayColumn?.type || 'max') === 'custom' && (
                    <input
                      type="text"
                      className="exams-date-shifts-custom-input"
                      value={shiftDraft.allDayColumn?.customLabel || ''}
                      onChange={(e) => patchAllDay({ customLabel: e.target.value })}
                      placeholder="Type column name"
                      aria-label="Custom all-day column name"
                      autoFocus
                    />
                  )}
                </div>

                {/* 2. Shift columns — repeat under each date */}
                <div className="exams-date-shifts-step is-core">
                  <div className="exams-date-shifts-step-head">
                    <span className="exams-date-shifts-step-badge">2</span>
                    <h3 className="exams-date-shifts-panel-title">
                      Shift columns
                      <button
                        type="button"
                        className="exams-bulk-info-btn"
                        title="Type each column name. The same set repeats under every exam date on Center list. Turn on Max to also add a Max column for that shift across all dates."
                        aria-label="About shift columns"
                      >
                        <Info size={13} />
                      </button>
                    </h3>
                    <button type="button" className="exams-btn secondary compact" onClick={() => addShiftRow()}>
                      <Plus size={14} /> Add
                    </button>
                  </div>

                  <div className="exams-date-shifts-list" role="list">
                    {shiftDraft.shifts.map((shift, index) => {
                      const isLast = index === shiftDraft.shifts.length - 1;
                      const dragging = dragShiftId === shift.id;
                      const dragOver =
                        dragOverShiftId === shift.id && dragShiftId && dragShiftId !== shift.id;
                      const maxOn = Boolean(shift.maxEnabled);
                      const shiftLabel = String(shift.label || '').trim() || `Shift ${index + 1}`;
                      return (
                        <div
                          key={shift.id}
                          className={`exams-date-shifts-row${dragging ? ' is-dragging' : ''}${dragOver ? ' is-drag-over' : ''}${maxOn ? ' has-max' : ''}`}
                          role="listitem"
                          onDragOver={(e) => {
                            if (!dragShiftId) return;
                            e.preventDefault();
                            if (dragOverShiftId !== shift.id) setDragOverShiftId(shift.id);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            moveShift(dragShiftId, shift.id);
                            setDragShiftId(null);
                            setDragOverShiftId(null);
                          }}
                        >
                          <button
                            type="button"
                            className="exams-date-shifts-grip"
                            draggable
                            data-shift-grip={shift.id}
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', shift.id);
                              setDragShiftId(shift.id);
                            }}
                            onDragEnd={() => {
                              setDragShiftId(null);
                              setDragOverShiftId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                                e.preventDefault();
                                nudgeShift(shift.id, e.key === 'ArrowUp' ? -1 : 1);
                              }
                            }}
                            aria-label={`Reorder shift ${index + 1}. Drag, or press Alt and an arrow key`}
                            title="Drag to reorder (Alt + ↑ / ↓)"
                          >
                            <GripVertical size={15} aria-hidden="true" />
                          </button>
                          <span className="exams-date-shifts-num" aria-hidden="true">
                            {index + 1}
                          </span>
                          <input
                            type="text"
                            value={shift.label}
                            onChange={(e) => updateShiftLabel(shift.id, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key !== 'Enter') return;
                              e.preventDefault();
                              if (isLast) addShiftRow(shift.id);
                              else {
                                const next = e.currentTarget
                                  .closest('.exams-date-shifts-row')
                                  ?.nextElementSibling?.querySelector('input[type="text"]');
                                next?.focus();
                              }
                            }}
                            placeholder="Shift column name"
                            aria-label={`Shift column ${index + 1} label`}
                            className="exams-date-shifts-input"
                            autoFocus={
                              index === 0 &&
                              !String(shift.label || '').trim() &&
                              shiftDraft.shifts.length === 1
                            }
                          />
                          <label
                            className={`exams-date-shifts-max-toggle${maxOn ? ' is-on' : ''}`}
                            title={`Add ${shiftMaxColumnLabel({ label: shiftLabel })} — max of this shift across all exam dates`}
                          >
                            <input
                              type="checkbox"
                              checked={maxOn}
                              onChange={(e) => updateShiftMaxEnabled(shift.id, e.target.checked)}
                              aria-label={`Enable Max column for ${shiftLabel}`}
                            />
                            <span>Max</span>
                          </label>
                          <DateShiftPxInput
                            label={`Shift ${index + 1} width`}
                            value={shift.width ?? columnWidths.shift}
                            onChange={(px) => updateShiftWidth(shift.id, px)}
                          />
                          <button
                            type="button"
                            className="exams-bulk-remove"
                            onClick={() => removeShiftRow(shift.id)}
                            aria-label={`Remove shift ${index + 1}`}
                            title="Remove"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Summary — after shifts under each date */}
                <div className={`exams-date-shifts-step${summaryOn ? ' is-on' : ''}`}>
                  <div className="exams-date-shifts-step-head">
                    <span className="exams-date-shifts-step-badge">3</span>
                    <label className="exams-date-shifts-option-toggle" title="After the shifts for each date">
                      <input
                        type="checkbox"
                        checked={summaryOn}
                        onChange={(e) => {
                          if (e.target.checked) {
                            patchSummary({
                              enabled: true,
                              type: shiftDraft.summaryColumn?.type || 'max',
                            });
                          } else {
                            patchSummary({ enabled: false });
                          }
                        }}
                      />
                      <strong>Summary</strong>
                    </label>
                    <button
                      type="button"
                      className="exams-bulk-info-btn"
                      title="One read-only column after the shifts for each date (e.g. Max Day 1), computed from that day’s shift values."
                      aria-label="About summary column"
                    >
                      <Info size={13} />
                    </button>
                  </div>
                  <div className="exams-date-shifts-type-row">
                    <div
                      className={`exams-date-shifts-type-seg${summaryOn ? '' : ' is-disabled'}`}
                      role="radiogroup"
                      aria-label="Summary column type"
                      aria-disabled={!summaryOn}
                    >
                      {DATE_SHIFT_SUMMARY_TYPES.map((t) => {
                        const active = summaryOn && (shiftDraft.summaryColumn?.type || 'max') === t.value;
                        return (
                          <button
                            key={t.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={!summaryOn}
                            className={`exams-date-shifts-type-btn${active ? ' is-active' : ''}`}
                            onClick={() => patchSummary({ enabled: true, type: t.value })}
                            title={t.hint}
                          >
                            {t.label}
                          </button>
                        );
                      })}
                    </div>
                    <DateShiftColumnColorPicker
                      value={shiftDraft.summaryColumn?.color}
                      onChange={(color) => patchSummary({ color })}
                      disabled={!summaryOn}
                      label="Summary column color"
                    />
                    <DateShiftPxInput
                      label="Summary width"
                      value={columnWidths.summary}
                      disabled={!summaryOn}
                      onChange={(px) => patchColumnWidth('summary', px)}
                    />
                  </div>
                  {summaryOn && (shiftDraft.summaryColumn?.type || 'max') === 'custom' && (
                    <input
                      type="text"
                      className="exams-date-shifts-custom-input"
                      value={shiftDraft.summaryColumn?.customLabel || ''}
                      onChange={(e) => patchSummary({ customLabel: e.target.value })}
                      placeholder="Type column name"
                      aria-label="Custom summary column name"
                      autoFocus
                    />
                  )}
                </div>
              </section>

              <aside className="exams-date-shifts-preview-panel" aria-label="Column preview">
                <header className="exams-date-shifts-panel-head">
                  <h3 className="exams-date-shifts-panel-title">
                    How it looks
                    <button
                      type="button"
                      className="exams-bulk-info-btn"
                      title={`Each selected date gets this group. Renaming a date later keeps the values. Dates are chosen later on the Center list. ${filledShiftCount} shift${filledShiftCount === 1 ? '' : 's'}${summaryOn ? ` + ${summaryHeader}` : ''} per date.${shiftMaxCount ? ` ${shiftMaxCount} shift Max column${shiftMaxCount === 1 ? '' : 's'} before date groups.` : ''}${allDayOn ? ` ${allDayHeader} sits before all date columns.` : ''}`}
                      aria-label="About preview"
                    >
                      <Info size={13} />
                    </button>
                  </h3>
                </header>

                <div className="exams-date-shifts-sheet" role="presentation">
                  <div className="exams-date-shifts-sheet-scroll">
                    {(() => {
                      const filledShifts = shiftDraft.shifts.filter((s) =>
                        String(s.label || '').trim(),
                      );
                      const maxShifts = filledShifts.filter((s) => s.maxEnabled);
                      const labels = filledShifts.map((s) => String(s.label).trim());
                      const days = [
                        { key: 'd1', title: '10-Nov-2026', dayIndex: 1 },
                        { key: 'd2', title: '11-Nov-2026', dayIndex: 2 },
                      ];
                      const colCount = Math.max(labels.length + (summaryOn ? 1 : 0), 1);
                      const sampleVals = (di) => labels.map((_, i) => 8 + ((di + i) % 3));
                      const summaryType = shiftDraft.summaryColumn?.type || 'max';
                      // Summary on → All day from day Summaries; off → from all shift cells.
                      const daySummaryVals = summaryOn
                        ? days.map((_, di) =>
                            aggregateShiftValues(summaryType, sampleVals(di)),
                          )
                        : [];
                      const allShiftVals = days.flatMap((_, di) => sampleVals(di));
                      const allDaySourceVals = summaryOn ? daySummaryVals : allShiftVals;
                      const allDaySample = aggregateShiftValues(
                        shiftDraft.allDayColumn?.type || 'max',
                        allDaySourceVals.filter((v) => typeof v === 'number'),
                      );
                      const emptyDay = labels.length === 0 && !summaryOn;
                      const allDayColor = normalizeColumnColor(shiftDraft.allDayColumn?.color);
                      const summaryColor = normalizeColumnColor(shiftDraft.summaryColumn?.color);
                      const tintStyle = (hex) =>
                        hex
                          ? {
                              color: hex,
                              backgroundColor: hexWithAlpha(hex, 0.12),
                            }
                          : undefined;
                      const leadColSpan = maxShifts.length + (allDayOn ? 1 : 0);
                      return (
                        <table className="exams-date-shifts-sheet-table">
                          <thead>
                            <tr>
                              {leadColSpan > 0 && (
                                <th
                                  colSpan={leadColSpan}
                                  className="exams-date-shifts-lead-group"
                                >
                                  Across dates
                                </th>
                              )}
                              {days.map((d) => (
                                <th key={d.key} colSpan={colCount}>
                                  {d.title}
                                </th>
                              ))}
                            </tr>
                            <tr>
                              {maxShifts.map((shift) => (
                                <th
                                  key={`smax-${shift.id}`}
                                  className="is-max exams-date-shifts-shift-max"
                                  style={tintStyle(normalizeColumnColor(shift.color))}
                                >
                                  {shiftMaxColumnLabel(shift)}
                                </th>
                              ))}
                              {allDayOn && (
                                <th
                                  className="is-max exams-date-shifts-all-day"
                                  style={tintStyle(allDayColor)}
                                >
                                  {allDayHeader}
                                </th>
                              )}
                              {days.flatMap((d) =>
                                emptyDay
                                  ? [
                                      <th key={`${d.key}-empty`} className="is-empty">
                                        Add a shift name →
                                      </th>,
                                    ]
                                  : [
                                      ...labels.map((label, i) => (
                                        <th key={`${d.key}-s${i}`}>{label}</th>
                                      )),
                                      ...(summaryOn
                                        ? [
                                            <th
                                              key={`${d.key}-sum`}
                                              className="is-max"
                                              style={tintStyle(summaryColor)}
                                            >
                                              {summaryColumnLabel(
                                                shiftDraft.summaryColumn,
                                                d.dayIndex,
                                              )}
                                            </th>,
                                          ]
                                        : []),
                                    ],
                              )}
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              {maxShifts.map((shift) => {
                                const shiftIndex = filledShifts.findIndex((s) => s.id === shift.id);
                                const acrossDates = days.map((_, di) => sampleVals(di)[shiftIndex]);
                                return (
                                  <td
                                    key={`smax-v-${shift.id}`}
                                    className="is-max exams-date-shifts-shift-max"
                                    style={tintStyle(normalizeColumnColor(shift.color))}
                                  >
                                    {aggregateShiftValues('max', acrossDates)}
                                  </td>
                                );
                              })}
                              {allDayOn && (
                                <td
                                  className="is-max exams-date-shifts-all-day"
                                  style={tintStyle(allDayColor)}
                                >
                                  {allDaySample}
                                </td>
                              )}
                              {days.flatMap((d, di) => {
                                const vals = sampleVals(di);
                                return emptyDay
                                  ? [
                                      <td key={`${d.key}-v`} className="is-empty">
                                        —
                                      </td>,
                                    ]
                                  : [
                                      ...vals.map((v, i) => <td key={`${d.key}-v${i}`}>{v}</td>),
                                      ...(summaryOn
                                        ? [
                                            <td
                                              key={`${d.key}-vmax`}
                                              className="is-max"
                                              style={tintStyle(summaryColor)}
                                            >
                                              {aggregateShiftValues(
                                                shiftDraft.summaryColumn?.type || 'max',
                                                vals,
                                              )}
                                            </td>,
                                          ]
                                        : []),
                                    ];
                              })}
                            </tr>
                          </tbody>
                        </table>
                      );
                    })()}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        )}

        {tab === 'deps' && (
          <div className="exams-bulk-body exams-bulk-deps">
            {(() => {
              const phoneSources = sourceRows.filter((r) => r.dataType === 'phone');
              const pickSources = sourceRows.filter((r) => r.dataType !== 'phone');
              const phoneTables = new Set(phoneSources.map((r) => r.lookupTable).filter(Boolean));

              const renderDepCard = (src, { phone } = {}) => {
                const linkedOf = linkedRows.filter((l) => l.linkedRid === src.rid);
                return (
                  <section
                    key={src.rid}
                    className={`exams-dep-card${phone ? ' is-phone-match' : ''}`}
                    aria-label={`Dependencies of ${src.label || 'field'}`}
                  >
                    <header className="exams-dep-head">
                      <div className="exams-dep-head-main">
                        <strong>{src.label.trim() || 'Untitled field'}</strong>
                        {phone ? (
                          <span className="exams-dep-mode">Phone match</span>
                        ) : (
                          <span className="exams-dep-mode is-pick">Row picker</span>
                        )}
                      </div>
                      <span className="exams-dep-source">
                        {tableLabelOf(src.lookupTable)} › {columnLabel(src.lookupTable, src.lookupColumn)}
                      </span>
                    </header>

                    <p className="exams-dep-hint">
                      {phone
                        ? `Type a number in “${src.label.trim() || 'this field'}”. If it matches one ${tableLabelOf(src.lookupTable)} row on ${columnLabel(src.lookupTable, src.lookupColumn)}, tick columns below. For each, choose Use existing (your field) or Insert new.`
                        : `User picks a ${tableLabelOf(src.lookupTable)} row here. Tick columns, then choose Use existing or Insert new for each.`}
                    </p>

                    {!phone && phoneTables.has(src.lookupTable) && (
                      <p className="exams-dep-hint is-warn">
                        Same table as a phone match above. If this should fill from the phone number, clear Table/Column
                        on this field in Fields, then tick the column under the phone card instead.
                      </p>
                    )}

                    <span className="exams-dep-sub">
                      {phone ? 'Auto-fill these columns (locked)' : 'Also show these columns'}
                    </span>
                    <div className="exams-dep-chips" role="group" aria-label="Columns to show">
                      {columnsOf(src.lookupTable)
                        .filter((c) => c.key !== src.lookupColumn)
                        .map((c) => {
                          const on = linkedOf.some((l) => l.linkedColumn === c.key);
                          return (
                            <button
                              key={c.key}
                              type="button"
                              aria-pressed={on}
                              className={`exams-dep-chip${on ? ' on' : ''}`}
                              onClick={() => toggleLinked(src, c.key)}
                            >
                              {on ? <Check size={13} /> : <Plus size={13} />} {c.label}
                            </button>
                          );
                        })}
                    </div>

                    {linkedOf.length > 0 && (
                      <ul className="exams-dep-list">
                        {linkedOf.map((l) => {
                          const colName = columnLabel(src.lookupTable, l.linkedColumn);
                          const dedicated = isDedicatedLinked(l);
                          const targetValue = dedicated ? LINK_TARGET_NEW : l.rid;
                          const targetOptions = [
                            { value: LINK_TARGET_NEW, label: '＋ Insert new field' },
                            ...eligibleLinkTargets(src, l).map((r) => ({
                              value: r.rid,
                              label: `Use existing · ${r.label.trim() || r.key || 'Untitled'}`,
                            })),
                          ];
                          // Keep current selection visible even if filters would hide it.
                          if (!dedicated && !targetOptions.some((o) => o.value === l.rid)) {
                            targetOptions.splice(1, 0, {
                              value: l.rid,
                              label: `Use existing · ${l.label.trim() || l.key || 'Untitled'}`,
                            });
                          }
                          return (
                            <li
                              key={l.rid}
                              className={`exams-dep-item exams-dep-item-map${dedicated ? '' : ' is-existing'}`}
                            >
                              <CornerDownRight size={14} aria-hidden="true" />
                              <SearchableSelect
                                className="exams-bulk-select exams-dep-target"
                                portal
                                value={targetValue}
                                options={targetOptions}
                                searchThreshold={6}
                                ariaLabel={`Field that shows ${colName}`}
                                onChange={(next) => setLinkedTarget(src, l.linkedColumn, l, next)}
                              />
                              {dedicated ? (
                                <input
                                  type="text"
                                  value={l.label}
                                  onChange={(e) => update(l.rid, { label: e.target.value })}
                                  aria-label={`Name of the new field showing ${colName}`}
                                  className={cellError(rows.indexOf(l), 'label') ? 'invalid' : ''}
                                  placeholder="New field name"
                                />
                              ) : null}
                              <span className="exams-dep-col">shows {colName}</span>
                              <button
                                type="button"
                                className="exams-bulk-remove"
                                onClick={() => {
                                  if (!dedicated) {
                                    setRows((prev) => prev.map((r) => (r.rid === l.rid ? revertFromLinked(r) : r)));
                                    return;
                                  }
                                  removeLinked(l);
                                }}
                                aria-label={`Remove ${l.label || 'linked value'}`}
                                title="Remove this mapping"
                              >
                                <Trash2 size={14} />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                );
              };

              return (
                <>
                  <p className="exams-bulk-deps-intro">
                    Two kinds of links: <strong>Phone match</strong> (type a number → fill locked fields) and{' '}
                    <strong>Row picker</strong> (search and pick a row). Tick columns on the card you actually use.
                  </p>

                  {sourceRows.length === 0 && orphanRows.length === 0 && (
                    <div className="exams-bulk-deps-empty">
                      <Network size={22} aria-hidden="true" />
                      <strong>No lookup fields yet</strong>
                      <span>
                        For phone auto-fill: in Fields set the Phone field’s Table + match Column (e.g. SeqView ›
                        Mobile). It appears here so you can tick Name, Status, etc.
                      </span>
                      <button type="button" className="exams-btn secondary compact" onClick={() => setTab('fields')}>
                        Go to Fields
                      </button>
                    </div>
                  )}

                  {phoneSources.length > 0 && (
                    <div className="exams-bulk-deps-group">
                      <h3 className="exams-bulk-deps-group-title">Phone match</h3>
                      <div className="exams-bulk-deps-grid">
                        {phoneSources.map((src) => renderDepCard(src, { phone: true }))}
                      </div>
                    </div>
                  )}

                  {pickSources.length > 0 && (
                    <div className="exams-bulk-deps-group">
                      <h3 className="exams-bulk-deps-group-title">Row pickers</h3>
                      <p className="exams-bulk-deps-group-hint">
                        These fields open a search list. They are not filled by typing a phone number.
                      </p>
                      <div className="exams-bulk-deps-grid">
                        {pickSources.map((src) => renderDepCard(src, { phone: false }))}
                      </div>
                    </div>
                  )}

                  {orphanRows.length > 0 && (
                    <div className="exams-bulk-deps-grid">
                      <section className="exams-dep-card exams-dep-warn" aria-label="Linked values that need attention">
                        <header className="exams-dep-head">
                          <strong>Needs attention</strong>
                          <span className="exams-dep-source">Their lookup field is missing</span>
                        </header>
                        <ul className="exams-dep-list">
                          {orphanRows.map((l) => (
                            <li key={l.rid} className="exams-dep-item exams-dep-item-stack">
                              <span className="exams-dep-orphan-name">{l.label || 'Linked value'}</span>
                              <SearchableSelect
                                className="exams-bulk-select"
                                portal
                                value=""
                                options={sourceRows.map((r) => ({
                                  value: r.rid,
                                  label: r.label.trim() || r.key || 'Untitled field',
                                }))}
                                placeholder="Move to field…"
                                searchThreshold={8}
                                disabled={sourceRows.length === 0}
                                ariaLabel={`Move ${l.label || 'linked value'} to another lookup field`}
                                onChange={(next) => update(l.rid, { linkedRid: next, linkedColumn: '' })}
                              />
                              <button
                                type="button"
                                className="exams-bulk-remove"
                                onClick={() => removeLinked(l)}
                                aria-label={`Remove ${l.label || 'linked value'}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {tab === 'fields' && (
        <div
          className="exams-bulk-body"
          ref={bodyRef}
          onScroll={() => tip && setTip(null)}
          onDragOver={(e) => {
            if (!isFieldDraggingRef.current) return;
            e.preventDefault();
            noteFieldDragPointer(e.clientY);
          }}
        >
          <table
            ref={tableRef}
            className="exams-bulk-table"
            style={{
              width: `max(100%, ${2070 + (allowUnique ? 90 : 0) + (enableApiHeader ? 180 : 0)}px)`,
            }}
          >
            <colgroup>
              <col style={{ width: 124 }} />
              <col style={{ width: 240 }} />
              <col style={{ width: 180 }} />
              {enableApiHeader ? <col style={{ width: 180 }} /> : null}
              <col style={{ width: 160 }} />
              <col style={{ width: 220 }} />
              <col style={{ width: 140 }} />
              <col style={{ width: 150 }} />
              <col style={{ width: 180 }} />
              <col style={{ width: 280 }} />
              <col style={{ width: 210 }} />
              <col style={{ width: 90 }} />
              {allowUnique && <col style={{ width: 90 }} />}
              <col style={{ width: 96 }} />
            </colgroup>
            <thead>
              <tr>
                <th {...pinned(0, 'col-num')}>
                  <span className="exams-bulk-th-info">
                    #
                    {pinButton(0, '#')}
                  </span>
                </th>
                <th {...pinned(1)}>
                  <span className="exams-bulk-th-info">
                    Label
                    {pinButton(1, 'Label')}
                  </span>
                </th>
                <th {...pinned(2)}>
                  <span className="exams-bulk-th-info">
                    Key
                    {pinButton(2, 'Key')}
                  </span>
                </th>
                {enableApiHeader ? (
                  <th {...pinned(3)}>
                    <span className="exams-bulk-th-info">
                      API header
                      {pinButton(3, 'API header')}
                    </span>
                  </th>
                ) : null}
                <th {...pinned(enableApiHeader ? 4 : 3)}>
                  <span className="exams-bulk-th-info">
                    Type
                    <button
                      type="button"
                      className={`exams-bulk-info-btn${tip ? ' is-open' : ''}`}
                      onMouseEnter={(e) => showTip(e.currentTarget)}
                      onMouseLeave={() => hideTip()}
                      onFocus={(e) => showTip(e.currentTarget)}
                      onBlur={() => hideTip()}
                      onClick={(e) => (tip?.pinned ? hideTip(true) : showTip(e.currentTarget, true))}
                      aria-label="How pasted types are matched"
                      aria-describedby={tip ? 'exams-bulk-type-tip' : undefined}
                    >
                      <Info size={14} />
                    </button>
                    {pinButton(enableApiHeader ? 4 : 3, 'Type')}
                  </span>
                </th>
                <th>Validation</th>
                <th>Options from</th>
                <th>Table</th>
                <th>Column</th>
                <th>Options</th>
                <th>Auto-fill</th>
                <th className="col-req">Required</th>
                {allowUnique && (
                  <th className="col-req" title="No two records can share a value in this field">
                    Unique
                  </th>
                )}
                <th className="col-act" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visibleFieldRows.length === 0 ? (
                <tr className="exams-bulk-empty-search">
                  <td colSpan={14}>
                    {fieldSearchQ
                      ? `No fields match “${fieldSearch.trim()}”.`
                      : 'No fields yet.'}
                  </td>
                </tr>
              ) : null}
              {visibleFieldRows.map(({ row, i }) => {
                const needsOptions = OPTIONS_FIELD_TYPES.has(row.dataType);
                const isPhone = row.dataType === 'phone';
                const isLast = i === rows.length - 1;
                return (
                  <tr
                    key={row.rid}
                    data-rid={row.rid}
                    className={`${Object.keys(validation[i].errors).length ? 'has-error' : ''}${dragRid === row.rid ? ' is-dragging' : ''}${dragOverRid === row.rid && dragRid !== row.rid ? ' is-drag-over' : ''}`.trim()}
                    onDragOver={(e) => {
                      if (!dragRid) return;
                      e.preventDefault();
                      noteFieldDragPointer(e.clientY);
                      if (dragOverRid !== row.rid) setDragOverRid(row.rid);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      moveRow(dragRid, row.rid);
                      isFieldDraggingRef.current = false;
                      stopFieldDragAutoScroll();
                      setDragRid(null);
                      setDragOverRid(null);
                    }}
                  >
                    <td {...pinned(0, 'col-num')} data-label="#">
                      <button
                        type="button"
                        className="exams-bulk-grip"
                        draggable
                        data-grip={row.rid}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', row.rid);
                          isFieldDraggingRef.current = true;
                          noteFieldDragPointer(e.clientY);
                          setDragRid(row.rid);
                        }}
                        onDragEnd={() => {
                          isFieldDraggingRef.current = false;
                          stopFieldDragAutoScroll();
                          setDragRid(null);
                          setDragOverRid(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                            e.preventDefault();
                            nudgeRow(row.rid, e.key === 'ArrowUp' ? -1 : 1);
                          }
                        }}
                        aria-label={`Move row ${i + 1}. Drag, or press Alt and an arrow key`}
                        title="Drag to reorder (Alt + ↑ / ↓)"
                      >
                        <GripVertical size={14} />
                      </button>
                      <span className="exams-bulk-rownum">
                        {validation[i].blank ? (
                          i + 1
                        ) : rows[i].existingId && !changedIds.has(row.rid) && !Object.keys(validation[i].errors).length ? (
                          i + 1
                        ) : Object.keys(validation[i].errors).length ? (
                          <AlertCircle size={15} className="is-bad" aria-label="Row has errors" />
                        ) : (
                          <CheckCircle2 size={15} className="is-ok" aria-label="Row is valid" />
                        )}
                        {row.dataType === 'lookup' && row.lookupFromView ? (
                          <span
                            className="exams-bulk-imported-badge"
                            title={`Lookup · ${lookupChipText({
                              view: row.lookupFromView,
                              column: row.lookupFromColumn,
                              match: row.lookupFromMatch,
                            })}`}
                            aria-label={`Lookup from ${lookupSourceViewLabel(row.lookupFromView)}`}
                          >
                            <Link2 size={11} strokeWidth={2.25} aria-hidden="true" />
                            {sourceNameInitials(lookupSourceViewLabel(row.lookupFromView)) ? (
                              <span className="exams-bulk-imported-abbr" aria-hidden="true">
                                {sourceNameInitials(lookupSourceViewLabel(row.lookupFromView))}
                              </span>
                            ) : (
                              <span className="exams-bulk-imported-abbr" aria-hidden="true">
                                LK
                              </span>
                            )}
                          </span>
                        ) : null}
                        {row.sharedFromView || row.sharedFromLabel ? (
                          <button
                            type="button"
                            className="exams-bulk-imported-badge"
                            title={`Imported · from ${importedSourceLabel(row, sourceLabelOpts)}.${row.sharedFromView ? ' Click to edit unique import.' : ''}`}
                            aria-label={`Imported · from ${importedSourceLabel(row, sourceLabelOpts)}`}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (canImportShared && row.sharedFromView) openImportModal(true);
                            }}
                          >
                            <Link2 size={11} strokeWidth={2.25} aria-hidden="true" />
                            {sourceNameInitials(importedSourceLabel(row, sourceLabelOpts)) ? (
                              <span className="exams-bulk-imported-abbr" aria-hidden="true">
                                {sourceNameInitials(importedSourceLabel(row, sourceLabelOpts))}
                              </span>
                            ) : null}
                          </button>
                        ) : null}
                      </span>
                    </td>
                    <td {...pinned(1)} data-label="Label">
                      <div className="exams-bulk-label-cell">
                        <input
                          type="text"
                          data-col="label"
                          value={row.label}
                          placeholder={labelPlaceholder}
                          className={cellError(i, 'label') ? 'invalid' : ''}
                          onChange={(e) => setLabel(row.rid, e.target.value)}
                          onPaste={(e) => handlePaste(e, row.rid, 'label')}
                          onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                          autoFocus={i === existingCount}
                          aria-label={`Row ${i + 1} label`}
                        />
                        {uniqueRoleByKey.get(String(row.key || '').trim())?.length ? (
                          <span className="exams-bulk-unique-roles">
                            {uniqueRoleByKey.get(String(row.key || '').trim()).map((role) => (
                              <button
                                key={role}
                                type="button"
                                className={`exams-bulk-unique-role is-${role.startsWith('unique') ? 'unique' : role.replace(/\s+/g, '-')}`}
                                title={
                                  role.startsWith('unique')
                                    ? `Part of Unique import key (${role}). Click to edit.`
                                    : role === 'count'
                                      ? 'Count result field for Unique import. Click to edit.'
                                      : role === 'sum'
                                        ? 'Sum result field for Unique import. Click to edit.'
                                        : 'Sum source field for Unique import. Click to edit.'
                                }
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  if (canImportShared) openImportModal(true);
                                }}
                              >
                                {role}
                              </button>
                            ))}
                          </span>
                        ) : null}
                      </div>
                      {cellError(i, 'label') && <span className="exams-bulk-err">{cellError(i, 'label')}</span>}
                    </td>
                    <td {...pinned(2)} data-label="Key">
                      <input
                        type="text"
                        data-col="key"
                        onPaste={(e) => handlePaste(e, row.rid, 'key')}
                        value={row.key}
                        disabled={Boolean(row.existingId)}
                        title={row.existingId ? 'A key cannot change after the field is created' : undefined}
                        placeholder={keyPlaceholder}
                        className={cellError(i, 'key') ? 'invalid' : ''}
                        onChange={(e) =>
                          update(row.rid, { key: normalizeFieldKey(e.target.value), keyTouched: true })
                        }
                        onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                        aria-label={`Row ${i + 1} key`}
                      />
                      {cellError(i, 'key') && <span className="exams-bulk-err">{cellError(i, 'key')}</span>}
                    </td>
                    {enableApiHeader ? (
                      <td {...pinned(3)} data-label="API header">
                        <input
                          type="text"
                          data-col="apiHeader"
                          value={row.apiHeader || ''}
                          placeholder={row.label?.trim() || 'e.g. Centre Code'}
                          title="TrustView / API response column name. Keep this when you rename Label."
                          spellCheck={false}
                          onChange={(e) => update(row.rid, { apiHeader: e.target.value })}
                          onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                          aria-label={`Row ${i + 1} API header`}
                        />
                      </td>
                    ) : null}
                    <td {...pinned(enableApiHeader ? 4 : 3)} data-label="Type">
                      {row.dataType === 'linked' ? (
                        <span className="exams-bulk-static-chip">Linked value</span>
                      ) : row.dataType === 'combined' ? (
                        <span
                          className="exams-bulk-static-chip"
                          title={(row.combineKeys || []).join(row.combineSeparator || ', ')}
                        >
                          Combined
                        </span>
                      ) : row.dataType === 'summary' ? (
                        <button
                          type="button"
                          className="exams-bulk-static-chip"
                          onClick={() => openSummaryModal(row.rid)}
                          title="Edit summary column"
                        >
                          Summary
                        </button>
                      ) : (
                      <SearchableSelect
                        className="exams-bulk-select"
                        portal
                        value={row.dataType}
                        options={viewBulkTypes}
                        searchPlaceholder="Search field types…"
                        ariaLabel={`Row ${i + 1} type`}
                        onChange={(next) => {
                          update(row.rid, {
                            dataType: next,
                            ...(CHOICE_FIELD_TYPES.has(next) ? {} : { optionsSource: 'manual' }),
                            ...(DATE_LINK_TYPES.has(next) ? {} : { scheduleRole: '' }),
                            ...(next !== 'phone'
                              ? {
                                  phoneValidationMode: 'none',
                                  phonePattern: '',
                                  phoneMessage: '',
                                }
                              : {}),
                            ...(next !== 'formula' ? { formula: '' } : {}),
                            ...(next !== 'lookup'
                              ? { lookupFromView: '', lookupFromColumn: '', lookupFromMatch: null }
                              : {
                                  lookupFromMatch: buildLookupMatchFromUi({
                                    localKey: 'center_code',
                                    sourceKey: 'center_code',
                                  }),
                                }),
                          });
                          if (next === 'lookup') openLookupModal(row.rid);
                        }}
                      />
                      )}
                    </td>
                    <td data-label="Validation" className="exams-bulk-validation-cell">
                      {isPhone ? (
                        <div className="exams-bulk-phone-validation">
                          <SearchableSelect
                            className="exams-bulk-select"
                            portal
                            value={row.phoneValidationMode || 'none'}
                            options={PHONE_VALIDATION_PRESETS}
                            searchThreshold={8}
                            ariaLabel={`Row ${i + 1} phone validation`}
                            onChange={(next) =>
                              update(row.rid, {
                                phoneValidationMode: next,
                                phonePattern: next === 'custom' ? row.phonePattern : '',
                              })
                            }
                          />
                          {row.phoneValidationMode === 'custom' && (
                            <>
                              <input
                                type="text"
                                data-col="phonePattern"
                                value={row.phonePattern}
                                placeholder="Regex e.g. ^[6-9]\\d{9}$"
                                className={cellError(i, 'phonePattern') ? 'invalid' : ''}
                                onChange={(e) => update(row.rid, { phonePattern: e.target.value })}
                                onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                                aria-label={`Row ${i + 1} custom regex`}
                                spellCheck={false}
                              />
                              {cellError(i, 'phonePattern') && (
                                <span className="exams-bulk-err">{cellError(i, 'phonePattern')}</span>
                              )}
                              <input
                                type="text"
                                data-col="phoneMessage"
                                value={row.phoneMessage}
                                placeholder="Error message (optional)"
                                onChange={(e) => update(row.rid, { phoneMessage: e.target.value })}
                                onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                                aria-label={`Row ${i + 1} validation message`}
                              />
                            </>
                          )}
                        </div>
                      ) : (
                        <input type="text" disabled placeholder="—" aria-hidden="true" tabIndex={-1} />
                      )}
                    </td>
                    <td data-label="Options from">
                      {row.dataType === 'fromExam' ? (
                        examFieldOptions.length ? (
                          <SearchableSelect
                            className="exams-bulk-select"
                            portal
                            value={row.examFieldKey || ''}
                            options={examFieldOptions}
                            placeholder="Exam field…"
                            searchThreshold={8}
                            ariaLabel={`Row ${i + 1} exam field`}
                            onChange={(next) => update(row.rid, { examFieldKey: next })}
                          />
                        ) : (
                          <span className="exams-bulk-static-chip" title="Open bulk add from a center list">
                            No exam fields
                          </span>
                        )
                      ) : DATE_LINK_TYPES.has(row.dataType) ? (
                        <SearchableSelect
                          className="exams-bulk-select"
                          portal
                          value={row.scheduleRole || ''}
                          options={SCHEDULE_ROLE_OPTIONS}
                          searchThreshold={8}
                          ariaLabel={`Row ${i + 1} date chip role (Upcoming / Today / Last 7 days)`}
                          onChange={(next) => update(row.rid, { scheduleRole: next })}
                        />
                      ) : row.dataType === 'linked' ? (
                        <button
                          type="button"
                          className="exams-bulk-dep-link"
                          onClick={() => setTab('deps')}
                          title="Manage in the Dependencies tab"
                        >
                          <CornerDownRight size={13} aria-hidden="true" />
                          {rows.find((r) => r.rid === row.linkedRid)?.label.trim() || 'Pick a field'}
                        </button>
                      ) : row.dataType === 'combined' ? (
                        <span
                          className="exams-bulk-static-chip"
                          title={`Joins ${(row.combineKeys || []).join(' + ')} with “${row.combineSeparator ?? ', '}”`}
                        >
                          {(row.combineKeys || []).join(row.combineSeparator || ', ') || 'Parts'}
                        </span>
                      ) : row.dataType === 'summary' ? (
                        <button
                          type="button"
                          className="exams-bulk-static-chip"
                          onClick={() => openSummaryModal(row.rid)}
                          title={summaryChipText(row.summary)}
                        >
                          {summaryChipText(row.summary)}
                        </button>
                      ) : row.dataType === 'lookup' ? (
                        <button
                          type="button"
                          className="exams-bulk-static-chip"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openLookupModal(row.rid);
                          }}
                          title={lookupChipText({
                            view: row.lookupFromView,
                            column: row.lookupFromColumn,
                            match: row.lookupFromMatch,
                          })}
                        >
                          {lookupChipText({
                            view: row.lookupFromView,
                            column: row.lookupFromColumn,
                            match: row.lookupFromMatch,
                          })}
                        </button>
                      ) : row.dataType === 'formula' ? (
                        <span className="exams-bulk-static-chip" title="Expression goes in the Options column">
                          Formula
                        </span>
                      ) : isPhone ? (
                        <span
                          className="exams-bulk-static-chip"
                          title="Exact-match a source table by this phone number, then fill Linked values from Dependencies"
                        >
                          Phone match
                        </span>
                      ) : needsOptions && CHOICE_FIELD_TYPES.has(row.dataType) && !row.lockOptions ? (
                        <SearchableSelect
                          className="exams-bulk-select"
                          portal
                          value={row.optionsSource || 'manual'}
                          options={OPTIONS_SOURCES}
                          searchThreshold={8}
                          ariaLabel={`Row ${i + 1} options source`}
                          onChange={(next) => update(row.rid, { optionsSource: next })}
                        />
                      ) : (
                        <input type="text" disabled placeholder={needsOptions ? 'Typed' : '—'} aria-hidden="true" tabIndex={-1} />
                      )}
                    </td>
                    <td data-label="Table">
                      {isPhone ||
                      (needsOptions &&
                        CHOICE_FIELD_TYPES.has(row.dataType) &&
                        !row.lockOptions &&
                        effectiveSource(row) === 'table') ? (
                        <SearchableSelect
                          className="exams-bulk-select"
                          portal
                          value={row.lookupTable}
                          options={[
                            ...(isPhone ? [{ value: '', label: 'No lookup' }] : []),
                            ...lookupSources.map((t) => ({ value: t.table, label: t.label })),
                          ]}
                          placeholder={lookupSources.length ? 'Select table…' : 'No tables'}
                          searchThreshold={8}
                          disabled={lookupSources.length === 0}
                          ariaLabel={`Row ${i + 1} source table`}
                          onChange={(next) =>
                            update(row.rid, { lookupTable: next, lookupColumn: '', lookupDetail: '' })
                          }
                        />
                      ) : (
                        <input type="text" disabled placeholder="—" aria-hidden="true" tabIndex={-1} />
                      )}
                    </td>
                    <td data-label="Column">
                      {isPhone ||
                      (needsOptions &&
                        CHOICE_FIELD_TYPES.has(row.dataType) &&
                        !row.lockOptions &&
                        effectiveSource(row) === 'table') ? (
                        <SearchableSelect
                          className="exams-bulk-select"
                          portal
                          value={row.lookupColumn}
                          options={(lookupSources.find((t) => t.table === row.lookupTable)?.columns || []).map((c) => ({
                            value: c.key,
                            label: c.label,
                          }))}
                          placeholder={
                            row.lookupTable
                              ? isPhone
                                ? 'Match column…'
                                : 'Select column…'
                              : '—'
                          }
                          searchPlaceholder="Search columns…"
                          searchThreshold={6}
                          disabled={!row.lookupTable}
                          ariaLabel={`Row ${i + 1} source column`}
                          onChange={(next) => update(row.rid, { lookupColumn: next })}
                        />
                      ) : (
                        <input type="text" disabled placeholder="—" aria-hidden="true" tabIndex={-1} />
                      )}
                    </td>
                    <td data-label="Options" className="exams-bulk-options-cell">
                      {row.dataType === 'linked' ? (
                        <button
                          type="button"
                          className={`exams-bulk-dep-link${cellError(i, 'optionsText') ? ' invalid' : ''}`}
                          onClick={() => setTab('deps')}
                          title="Manage in the Dependencies tab"
                        >
                          {row.linkedColumn
                            ? columnLabel(rows.find((r) => r.rid === row.linkedRid)?.lookupTable, row.linkedColumn)
                            : 'Pick a column'}
                        </button>
                      ) : needsOptions && !row.lockOptions && effectiveSource(row) === 'config' ? (
                        <>
                          <SearchableSelect
                            className="exams-bulk-select"
                            portal
                            value={row.configListId}
                            options={configListChoices}
                            placeholder={configListChoices.length ? 'Pick a Config list…' : 'No Config lists yet'}
                            searchPlaceholder="Search lists…"
                            searchThreshold={6}
                            disabled={configListChoices.length === 0}
                            ariaLabel={`Row ${i + 1} Config list`}
                            onChange={(next) => update(row.rid, { configListId: next })}
                          />
                          {row.configListId && (
                            <span className="exams-bulk-hint" title={(getConfigListById(row.configListId)?.options || []).map((o) => o.label).join(', ')}>
                              Live: {(getConfigListById(row.configListId)?.options || []).map((o) => o.label).join(', ') || 'list missing'}
                            </span>
                          )}
                        </>
                      ) : needsOptions && !row.lockOptions && effectiveSource(row) === 'table' ? (
                        <>
                          <input type="text" disabled placeholder="Read from the table" aria-hidden="true" tabIndex={-1} />
                          {cellError(i, 'optionsText') && <span className="exams-bulk-err">{cellError(i, 'optionsText')}</span>}
                        </>
                      ) : isPhone && row.lookupTable ? (
                        <>
                          <button
                            type="button"
                            className={`exams-bulk-dep-link${cellError(i, 'optionsText') ? ' invalid' : ''}`}
                            onClick={() => setTab('deps')}
                            title="Choose which columns to auto-fill in Dependencies"
                          >
                            Auto-fill in Dependencies
                          </button>
                          {cellError(i, 'optionsText') && (
                            <span className="exams-bulk-err">{cellError(i, 'optionsText')}</span>
                          )}
                        </>
                      ) : needsOptions && !row.lockOptions && effectiveSource(row) === 'userTags' ? (
                        <TagPickCellButton
                          value={row.userTagIds || []}
                          tags={assignableTags}
                          invalid={Boolean(cellError(i, 'optionsText'))}
                          errorText={cellError(i, 'optionsText') || ''}
                          ariaLabel={`Row ${i + 1} user tags`}
                          onChange={(next) => update(row.rid, { userTagIds: next })}
                        />
                      ) : row.dataType === 'formula' ? (
                        <>
                          <input
                            type="text"
                            data-col="formula"
                            value={row.formula || ''}
                            placeholder="e.g. {date_total_center} / {days_total_center} * 100"
                            className={cellError(i, 'formula') ? 'invalid' : ''}
                            onChange={(e) => update(row.rid, { formula: e.target.value })}
                            onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                            aria-label={`Row ${i + 1} formula`}
                            spellCheck={false}
                          />
                          {cellError(i, 'formula') && (
                            <span className="exams-bulk-err">{cellError(i, 'formula')}</span>
                          )}
                        </>
                      ) : (
                        <input
                          type="text"
                          data-col="options"
                          onPaste={(e) => handlePaste(e, row.rid, 'options')}
                          value={row.optionsText}
                          disabled={!needsOptions || row.lockOptions}
                          title={row.lockOptions ? 'Options come from another source; edit them in the single-field editor' : undefined}
                          placeholder={needsOptions ? 'A, B, C' : '—'}
                          className={cellError(i, 'optionsText') ? 'invalid' : ''}
                          onChange={(e) => update(row.rid, { optionsText: e.target.value })}
                          onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                          aria-label={`Row ${i + 1} options`}
                        />
                      )}
                      {cellError(i, 'optionsText') &&
                        effectiveSource(row) !== 'userTags' &&
                        row.dataType !== 'formula' && (
                        <span className="exams-bulk-err">{cellError(i, 'optionsText')}</span>
                      )}
                    </td>
                    <td data-label="Auto-fill">
                      <SearchableSelect
                        className="exams-bulk-select"
                        portal
                        value={row.autoFill}
                        options={AUTO_FILL_OPTIONS}
                        searchThreshold={8}
                        ariaLabel={`Row ${i + 1} auto-fill`}
                        onChange={(next) => update(row.rid, { autoFill: next })}
                      />
                    </td>
                    <td className="col-req" data-label="Required">
                      <input
                        type="checkbox"
                        checked={row.autoFill === 'none' && row.required}
                        disabled={row.autoFill !== 'none'}
                        onChange={(e) => update(row.rid, { required: e.target.checked })}
                        aria-label={`Row ${i + 1} required`}
                      />
                    </td>
                    {allowUnique && (
                      <td className="col-req" data-label="Unique">
                        <input
                          type="checkbox"
                          checked={row.unique && UNIQUE_FIELD_TYPES.has(row.dataType)}
                          disabled={!UNIQUE_FIELD_TYPES.has(row.dataType)}
                          onChange={(e) => update(row.rid, { unique: e.target.checked })}
                          aria-label={`Row ${i + 1} unique`}
                          title={UNIQUE_FIELD_TYPES.has(row.dataType) ? 'No two records can share a value' : 'This field type cannot be unique'}
                        />
                      </td>
                    )}
                    <td className="col-act">
                      <button
                        type="button"
                        className="exams-bulk-remove"
                        onClick={() => duplicateRow(row.rid)}
                        aria-label={`Duplicate row ${i + 1}`}
                        title="Duplicate row (type, options, auto-fill)"
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        type="button"
                        className="exams-bulk-remove"
                        onClick={() => removeRow(row.rid)}
                        aria-label={`Remove row ${i + 1}`}
                        title={row.existingId ? 'Remove field (applies when you Save changes)' : 'Remove row'}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}

        {tip && (
          <div
            id="exams-bulk-type-tip"
            role="tooltip"
            className="exams-bulk-tooltip"
            style={{ top: tip.top, left: tip.left, width: tip.width, maxHeight: tip.maxHeight }}
            onMouseEnter={() => clearTimeout(tipTimer.current)}
            onMouseLeave={() => hideTip()}
          >
            <strong>How the Type column is matched</strong>
            <p>
              Pasted text is matched to the dropdown, ignoring case. Use the dropdown name or any word beside it.
              A blank keeps the current type; an unknown word is ignored and reported. Formula and composite need the single-field editor.
            </p>
            <ul>
              {TYPE_WORDS.map((t) => (
                <li key={t.value}>
                  <span className="exams-bulk-type-name">{t.label}</span>
                  <span className="exams-bulk-type-words">{t.words.join(' · ')}</span>
                </li>
              ))}
            </ul>
            <p className="exams-bulk-typeinfo-foot">
              Required: <code>yes</code> / <code>no</code> · Auto-fill: <code>none</code>, <code>currentUser</code>, <code>today</code>, <code>timestamp</code>, <code>dash</code>
            </p>
          </div>
        )}

        <div className="exams-bulk-footer">
          <span className={`exams-bulk-status${errorCount || error ? ' has-error' : ''}`}>
            {error ? `${error} ` : ''}
            {tab === 'dateShifts'
              ? `${filledShiftCount} shift column${filledShiftCount === 1 ? '' : 's'}${
                  shiftMaxCount
                    ? ` · ${shiftMaxCount} Max`
                    : ''
                }${allDayOn ? ` · ${allDayHeader}` : ''}${
                  summaryOn ? ` · ${summaryHeader}` : ''
                }${dateShiftsDirty ? ' · unsaved' : ''}`
              : fieldSearchQ
                ? `${visibleFieldRows.length} of ${rows.length} rows · `
                : `${rows.length} rows · `}
            {tab !== 'dateShifts' &&
              (errorCount ? (
                <>
                  {`${errorCount} row${errorCount === 1 ? '' : 's'} need fixing`}
                  {firstErrorSummary ? ` · ${firstErrorSummary}` : ''}
                  {' · '}
                  <button
                    type="button"
                    className="exams-bulk-status-link"
                    onClick={jumpToFirstError}
                  >
                    Go to row
                  </button>
                </>
              ) : fieldPending || orderDirty
                  ? [
                      newCount && `${newCount} new`,
                      updateCount && `${updateCount} to update`,
                      removedIds.length && `${removedIds.length} to remove`,
                      orderDirty && !fieldPending && 'order changed',
                      orderDirty && fieldPending && 'reordered',
                      dateShiftsDirty && 'date shifts',
                      uniqueImportDirty && 'unique import',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : dateShiftsDirty || uniqueImportDirty
                    ? [
                        dateShiftsDirty && 'Date shifts changed',
                        uniqueImportDirty && 'Unique import updated',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : 'Edit a field or fill a new row')}
          </span>
          <div className="exams-bulk-footer-actions">
            <button type="button" className="exams-btn secondary compact" onClick={requestClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="exams-btn primary compact"
              disabled={
                !pending ||
                saving ||
                (errorCount > 0 &&
                  !(
                    ((dateShiftsDirty || uniqueImportDirty || orderDirty) &&
                      fieldPending === 0 &&
                      removedIds.length === 0)
                  ))
              }
            >
              <ListPlus size={14} />
              <span>
                {saving
                  ? 'Saving…'
                  : pending
                    ? `Save ${pending} change${pending === 1 ? '' : 's'}`
                    : 'Save changes'}
              </span>
            </button>
          </div>
        </div>
      </form>
      {canImportShared && (
        <ImportFieldsFromTabModal
          open={importOpen}
          examId={canImportFromExam ? examId : null}
          currentView={currentView}
          presetSources={canImportFromPreset ? presetSources : null}
          sourcesEmptyHint={sourcesEmptyHint}
          initialPresetId={initialImportPresetId}
          existingUniqueRowKeys={pendingUniqueRowKeys || uniqueRowKeys}
          existingUniqueRowAggregates={
            pendingUniqueRowAggregates || uniqueRowAggregates
          }
          focusUnique={importFocusUnique}
          currentFields={[
            ...(fields || []),
            ...rows
              .filter((r) => String(r.key || '').trim())
              .map((r) => ({ key: String(r.key).trim(), label: r.label || r.key })),
          ]}
          onClose={() => {
            setImportOpen(false);
            setImportFocusUnique(false);
          }}
          onImport={handleImportFromTab}
        />
      )}
      <SummaryColumnModal
        open={summaryOpen}
        examId={examId || null}
        currentView={currentView || ''}
        pageFields={summaryPageFields}
        presetSources={canImportFromPreset ? presetSources : null}
        takenKeys={summaryTakenKeys}
        initial={summaryEditRow ? { label: summaryEditRow.label, key: summaryEditRow.key, summary: summaryEditRow.summary } : null}
        onClose={() => {
          setSummaryOpen(false);
          setSummaryEditRid(null);
        }}
        onSave={handleSummarySave}
      />
      <LookupColumnModal
        open={lookupOpen}
        initial={lookupInitial}
        onClose={() => {
          setLookupOpen(false);
          setLookupEditRid(null);
        }}
        onSave={handleLookupSave}
      />
    </div>,
    document.body
  );
};
