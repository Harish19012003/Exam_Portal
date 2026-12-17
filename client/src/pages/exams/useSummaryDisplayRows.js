import { useMemo } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { DEFAULT_EXAM_VIEW, EXAM_DAY_VIEW } from '@exam-view/shared';
import { queryKeys } from '../../api/queryKeys';
import { examRowsFiltersSig, getExamTable, listExamRows } from './examTableApi';
import { expandCenterRowsToExamDay } from './examDayExpand';
import { applySummaryDisplayValues, isSummaryField } from './examSummaryFields';

const asRows = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.rows)) return data.rows;
  return [];
};

const rowValues = (row) => ({
  ...(row?.rawValues && typeof row.rawValues === 'object' ? row.rawValues : {}),
  ...(row?.values && typeof row.values === 'object' ? row.values : {}),
});

/** Prefer filtering source by the most selective identity key present on this page. */
const buildSummarySourceFilters = (rows, matchKeys) => {
  const keys = (Array.isArray(matchKeys) ? matchKeys : []).map(String).filter(Boolean);
  if (!keys.length) return null;
  const byKey = Object.fromEntries(keys.map((k) => [k, new Set()]));
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const vals = rowValues(row);
    keys.forEach((k) => {
      const raw = vals[k];
      if (raw == null || raw === '') return;
      byKey[k].add(String(raw).trim());
    });
    // Exam Day also carries the stable date id — include it so Calling rows
    // that stored id (not title) still fall inside the Mongo `in` filter.
    if (keys.includes('exam_date') && row?.__examDayDateId) {
      byKey.exam_date.add(String(row.__examDayDateId).trim());
    }
  });
  // Prefer center/client codes for Mongo `in` — exam_date titles vs ISO often differ,
  // so date matching stays client-side via summaryMatchToken after the fetch.
  const prefer = [
    'center_code',
    'client_code',
    ...keys.filter((k) => k !== 'exam_date' && k !== 'center_code' && k !== 'client_code'),
  ];
  // Keep GET `filters=` under typical header/URL limits (CSR can have 3k+ codes).
  const MAX_IN = 80;
  for (const key of prefer) {
    const set = byKey[key];
    if (!set || !set.size) continue;
    if (set.size > MAX_IN) return null;
    return { [key]: { op: 'in', value: [...set] } };
  }
  return null;
};

/**
 * Paint read-only summary columns.
 * Source rows are the live set when this page already has them, otherwise rows
 * for that page scoped to the match values on the current screen (not a blind
 * first-500 sample — Calling can be tens of thousands of rows).
 */
export const useSummaryDisplayRows = (rows, fields, { examId, liveRowsByView = {} } = {}) => {
  const summaryFields = useMemo(() => (fields || []).filter(isSummaryField), [fields]);
  const sourceViews = useMemo(
    () => [...new Set(summaryFields.map((f) => String(f.summary?.sourceView || '').trim()).filter(Boolean))],
    [summaryFields],
  );
  const matchKeys = useMemo(() => {
    const keys = new Set();
    summaryFields.forEach((f) => {
      (f.summary?.matchKeys || []).forEach((k) => {
        const key = String(k || '').trim();
        if (key) keys.add(key);
      });
    });
    return [...keys];
  }, [summaryFields]);

  const live = liveRowsByView || {};
  const liveViewsKey = Object.keys(live).sort().join('|');
  const fetchViews = useMemo(
    () => sourceViews.filter((view) => view !== EXAM_DAY_VIEW && !Array.isArray(live[view])),
    // liveViewsKey tracks which views already have a full row set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sourceViews, liveViewsKey],
  );
  const needsExamDay = sourceViews.includes(EXAM_DAY_VIEW) && !Array.isArray(live[EXAM_DAY_VIEW]);
  const hasLiveCenter = Array.isArray(live[DEFAULT_EXAM_VIEW]);

  const sourceFilters = useMemo(
    () => buildSummarySourceFilters(rows, matchKeys),
    [rows, matchKeys],
  );
  const filtersSig = examRowsFiltersSig(sourceFilters);
  // Scoped by page identity — high enough for multi-slot Calling per center.
  const SUMMARY_ROW_CAP = 5000;

  const fetched = useQueries({
    queries: fetchViews.map((view) => ({
      queryKey: queryKeys.exams.rows(
        examId,
        1,
        SUMMARY_ROW_CAP,
        '',
        filtersSig,
        false,
        view,
        view,
      ),
      queryFn: () =>
        listExamRows(examId, {
          page: 1,
          limit: SUMMARY_ROW_CAP,
          view,
          slimForView: view,
          ...(sourceFilters ? { filters: sourceFilters } : {}),
        }),
      enabled: Boolean(examId) && summaryFields.length > 0 && Boolean(filtersSig || !matchKeys.length),
    })),
  });

  const centerRowsQuery = useQuery({
    queryKey: queryKeys.exams.rows(
      examId,
      1,
      SUMMARY_ROW_CAP,
      '',
      filtersSig,
      false,
      DEFAULT_EXAM_VIEW,
      EXAM_DAY_VIEW,
    ),
    queryFn: () =>
      listExamRows(examId, {
        page: 1,
        limit: SUMMARY_ROW_CAP,
        view: DEFAULT_EXAM_VIEW,
        slimForView: EXAM_DAY_VIEW,
        ...(sourceFilters ? { filters: sourceFilters } : {}),
      }),
    enabled: Boolean(examId) && needsExamDay && !hasLiveCenter,
  });
  const centerConfigQuery = useQuery({
    queryKey: queryKeys.exams.table(examId, DEFAULT_EXAM_VIEW),
    queryFn: () => getExamTable(examId, DEFAULT_EXAM_VIEW),
    enabled: Boolean(examId) && needsExamDay,
  });
  const examDayConfigQuery = useQuery({
    queryKey: queryKeys.exams.table(examId, EXAM_DAY_VIEW),
    queryFn: () => getExamTable(examId, EXAM_DAY_VIEW),
    enabled: Boolean(examId) && needsExamDay,
  });

  const fetchedStamp = fetched.map((q) => q.dataUpdatedAt || 0).join(',');
  const fetchedByView = useMemo(() => {
    const map = {};
    fetchViews.forEach((view, i) => {
      map[view] = asRows(fetched[i]?.data);
    });
    return map;
    // fetchedStamp is the data revision; `fetched` is a new array every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchViews, fetchedStamp]);

  const examDayRows = useMemo(() => {
    if (!needsExamDay) return [];
    const centerRows = hasLiveCenter ? live[DEFAULT_EXAM_VIEW] : asRows(centerRowsQuery.data);
    const { rows: expanded } = expandCenterRowsToExamDay({
      centerRows,
      dateShiftsConfig: centerConfigQuery.data?.features?.dateShifts,
      targetFields: examDayConfigQuery.data?.fields || [],
    });
    return expanded;
  }, [
    needsExamDay,
    hasLiveCenter,
    live,
    centerRowsQuery.data,
    centerConfigQuery.data,
    examDayConfigQuery.data,
  ]);

  return useMemo(() => {
    if (!summaryFields.length) return rows;
    const sourceRowsByView = { ...fetchedByView };
    Object.entries(live).forEach(([view, list]) => {
      if (Array.isArray(list)) sourceRowsByView[view] = list;
    });
    if (needsExamDay) sourceRowsByView[EXAM_DAY_VIEW] = examDayRows;
    return applySummaryDisplayValues(rows, fields, sourceRowsByView);
  }, [rows, fields, summaryFields, fetchedByView, live, needsExamDay, examDayRows]);
};
