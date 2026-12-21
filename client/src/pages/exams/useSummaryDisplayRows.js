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

/** Server list pages are capped at 500; summary lookups must page through that cap. */
const SOURCE_PAGE_LIMIT = 500;
const SOURCE_PAGE_GUARD = 40;
/** Keep each GET `filters=` under typical URL limits; extra codes go in the next chunk. */
const MAX_IN = 80;

/**
 * Prefer filtering source by the most selective identity key present on this page.
 * Returns one filter object per `in` chunk (never `null` just because the page is large).
 */
const buildSummarySourceFilterChunks = (rows, matchKeys) => {
  const keys = (Array.isArray(matchKeys) ? matchKeys : []).map(String).filter(Boolean);
  if (!keys.length) return [];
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
  for (const key of prefer) {
    const set = byKey[key];
    if (!set || !set.size) continue;
    const values = [...set];
    const chunks = [];
    for (let i = 0; i < values.length; i += MAX_IN) {
      chunks.push({ [key]: { op: 'in', value: values.slice(i, i + MAX_IN) } });
    }
    return chunks;
  }
  return [];
};

const chunkFiltersSig = (chunks) =>
  (Array.isArray(chunks) ? chunks : [])
    .map((filters) => examRowsFiltersSig(filters))
    .filter(Boolean)
    .join('||');

const mergeRowsById = (batches) => {
  const seen = new Set();
  const out = [];
  (batches || []).forEach((list) => {
    (list || []).forEach((row) => {
      const id = String(row?.id || row?.rowId || '');
      if (id) {
        if (seen.has(id)) return;
        seen.add(id);
      }
      out.push(row);
    });
  });
  return out;
};

/** Page through a filtered source view until every matching row is collected. */
const listAllFilteredSourceRows = async (examId, view, filters, slimForView = view) => {
  const rows = [];
  let page = 1;
  let totalPages = 1;
  do {
    const res = await listExamRows(examId, {
      page,
      limit: SOURCE_PAGE_LIMIT,
      view,
      slimForView,
      ...(filters ? { filters } : {}),
    });
    const batch = asRows(res);
    rows.push(...batch);
    const reportedPages = Number(res?.totalPages);
    if (Number.isFinite(reportedPages) && reportedPages > 0) {
      totalPages = reportedPages;
    } else if (Number(res?.total) > 0) {
      totalPages = Math.max(1, Math.ceil(Number(res.total) / SOURCE_PAGE_LIMIT));
    } else {
      totalPages = batch.length >= SOURCE_PAGE_LIMIT ? page + 1 : page;
    }
    if (!batch.length) break;
    page += 1;
  } while (page <= totalPages && page <= SOURCE_PAGE_GUARD);
  return rows;
};

/** Fetch every source row for the current page's match keys (chunked + paginated). */
const listSummarySourceRows = async (examId, view, filterChunks, slimForView = view) => {
  const chunks = Array.isArray(filterChunks) ? filterChunks : [];
  if (!chunks.length) {
    return { rows: await listAllFilteredSourceRows(examId, view, null, slimForView) };
  }
  const batches = [];
  for (const filters of chunks) {
    batches.push(await listAllFilteredSourceRows(examId, view, filters, slimForView));
  }
  return { rows: mergeRowsById(batches) };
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

  const sourceFilterChunks = useMemo(
    () => buildSummarySourceFilterChunks(rows, matchKeys),
    [rows, matchKeys],
  );
  const filtersSig = chunkFiltersSig(sourceFilterChunks);
  const canFetchScoped = Boolean(filtersSig) || !matchKeys.length;

  const fetched = useQueries({
    queries: fetchViews.map((view) => ({
      queryKey: queryKeys.exams.rows(
        examId,
        1,
        SOURCE_PAGE_LIMIT,
        '',
        filtersSig,
        false,
        view,
        view,
      ),
      queryFn: () => listSummarySourceRows(examId, view, sourceFilterChunks, view),
      enabled: Boolean(examId) && summaryFields.length > 0 && canFetchScoped,
    })),
  });

  const centerRowsQuery = useQuery({
    queryKey: queryKeys.exams.rows(
      examId,
      1,
      SOURCE_PAGE_LIMIT,
      '',
      filtersSig,
      false,
      DEFAULT_EXAM_VIEW,
      EXAM_DAY_VIEW,
    ),
    queryFn: () =>
      listSummarySourceRows(examId, DEFAULT_EXAM_VIEW, sourceFilterChunks, EXAM_DAY_VIEW),
    enabled: Boolean(examId) && needsExamDay && !hasLiveCenter && canFetchScoped,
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
