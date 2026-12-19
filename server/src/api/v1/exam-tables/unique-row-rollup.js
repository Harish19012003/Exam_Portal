/**
 * Server-side Unique-import rollup (Op/Guard List, Bio Address, …).
 * Mirrors client examUniqueRows.js group + count/sum/where, then caller pages.
 */
import { rowMatchesQuery } from './rowFilterMatch.js';

const DATE_SHIFT_ALL_DAY_KEY = 'ds_allday';
const FOCUS_TOTAL_CENTER_COLUMN_KEY = 'date_total_center';
const FOCUS_MAX_ALL_DAY_COLUMN_KEY = 'date_max_all_day';

const WHERE_OP_SET = new Set(['eq', 'neq', 'filled', 'empty']);
const YES_VALUES = new Set(['yes', 'y', 'true', '1']);
const NO_VALUES = new Set(['no', 'n', 'false', '0']);

export const normalizeUniqueRowKeys = (keys) =>
  Array.from(
    new Set(
      (Array.isArray(keys) ? keys : [])
        .map((k) => String(k || '').trim())
        .filter(Boolean),
    ),
  );

/** Default Final Mock formula when Op List Where uses final_mock without a snapshot. */
const DEFAULT_FINAL_MOCK_FORMULA =
  'IF({mock_attendance}=="Yes","Yes",IF({mock_report}=="Yes","Yes",""))';

const normalizeWhereClause = (raw = {}) => {
  const whereKey = String(raw.whereKey || '').trim();
  if (!whereKey) return null;
  const whereOp = WHERE_OP_SET.has(String(raw.whereOp || '').trim().toLowerCase())
    ? String(raw.whereOp).trim().toLowerCase()
    : 'eq';
  const whereValue = String(raw.whereValue ?? '').trim();
  if ((whereOp === 'eq' || whereOp === 'neq') && !whereValue) return null;
  let whereFormula = String(raw.whereFormula || '').trim();
  if (!whereFormula && (whereKey === 'final_mock' || /final_?mock/i.test(whereKey))) {
    whereFormula = DEFAULT_FINAL_MOCK_FORMULA;
  }
  return whereFormula
    ? { whereKey, whereOp, whereValue, whereFormula }
    : { whereKey, whereOp, whereValue };
};

export const normalizeUniqueRowAggregates = (rules) => {
  if (!Array.isArray(rules)) return [];
  const out = [];
  const seenTargets = new Set();
  for (const raw of rules) {
    if (!raw || typeof raw !== 'object') continue;
    const targetKey = String(raw.targetKey || '').trim();
    const op = String(raw.op || '').trim().toLowerCase();
    if (!targetKey || (op !== 'count' && op !== 'sum')) continue;
    if (seenTargets.has(targetKey)) continue;
    const sourceKey = String(raw.sourceKey || '').trim();
    if (op === 'sum' && !sourceKey) continue;
    seenTargets.add(targetKey);
    const where = normalizeWhereClause(raw);
    const base = op === 'sum' ? { targetKey, op, sourceKey } : { targetKey, op };
    out.push(where ? { ...base, ...where } : base);
  }
  return out;
};

export const uniqueRowComposite = (values, keys) => {
  const keyList = normalizeUniqueRowKeys(keys);
  if (!keyList.length) return '';
  const bag = values && typeof values === 'object' ? values : {};
  const parts = keyList.map((k) => String(bag[k] ?? '').trim().toLowerCase());
  // Empty Vendor is still a valid part; only reject when every Unique key is blank.
  if (!parts.some(Boolean)) return '';
  return parts.join('\0');
};

const rowValues = (row) => (row?.values && typeof row.values === 'object' ? row.values : row) || {};

const normalizeCompareToken = (value) => {
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value === 1) return 'yes';
    if (value === 0) return 'no';
  }
  return String(value ?? '')
    .trim()
    .toLowerCase();
};

const valuesEqualLoose = (leftRaw, rightRaw) => {
  const left = normalizeCompareToken(leftRaw);
  const right = normalizeCompareToken(rightRaw);
  if (left === right) return true;
  if (YES_VALUES.has(left) && YES_VALUES.has(right)) return true;
  if (NO_VALUES.has(left) && NO_VALUES.has(right)) return true;
  return false;
};

const toFiniteNumber = (value) => {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const n = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
};

/** Minimal formula eval for Where clauses (same idea as client evaluateFormulaHelper). */
const evalSimpleFormula = (formula, bag = {}) => {
  let expr = String(formula || '');
  if (!expr.trim()) return undefined;
  expr = expr.replace(/\b(\d+(?:\.\d+)?)(h|m|d)\b/gi, (_m, val, unit) => {
    const n = Number(val);
    const l = String(unit).toLowerCase();
    if (l === 'h') return `(${n}/24)`;
    if (l === 'm') return `(${n}/1440)`;
    return `(${n})`;
  });
  expr = expr.replace(/\{([a-zA-Z0-9_]+)\}/g, (_m, key) => {
    const raw = bag[key];
    if (typeof raw === 'string') return JSON.stringify(raw);
    if (typeof raw === 'boolean') return String(raw);
    if (raw == null || raw === '') return '0';
    const n = Number(raw);
    return Number.isFinite(n) ? String(n) : JSON.stringify(String(raw));
  });
  expr = expr.replace(/TODAY\(\)/gi, String(Math.floor(Date.now() / 86400000)));
  // Spreadsheet IF/AND/OR → JS helpers (lowercase `if` is a reserved word).
  expr = expr.replace(/\bIF\s*\(/gi, 'IF(');
  expr = expr.replace(/\bAND\s*\(/gi, 'AND(');
  expr = expr.replace(/\bOR\s*\(/gi, 'OR(');
  expr = expr.replace(/\bNOT\s*\(/gi, 'NOT(');
  try {
    // eslint-disable-next-line no-new-func
    const fn = new Function(
      'IF',
      'AND',
      'OR',
      'NOT',
      `"use strict"; return (${expr});`,
    );
    return fn(
      (cond, a, b) => (cond ? a : b),
      (...args) => args.every(Boolean),
      (...args) => args.some(Boolean),
      (v) => !v,
    );
  } catch {
    return undefined;
  }
};

const resolveAggregateWhereValue = (row, whereKey, rule = {}) => {
  const key = String(whereKey || '').trim();
  if (!key) return undefined;
  const bag = rowValues(row);
  const snapFormula = String(rule?.whereFormula || '').trim();
  if (snapFormula) {
    const computed = evalSimpleFormula(snapFormula, bag);
    if (computed !== undefined && computed !== null) return computed;
  }
  if (bag[key] !== undefined && bag[key] !== null && bag[key] !== '') return bag[key];
  if (snapFormula && (!rule?.whereOp || rule.whereOp === 'eq')) {
    const refs = [...snapFormula.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]);
    for (const ref of refs) {
      if (valuesEqualLoose(bag[ref], rule.whereValue)) return rule.whereValue;
    }
  }
  if (
    (key === 'final_mock' || /final_?mock/i.test(key)) &&
    (!rule?.whereOp || rule.whereOp === 'eq') &&
    rule?.whereValue != null &&
    String(rule.whereValue).trim() !== ''
  ) {
    for (const ref of ['mock_attendance', 'mock_report', 'final_mock']) {
      if (valuesEqualLoose(bag[ref], rule.whereValue)) return rule.whereValue;
    }
  }
  return bag[key];
};

const rowMatchesAggregateWhere = (row, rule) => {
  const whereKey = String(rule?.whereKey || '').trim();
  if (!whereKey) return true;
  const whereOp = WHERE_OP_SET.has(String(rule?.whereOp || '').trim().toLowerCase())
    ? String(rule.whereOp).trim().toLowerCase()
    : 'eq';
  const raw = resolveAggregateWhereValue(row, whereKey, rule);
  const filled =
    raw != null &&
    !(typeof raw === 'string' && !String(raw).trim()) &&
    !(Array.isArray(raw) && raw.length === 0) &&
    raw !== false;
  if (whereOp === 'filled') return filled;
  if (whereOp === 'empty') return !filled;
  const equal = valuesEqualLoose(raw, rule?.whereValue);
  if (whereOp === 'neq') return !equal;
  return equal;
};

const isAllDaySumSource = (sourceKey, fields = []) => {
  if (sourceKey === DATE_SHIFT_ALL_DAY_KEY) return true;
  const sourceField = (fields || []).find((f) => f?.key === sourceKey);
  if (!sourceField) return false;
  const key = String(sourceField.key || '');
  const label = String(sourceField.label || '');
  return /allday/i.test(key) || /\ball\s*day\b/i.test(label);
};

const isMaxAllDayResultField = (field) => {
  if (!field?.key) return false;
  const key = String(field.key);
  const label = String(field.label || '');
  return (
    /^(all_day_max|max_all_days?)$/i.test(key) ||
    /\bmax\s*all\s*days?\b/i.test(label) ||
    /\ball\s*day\s*max\b/i.test(label)
  );
};

const resolveAllDayFromBag = (bag) => {
  const direct = toFiniteNumber(bag?.[DATE_SHIFT_ALL_DAY_KEY] ?? bag?.ds_allday);
  if (direct != null) return direct;
  const nums = Object.keys(bag || {})
    .filter((k) => /^ds_/i.test(k) && !/allday/i.test(k))
    .map((k) => toFiniteNumber(bag[k]))
    .filter((n) => n != null);
  if (!nums.length) return null;
  return Math.max(...nums);
};

const resolveDayAggregateFromBag = (bag, dateId) => {
  const id = String(dateId || '').trim();
  if (!id) return null;
  const nums = Object.keys(bag || {})
    .filter((k) => k.includes(id) && /^ds_/i.test(k) && !/_smry$/i.test(k) && !/allday/i.test(k))
    .map((k) => toFiniteNumber(bag[k]))
    .filter((n) => n != null);
  if (!nums.length) return null;
  return Math.max(...nums);
};

const rowHasActivityOnDate = (bag, dateId) => {
  const id = String(dateId || '').trim();
  if (!id) return false;
  return Object.keys(bag || {}).some(
    (k) => k.includes(id) && /^ds_/i.test(k) && toFiniteNumber(bag[k]) != null,
  );
};

const resolveSumSourceNumber = (row, sourceKey, ctx = {}) => {
  const bag = rowValues(row);
  const fields = Array.isArray(ctx.fields) ? ctx.fields : [];
  if (isAllDaySumSource(sourceKey, fields)) {
    const computed = resolveAllDayFromBag(bag);
    if (computed != null) return computed;
  }
  return toFiniteNumber(bag[sourceKey]);
};

const rowUpdatedAt = (row) => {
  const t = row?.updatedAt || row?.values?.updated_at || row?.createdAt || row?.values?.created_at || 0;
  const n = new Date(t).getTime();
  return Number.isFinite(n) ? n : 0;
};

const pickRepresentative = (members = []) => {
  if (!members.length) return null;
  return [...members].sort((a, b) => rowUpdatedAt(b) - rowUpdatedAt(a))[0];
};

/**
 * Collapse shared center rows to one row per unique key (+ aggregate patches).
 * Each result includes `uniqueMemberIds` for sibling edits.
 */
export const rollupRowsByUniqueKeys = (rows = [], keys = [], aggregates = [], ctx = {}) => {
  const keyList = normalizeUniqueRowKeys(keys);
  const rules = normalizeUniqueRowAggregates(aggregates);
  if (!keyList.length || !Array.isArray(rows) || rows.length === 0) return rows;

  const focusDateId = String(ctx.focusDateId || '').trim();
  const fields = Array.isArray(ctx.fields) ? ctx.fields : [];

  const groups = new Map();
  for (const row of rows) {
    // Incomplete Unique keys (no State/City/Vendor) must not pile into one blank mega-row.
    const composite =
      uniqueRowComposite(rowValues(row), keyList) ||
      `__ungrouped__:${String(row.id || row.rowId || '')}`;
    let group = groups.get(composite);
    if (!group) {
      group = { members: [] };
      groups.set(composite, group);
    }
    group.members.push(row);
  }

  return Array.from(groups.values()).map(({ members }) => {
    const first = pickRepresentative(members);
    const uniqueMemberIds = members.map((m) => String(m.id || m.rowId || '')).filter(Boolean);
    if (!rules.length) {
      return { ...first, uniqueMemberIds };
    }
    const patch = {};
    for (const rule of rules) {
      const matched = members.filter((m) => rowMatchesAggregateWhere(m, rule));
      if (rule.op === 'count') {
        patch[rule.targetKey] = matched.length;
        if (focusDateId && !rule.whereKey) {
          patch[FOCUS_TOTAL_CENTER_COLUMN_KEY] = members.filter((m) =>
            rowHasActivityOnDate(rowValues(m), focusDateId),
          ).length;
        }
        continue;
      }
      if (rule.op === 'sum') {
        let overall = 0;
        for (const member of matched) {
          const n = resolveSumSourceNumber(member, rule.sourceKey, { fields });
          if (n != null) overall += n;
        }
        patch[rule.targetKey] = overall;
        if (isAllDaySumSource(rule.sourceKey, fields)) {
          for (const f of fields) {
            if (!isMaxAllDayResultField(f) || f.key === rule.targetKey) continue;
            patch[f.key] = overall;
          }
        }
        if (focusDateId && isAllDaySumSource(rule.sourceKey, fields)) {
          let focusSum = 0;
          for (const member of matched) {
            const n = resolveDayAggregateFromBag(rowValues(member), focusDateId);
            if (n != null) focusSum += n;
          }
          patch[FOCUS_MAX_ALL_DAY_COLUMN_KEY] = focusSum;
        }
      }
    }
    return {
      ...first,
      uniqueMemberIds,
      values: { ...rowValues(first), ...patch },
    };
  });
};

/** Filter + page rolled-up rows (search/filters match client Unique-import UI). */
export const pageUniqueRollupRows = (rolled = [], options = {}) => {
  const page = Math.max(1, Number(options.page) || 1);
  const limit = Math.min(500, Math.max(1, Number(options.limit) || 50));
  const filtered = (Array.isArray(rolled) ? rolled : []).filter((row) =>
    rowMatchesQuery(row?.values || {}, {
      search: options.search,
      searchKeys: options.searchKeys,
      filters: options.filters,
    }),
  );
  const total = filtered.length;
  const start = (page - 1) * limit;
  return {
    rows: filtered.slice(start, start + limit),
    total,
    page,
    limit,
    uniqueRollup: true,
  };
};
