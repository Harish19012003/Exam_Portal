import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import {
  isExamViewKey,
  isLookupField,
  isSharedImportedField,
  normalizeLookupFrom,
} from '@exam-view/shared';
import { queryKeys } from '../api/queryKeys';
import { examRowsFiltersSig, listExamRows } from './exams/examTableApi';
import { applyCombinedDisplayValues, isCombinedField } from './exams/examCombinedFields';
import { isSummaryField, normalizeSummaryConfig, summaryMatchToken } from './exams/examSummaryFields';
import { useSummaryDisplayRows } from './exams/useSummaryDisplayRows';

const JOIN_KEYS = ['center_code', 'client_code', 'exam_date', 'exam_shift'];
/** Avoid HTTP 431 — do not put thousands of codes into GET `filters`. */
const MAX_IN_FILTER = 80;

const rowValues = (row) => ({
  ...(row?.rawValues && typeof row.rawValues === 'object' ? row.rawValues : {}),
  ...(row?.values && typeof row.values === 'object' ? row.values : {}),
  ...(row && typeof row === 'object' && !row.values ? row : {}),
});

const cell = (vals, key) => {
  if (!vals || !key) return '';
  if (vals[key] != null && String(vals[key]).trim() !== '') return vals[key];
  const lower = String(key).toLowerCase();
  for (const [k, v] of Object.entries(vals)) {
    if (String(k).toLowerCase() === lower && v != null && String(v).trim() !== '') return v;
  }
  return '';
};

const tokenPart = (key, raw) => {
  const t = summaryMatchToken(raw);
  if (t) return t;
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (key === 'center_code' || key === 'client_code') return s.toLowerCase();
  return s.toLowerCase();
};

const joinToken = (vals, keys = JOIN_KEYS) => {
  const parts = [];
  for (const key of keys) {
    const part = tokenPart(key, cell(vals, key));
    if (part) parts.push(`${key}:${part}`);
  }
  return parts.join('|');
};

const slimCenterToken = (vals) => {
  const c = tokenPart('center_code', cell(vals, 'center_code'));
  return c ? `center_code:${c}` : '';
};

const buildSourceFilters = (rows) => {
  const codes = new Set();
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const vals = rowValues(row);
    const c = String(cell(vals, 'center_code') || '').trim();
    if (c) codes.add(c);
  });
  if (!codes.size || codes.size > MAX_IN_FILTER) return null;
  return { center_code: { op: 'in', value: [...codes] } };
};

const indexSourceRows = (sourceRows) => {
  const full = new Map();
  const slim = new Map();
  (Array.isArray(sourceRows) ? sourceRows : []).forEach((src) => {
    const vals = rowValues(src);
    const fullKey = joinToken(vals);
    const slimKey = slimCenterToken(vals);
    if (fullKey && !full.has(fullKey)) full.set(fullKey, vals);
    if (slimKey && !slim.has(slimKey)) slim.set(slimKey, vals);
  });
  return { full, slim };
};

const findSourceVals = (localVals, index) => {
  // Prefer center-code-only — CSR has exam date/shift that BCL Center list rows often lack.
  const slimKey = slimCenterToken(localVals);
  if (slimKey && index.slim.has(slimKey)) return index.slim.get(slimKey);
  const fullKey = joinToken(localVals);
  if (fullKey && index.full.has(fullKey)) return index.full.get(fullKey);
  return null;
};

/**
 * Fill sharedFromView exam columns (and exam Lookup columns) from live Bio exam tables.
 * Combined + Summary paint afterward.
 */
export const applySharedExamImportValues = (rows, fields, sourceRowsByView = {}) => {
  const list = Array.isArray(fields) ? fields : [];
  const shared = list.filter(
    (f) => isSharedImportedField(f) && isExamViewKey(f.sharedFromView) && f?.key,
  );
  const lookups = list
    .map((f) => ({ field: f, cfg: normalizeLookupFrom(f?.lookupFrom) }))
    .filter(({ field, cfg }) => cfg && isLookupField({ ...field, lookupFrom: cfg }) && isExamViewKey(cfg.view));

  if (!shared.length && !lookups.length) return rows;

  const indexes = new Map();
  const ensure = (view) => {
    if (!indexes.has(view)) indexes.set(view, indexSourceRows(sourceRowsByView[view] || []));
    return indexes.get(view);
  };

  return (Array.isArray(rows) ? rows : []).map((row) => {
    const rawBase = row.rawValues || row.values || {};
    const values = { ...(row.values || {}) };
    const local = { ...rawBase, ...values };

    shared.forEach((f) => {
      const view = String(f.sharedFromView || '').trim();
      const hit = findSourceVals(local, ensure(view));
      if (!hit) return;
      // Combined columns: copy part keys from BCL (center_name + center_address), not the combined key.
      if (isCombinedField(f)) {
        (f.combine?.keys || []).forEach((partKey) => {
          const part = cell(hit, partKey);
          if (part === '' || part == null) return;
          values[partKey] = part;
        });
        return;
      }
      const next = cell(hit, f.key);
      if (next === '' || next == null) return;
      values[f.key] = next;
    });

    lookups.forEach(({ field, cfg }) => {
      const hit = findSourceVals(local, ensure(cfg.view));
      if (!hit) {
        values[field.key] = '';
        return;
      }
      const next = cell(hit, cfg.column);
      values[field.key] = next == null ? '' : next;
    });

    return { ...row, values, rawValues: rawBase };
  });
};

/**
 * Center-CSR-Matching display pipeline: join Bio exam tabs → combined → summary.
 */
export const useCenterCsrDisplayRows = (rows, fields, { examId } = {}) => {
  const examViews = useMemo(() => {
    const views = new Set();
    (Array.isArray(fields) ? fields : []).forEach((f) => {
      if (isSharedImportedField(f) && isExamViewKey(f.sharedFromView)) {
        views.add(String(f.sharedFromView).trim());
      }
      const cfg = normalizeLookupFrom(f?.lookupFrom);
      if (cfg && isLookupField({ ...f, lookupFrom: cfg }) && isExamViewKey(cfg.view)) {
        views.add(cfg.view);
      }
      if (isSummaryField(f)) {
        const summary = normalizeSummaryConfig(f.summary);
        if (summary?.sourceView && isExamViewKey(summary.sourceView)) {
          views.add(summary.sourceView);
        }
      }
    });
    return [...views];
  }, [fields]);

  const sourceFilters = useMemo(() => buildSourceFilters(rows), [rows]);
  const filtersSig = examRowsFiltersSig(sourceFilters);

  const fetched = useQueries({
    queries: examViews.map((view) => ({
      queryKey: queryKeys.exams.rows(
        examId,
        1,
        0,
        '',
        filtersSig,
        true,
        view,
        view,
      ),
      queryFn: () =>
        listExamRows(examId, {
          all: true,
          view,
          slimForView: view,
          ...(sourceFilters ? { filters: sourceFilters } : {}),
        }),
      enabled: Boolean(examId) && examViews.length > 0,
    })),
  });

  const fetchedStamp = fetched.map((q) => q.dataUpdatedAt || 0).join(',');
  const sourceRowsByView = useMemo(() => {
    const map = {};
    examViews.forEach((view, i) => {
      const data = fetched[i]?.data;
      map[view] = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : [];
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examViews, fetchedStamp]);

  const withShared = useMemo(
    () => applySharedExamImportValues(rows, fields, sourceRowsByView),
    [rows, fields, sourceRowsByView],
  );

  const withCombined = useMemo(
    () => applyCombinedDisplayValues(withShared, fields),
    [withShared, fields],
  );

  // Pass fetched sources as live so summary does not re-GET with a huge filters= payload.
  return useSummaryDisplayRows(withCombined, fields, {
    examId,
    liveRowsByView: sourceRowsByView,
  });
};
