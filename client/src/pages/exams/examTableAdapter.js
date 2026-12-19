import {
  CENTER_CODE_KEY,
  EXAM_DAY_STATUS_OPTIONS,
  isAadhaarNumberField,
  isSharedImportedField,
} from '@exam-view/shared';
import { isCombinedField } from './examCombinedFields';
import { isSummaryField } from './examSummaryFields';
import {
  dateShiftHiddenKeySet,
  isAllDayDateShiftField,
  isDateShiftField,
  isSummaryDateShiftField,
  resolveDateShiftFieldAccent,
  resolveDateShiftWidthForField,
} from './dateShiftsConfig';
import { getEffectiveDataType, resolveFieldOptions, resolvePhoneValidation } from './examFieldTypes';
import {
  isTableSourceField,
  isUserTagsField,
  resolveColumnsForLookupField,
  syncFieldsForLookupField,
} from './tableLookupApi';

/** Map builder field types onto DynamicTable DataType */
const toTableDataType = (field) => {
  const t = getEffectiveDataType(field);
  if (t === 'code' || t === 'mono' || t === 'sequence' || t === 'aadhaar') return 'text';
  if (t === 'smartPick') return 'dropdown';
  if (t === 'dot') return 'boolean';
  if (t === 'linked' || t === 'fromExam' || t === 'combined' || t === 'summary' || t === 'lookup') {
    return 'text';
  }
  return t || 'text';
};

const toIsoDateTime = (value) => {
  if (value == null || value === '') return '';
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return String(value);
  return d.toISOString();
};

const auditCol = (key, label, dataType, order, width = 160) => ({
  key,
  label,
  dataType,
  order,
  visible: false,
  pinned: null,
  width,
  editable: false,
  required: false,
  filterable: true,
  sortable: true,
});

/** System audit columns on the exams table (hidden by default; toggle in column visibility) */
export const EXAM_AUDIT_COLUMNS = [
  auditCol('__created_by', 'Created by', 'text', 8998, 160),
  auditCol('__updated_by', 'Modify by', 'text', 8999, 160),
  auditCol('created_at', 'Created at', 'datetime', 9001, 170),
  auditCol('updated_at', 'Updated at', 'datetime', 9002, 170),
];

/** Builder field keys that should show the resolved creator / modifier */
const CREATED_BY_KEYS = new Set(['created_by', 'createdby', 'created_by_user']);
const MODIFY_BY_KEYS = new Set([
  'modify_by',
  'modified_by',
  'updated_by',
  'modifyby',
  'modifiedby',
]);

/** DynamicTable columns for field-builder defs only (no audit columns); shared by exams and vendors */
export const buildFieldColumns = (fields = [], { dateShifts = null, centerInfoPopupActive = false } = {}) => {
  const hiddenDateShiftKeys = dateShiftHiddenKeySet(dateShifts);
  return (fields || []).map((field, index) => {
    const userTagsField = isUserTagsField(field);
    // User-tag assignees follow the field type only: Dropdown/Status = one person;
    // Multiselect/Tags = many. Ignore stale allowMultiple (older saves forced multi).
    const userTagsMultiple =
      userTagsField && (field.dataType === 'multiselect' || field.dataType === 'tags');
    const dataType = userTagsField
      ? userTagsMultiple
        ? 'multiselect'
        : 'dropdown'
      : toTableDataType(field);
    const isAuto =
      (field.autoFill && field.autoFill !== 'none') || field.dataType === 'sequence';
    const isShiftStatus = String(field.examDayImportRole || '') === 'shiftStatus';
    const options = userTagsField
      ? []
      : isShiftStatus
        ? [...EXAM_DAY_STATUS_OPTIONS]
        : resolveFieldOptions(field);
    const accentColor = resolveDateShiftFieldAccent(field, dateShifts);
    const dateShiftCol = isDateShiftField(field);
    return {
      key: field.key,
      label: field.label || field.key,
      dataType,
      order: field.order ?? index + 1,
      // Chip-off date×shift keys start hidden; other fields stay visible.
      visible: !(dateShiftCol && hiddenDateShiftKeys.has(field.key)),
      pinned: null,
      // Date×shift: always resolve from features.dateShifts template (per-shift / allDay / summary).
      width: dateShiftCol
        ? resolveDateShiftWidthForField(field, dateShifts)
        : dataType === 'date' || dataType === 'datetime'
          ? 150
          : isSummaryField(field)
            ? 260
            : 180,
      ...(dateShiftCol
        ? {
            dateShiftTemplate: true,
            // Keep key recognizable even if dateShift meta was stripped.
            dateShiftKind:
              field?.dateShift?.kind ||
              (isAllDayDateShiftField(field)
                ? 'allDay'
                : isSummaryDateShiftField(field)
                  ? 'summary'
                  : 'shift'),
          }
        : {}),
      // Linked / fromExam / combined / shared-from-another-tab values are display-only here.
      // Exam Day status + First/Last T. are derived from Reached (not user-edited).
      editable:
        !isAuto &&
        dataType !== 'formula' &&
        dataType !== 'composite' &&
        field.dataType !== 'linked' &&
        field.dataType !== 'fromExam' &&
        field.dataType !== 'lookup' &&
        !isCombinedField(field) &&
        !isSummaryField(field) &&
        !isSharedImportedField(field) &&
        String(field.examDayImportRole || '') !== 'shiftStatus' &&
        String(field.examDayImportRole || '') !== 'shiftFirstT' &&
        String(field.examDayImportRole || '') !== 'shiftLastT',
      sharedFromView: isSharedImportedField(field) || isCombinedField(field) ? field.sharedFromView : undefined,
      sharedFromLabel:
        isSharedImportedField(field) || isCombinedField(field)
          ? field.sharedFromLabel || undefined
          : undefined,
      lookupFrom: field.dataType === 'lookup' && field.lookupFrom ? field.lookupFrom : undefined,
      combined: isCombinedField(field) ? field.combine : undefined,
      lookup: isTableSourceField(field)
        ? {
            table: field.tableSource.table,
            column: field.tableSource.column,
            detailColumn: field.tableSource.detailColumn,
            resolveColumns: resolveColumnsForLookupField(fields, field),
            syncFields: syncFieldsForLookupField(fields, field),
          }
        : undefined,
      userTags: userTagsField
        ? {
            tagIds: (field.userTagIds || []).map(String),
            multiple: Boolean(userTagsMultiple),
          }
        : undefined,
      required: Boolean(field.required) && !isAuto,
      filterable: true,
      sortable: true,
      filterAsList: Boolean(field.filterAsList),
      options: options.length ? options : undefined,
      formula: field.formula,
      resultType: dataType === 'formula' ? field.resultType || 'text' : undefined,
      phoneValidation: field.phoneValidation
        ? {
            ...field.phoneValidation,
            ...resolvePhoneValidation(field),
          }
        : undefined,
      ...(isAadhaarNumberField(field)
        ? { aadhaarInput: true, maxLength: 12 }
        : {}),
      // All day / Summary accent from field.color or features.dateShifts.
      ...(accentColor ? { accentColor } : {}),
      ...(centerInfoPopupActive && field.key === CENTER_CODE_KEY ? { openCenterInfo: true } : {}),
    };
  });
};

const isAuditLikeKey = (key) => {
  const k = String(key || '').trim().toLowerCase();
  return (
    CREATED_BY_KEYS.has(k) ||
    MODIFY_BY_KEYS.has(k) ||
    k === 'created_at' ||
    k === 'updated_at' ||
    k === 'modified_at' ||
    k === '__created_by' ||
    k === '__updated_by'
  );
};

/** Build exam DynamicTable columns: builder fields plus the audit columns (always last). */
export const buildExamTableColumns = (fields = [], options = {}) => {
  const dynamic = buildFieldColumns(fields, options);
  const fieldByKey = new Map((fields || []).map((f) => [String(f?.key || ''), f]));
  const body = [];
  const timestamps = [];
  const auditFromBuilder = [];
  dynamic.forEach((c) => {
    if (isAuditLikeKey(c.key)) {
      // Always lock builder audit-like fields so table chrome can gray them.
      auditFromBuilder.push({ ...c, editable: false });
      return;
    }
    const src = fieldByKey.get(String(c.key || ''));
    const isTs =
      String(src?.examDayImportRole || '') === 'shiftFirstT' ||
      String(src?.examDayImportRole || '') === 'shiftLastT' ||
      /_first_t$/i.test(String(c.key || '')) ||
      /_last_t$/i.test(String(c.key || ''));
    if (isTs) timestamps.push(c);
    else body.push(c);
  });

  // Avoid duplicating if builder already defined these keys
  const keys = new Set(dynamic.map((c) => c.key));
  const lowerKeys = new Set([...keys].map((k) => String(k).toLowerCase()));
  const hasCreatedByField = [...CREATED_BY_KEYS].some((k) => lowerKeys.has(k));
  const hasModifyByField = [...MODIFY_BY_KEYS].some((k) => lowerKeys.has(k));

  const audit = EXAM_AUDIT_COLUMNS.filter((c) => {
    if (keys.has(c.key)) return false;
    if (c.key === '__created_by' && hasCreatedByField) return false;
    if (c.key === '__updated_by' && hasModifyByField) return false;
    return true;
  });
  // First/Last T. stay together at the end of data columns, just before audit.
  return [...body, ...timestamps, ...auditFromBuilder, ...audit];
};

const resolveActorLabel = (label, email, fallback) =>
  label || email || fallback || '';

/** Build DynamicTable rows from SQL exam records */
export const buildExamTableRows = (exams = []) =>
  (exams || []).map((exam) => {
    const values =
      exam.values && typeof exam.values === 'object' ? { ...exam.values } : {};

    const createdLabel = resolveActorLabel(
      exam.createdByLabel,
      exam.createdByEmail,
      '',
    );
    const updatedLabel = resolveActorLabel(
      exam.updatedByLabel,
      exam.updatedByEmail,
      createdLabel,
    );

    values.created_at = toIsoDateTime(exam.createdAt ?? values.created_at);
    values.updated_at = toIsoDateTime(exam.updatedAt ?? values.updated_at);
    values.__created_by = createdLabel;
    values.__updated_by = updatedLabel;

    // Always resolve builder Created by / Modify by keys from SQL user join
    Object.keys(values).forEach((key) => {
      const lower = String(key).toLowerCase();
      if (CREATED_BY_KEYS.has(lower)) values[key] = createdLabel;
      if (MODIFY_BY_KEYS.has(lower)) values[key] = updatedLabel;
    });
    CREATED_BY_KEYS.forEach((k) => {
      if (!(k in values)) values[k] = createdLabel;
    });
    MODIFY_BY_KEYS.forEach((k) => {
      if (!(k in values)) values[k] = updatedLabel;
    });

    const uniqueMemberIds = Array.isArray(exam.uniqueMemberIds)
      ? exam.uniqueMemberIds.map(String).filter(Boolean)
      : undefined;

    return {
      rowId: exam.id,
      id: exam.id,
      version: 1,
      values,
      ...(uniqueMemberIds?.length ? { uniqueMemberIds } : {}),
    };
  });
