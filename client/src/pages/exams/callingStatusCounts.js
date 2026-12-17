import { EXAM_DATE_KEY } from '@exam-view/shared';
import { uniqueRowComposite } from './examUniqueRows';
import { summaryMatchToken } from './examSummaryFields';

/** Calling dropdown that drives Op List status tallies. */
export const CALLING_STATUS_FIELD_KEY = 'biometric_calling_status';

/** Calling designation / role column (try biometric key, then plain `designation`). */
export const CALLING_DESIGNATION_FIELD_KEYS = Object.freeze([
  'biometric_designation',
  'designation',
]);

/**
 * Default Op List number columns ← Calling status values (case-insensitive).
 * Used when `features.callingStatusCounts` is unset (first-time / legacy exams).
 * Optional `designations` limits the count (e.g. Supervisor + Going only).
 */
export const DEFAULT_CALLING_STATUS_COUNT_MAP = Object.freeze([
  {
    targetKey: 'supervisor_confirmed',
    statuses: ['Supervisor Confirmed', 'Confirmed'],
  },
  { targetKey: 'going', statuses: ['Going'] },
  { targetKey: 'reject', statuses: ['Reject', 'Rejected'] },
  {
    targetKey: 'not_connect',
    statuses: ['Not Connect', 'Not Connected', 'Not connected'],
  },
  {
    targetKey: 'calling_pending',
    statuses: ['Calling Pending', 'Pending'],
    includeBlank: true,
  },
]);

const cleanList = (values) =>
  [...new Set((Array.isArray(values) ? values : []).map((s) => String(s ?? '').trim()).filter(Boolean))];

const cleanStatuses = cleanList;

/** Normalize one saved / drafted Calling→Op List count rule. */
export const normalizeCallingStatusCountRule = (raw = {}) => {
  if (!raw || typeof raw !== 'object') return null;
  const targetKey = String(raw.targetKey || '').trim();
  if (!targetKey) return null;
  const statuses = cleanStatuses(raw.statuses);
  const designations = cleanList(raw.designations);
  const includeBlank = Boolean(raw.includeBlank);
  if (!statuses.length && !includeBlank) return null;
  return {
    targetKey,
    statuses,
    ...(designations.length ? { designations } : {}),
    ...(includeBlank ? { includeBlank: true } : {}),
  };
};

/**
 * Normalize `features.callingStatusCounts`.
 * - `undefined` / null → null (caller may fall back to defaults)
 * - `[]` → [] (explicitly disabled)
 * - array → cleaned rules (dedupe by targetKey, last wins)
 */
export const normalizeCallingStatusCounts = (raw) => {
  if (raw == null) return null;
  if (!Array.isArray(raw)) return null;
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const rule = normalizeCallingStatusCountRule(item);
    if (!rule) continue;
    if (seen.has(rule.targetKey)) {
      const idx = out.findIndex((r) => r.targetKey === rule.targetKey);
      if (idx >= 0) out[idx] = rule;
      continue;
    }
    seen.add(rule.targetKey);
    out.push(rule);
  }
  return out;
};

/**
 * Effective map for paint:
 * - unset features → defaults (filtered to columns that exist)
 * - saved [] → no counts
 * - saved rules → those rules (filtered to existing columns)
 */
export const resolveCallingStatusCountMap = (fields = [], savedCounts = undefined) => {
  const normalized = normalizeCallingStatusCounts(savedCounts);
  const map =
    normalized == null
      ? DEFAULT_CALLING_STATUS_COUNT_MAP.map((r) => ({ ...r, statuses: [...r.statuses] }))
      : normalized;
  const fieldKeys = new Set(
    (Array.isArray(fields) ? fields : []).map((f) => String(f?.key || '').trim()).filter(Boolean),
  );
  return map.filter((rule) => fieldKeys.has(String(rule.targetKey || '').trim()));
};

export const callingStatusCountsLabel = (savedCounts) => {
  const normalized = normalizeCallingStatusCounts(savedCounts);
  if (normalized == null) return `${DEFAULT_CALLING_STATUS_COUNT_MAP.length} Calling status counts (default)`;
  if (!normalized.length) return 'Calling status counts off';
  return `${normalized.length} Calling status count${normalized.length === 1 ? '' : 's'}`;
};

export const newCallingStatusCountRule = () => ({
  id: `csc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  targetKey: '',
  designationsText: '',
  statusesText: '',
  includeBlank: false,
});

const splitCsv = (text) =>
  String(text || '')
    .split(/[,|\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Designation dropdown choices in Calling status counts UI. */
export const CALLING_COUNT_DESIGNATION_OPTIONS = Object.freeze([
  { value: '', label: 'All' },
  { value: 'Supervisor', label: 'Supervisor' },
  { value: 'Bio Opr', label: 'Bio Opr' },
]);

/** UI draft row ↔ stored rule */
export const ruleToDraft = (rule) => {
  const designations = Array.isArray(rule.designations) ? rule.designations : [];
  // Dropdown stores a single designation (or All). Multi values still show as CSV if legacy.
  const designationsText =
    designations.length <= 1 ? String(designations[0] || '') : designations.join(', ');
  return {
    id: `csc_${rule.targetKey}_${Math.random().toString(36).slice(2, 6)}`,
    targetKey: rule.targetKey,
    designationsText,
    statusesText: (rule.statuses || []).join(', '),
    includeBlank: Boolean(rule.includeBlank),
  };
};

export const draftToRule = (draft) => {
  const rawDesig = String(draft?.designationsText || '').trim();
  const designations =
    !rawDesig || /^all$/i.test(rawDesig) ? [] : splitCsv(rawDesig);
  return normalizeCallingStatusCountRule({
    targetKey: draft?.targetKey,
    designations,
    statuses: splitCsv(draft?.statusesText),
    includeBlank: Boolean(draft?.includeBlank),
  });
};

const rowValues = (row) =>
  (row?.values && typeof row.values === 'object' ? row.values : row) || {};

const statusToken = (raw) => String(raw ?? '').trim().toLowerCase();

const callingDesignationRaw = (vals) => {
  for (const key of CALLING_DESIGNATION_FIELD_KEYS) {
    if (vals[key] != null && String(vals[key]).trim() !== '') return vals[key];
  }
  return vals.biometric_designation ?? vals.designation ?? '';
};

const resolveCountMap = (fields = [], customMap = null) => {
  // `customMap` here is already the effective list from resolveCallingStatusCountMap,
  // or a direct override array.
  if (Array.isArray(customMap)) {
    const fieldKeys = new Set(
      (Array.isArray(fields) ? fields : []).map((f) => String(f?.key || '').trim()).filter(Boolean),
    );
    return customMap
      .map((r) => normalizeCallingStatusCountRule(r))
      .filter(Boolean)
      .filter((rule) => fieldKeys.has(rule.targetKey));
  }
  return resolveCallingStatusCountMap(fields, undefined);
};

const statusMatchesRule = (statusRaw, rule) => {
  const token = statusToken(statusRaw);
  if (!token) return Boolean(rule.includeBlank);
  const wanted = (rule.statuses || []).map(statusToken).filter((s) => s !== '');
  return wanted.includes(token);
};

const designationMatchesRule = (designationRaw, rule) => {
  const wanted = (rule.designations || []).map(statusToken).filter((s) => s !== '');
  if (!wanted.length) return true; // no designation filter → all roles
  return wanted.includes(statusToken(designationRaw));
};

/**
 * Build counts keyed by Unique-import composite (e.g. state|city|vendor).
 * Optional examDateToken limits to one exam date (normalized via summaryMatchToken).
 */
export const buildCallingStatusCountIndex = ({
  callingRows = [],
  uniqueRowKeys = [],
  countMap = null,
  fields = [],
  examDateToken = '',
} = {}) => {
  const rules = resolveCountMap(fields, countMap);
  const index = new Map();
  if (!rules.length || !uniqueRowKeys?.length) return index;

  const dateWanted = String(examDateToken || '').trim();

  (Array.isArray(callingRows) ? callingRows : []).forEach((src) => {
    const vals = rowValues(src);
    if (dateWanted) {
      const rawDate = vals[EXAM_DATE_KEY] ?? vals.exam_date;
      const got = summaryMatchToken(rawDate);
      const rawLower = String(rawDate ?? '').trim().toLowerCase();
      if (got !== dateWanted && rawLower !== dateWanted.toLowerCase()) return;
    }
    const composite = uniqueRowComposite(vals, uniqueRowKeys);
    if (!composite) return;
    if (!index.has(composite)) {
      index.set(
        composite,
        Object.fromEntries(rules.map((r) => [r.targetKey, 0])),
      );
    }
    const bucket = index.get(composite);
    const status = vals[CALLING_STATUS_FIELD_KEY];
    const designation = callingDesignationRaw(vals);
    rules.forEach((rule) => {
      if (!designationMatchesRule(designation, rule)) return;
      if (statusMatchesRule(status, rule)) bucket[rule.targetKey] += 1;
    });
  });

  return index;
};

/** Paint Op List Calling-status count columns (read-only display). */
export const applyCallingStatusCountValues = (
  rows,
  {
    callingRows = [],
    uniqueRowKeys = [],
    fields = [],
    /** Saved `features.callingStatusCounts` (undefined → defaults). */
    callingStatusCounts = undefined,
    countMap = null,
    examDateToken = '',
  } = {},
) => {
  const rules = Array.isArray(countMap)
    ? resolveCountMap(fields, countMap)
    : resolveCallingStatusCountMap(fields, callingStatusCounts);
  if (!rules.length) return rows;
  const index = buildCallingStatusCountIndex({
    callingRows,
    uniqueRowKeys,
    countMap: rules,
    fields,
    examDateToken,
  });
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const vals = { ...(row.values || {}) };
    const composite = uniqueRowComposite(vals, uniqueRowKeys);
    const bucket = composite ? index.get(composite) : null;
    rules.forEach((rule) => {
      vals[rule.targetKey] = bucket ? Number(bucket[rule.targetKey]) || 0 : 0;
    });
    return { ...row, values: vals };
  });
};

export const callingStatusCountTargetKeys = (fields = [], savedCounts = undefined) =>
  new Set(resolveCallingStatusCountMap(fields, savedCounts).map((r) => r.targetKey));
