import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../api/queryKeys';
import { listExams } from '../pages/exams/examApi';
import { examRowsFiltersSig, listExamRows, listExamRowFacets } from '../pages/exams/examTableApi';
import { fetchExamTableConfig } from '../pages/exams/examTableConfig';

/**
 * Keep previous page/search/filter results while refetching the same exam+view.
 * Do not keep data across exam or tab switches (avoids painting the wrong grid).
 * Query key: ['exams', 'rows', examId, view, ...]
 */
const keepSameViewRows = (examId, viewKey) => (previousData, previousQuery) => {
  if (previousData == null || !previousQuery?.queryKey) return undefined;
  const key = previousQuery.queryKey;
  if (key[2] !== String(examId || '')) return undefined;
  if (key[3] !== String(viewKey || 'center-list')) return undefined;
  return previousData;
};

/** Same scope rule for facets: ['exams', 'row-facets', examId, view, ...] */
const keepSameViewFacets = (examId, viewKey) => (previousData, previousQuery) => {
  if (previousData == null || !previousQuery?.queryKey) return undefined;
  const key = previousQuery.queryKey;
  if (key[2] !== String(examId || '')) return undefined;
  if (key[3] !== String(viewKey || 'center-list')) return undefined;
  return previousData;
};

export const useExamsList = (options = {}) =>
  useQuery({
    queryKey: queryKeys.exams.list(),
    queryFn: listExams,
    ...options,
  });

export const useExamTableConfig = (options = {}) =>
  useQuery({
    queryKey: queryKeys.exams.config(),
    queryFn: async () => fetchExamTableConfig(),
    ...options,
  });

/**
 * Server-paginated center rows for one exam.
 * Returns `{ rows, total, page, limit, totalPages }`.
 * `search` / `filters` are applied on the server across the full exam (not only the current page).
 */
export const useExamRows = (
  examId,
  {
    page = 1,
    limit = 100,
    search = '',
    searchKeys,
    filters,
    all = false,
    view = 'center-list',
    slimForView = '',
    focusDateId = '',
    enabled,
    ...options
  } = {},
) => {
  const q = String(search || '').trim();
  const filtersSig = examRowsFiltersSig(filters);
  const fetchAll = Boolean(all);
  const viewKey = String(view || 'center-list');
  const slimKey = String(slimForView || '').trim();
  const focusKey = String(focusDateId || '').trim();
  return useQuery({
    queryKey: queryKeys.exams.rows(
      examId,
      page,
      limit,
      q,
      filtersSig,
      fetchAll,
      viewKey,
      slimKey,
      focusKey,
    ),
    queryFn: async () => {
      const data = await listExamRows(examId, {
        page,
        limit,
        search: q,
        searchKeys,
        filters: filtersSig ? filters : undefined,
        all: fetchAll,
        view: viewKey,
        ...(slimKey ? { slimForView: slimKey } : {}),
        ...(focusKey ? { focusDateId: focusKey } : {}),
      });
      if (Array.isArray(data)) {
        return {
          rows: data,
          total: data.length,
          page: 1,
          limit: data.length,
          totalPages: 1,
        };
      }
      const rows = Array.isArray(data?.rows) ? data.rows : [];
      const total = Number(data?.total) || rows.length;
      const resolvedLimit = fetchAll ? total || rows.length : Number(data?.limit) || limit;
      const resolvedPage = fetchAll ? 1 : Number(data?.page) || page;
      return {
        rows,
        total,
        page: resolvedPage,
        limit: resolvedLimit,
        totalPages: fetchAll
          ? 1
          : Number(data?.totalPages) || Math.max(1, Math.ceil(total / resolvedLimit) || 1),
      };
    },
    enabled: enabled !== undefined ? enabled : Boolean(examId),
    placeholderData: keepSameViewRows(examId, viewKey),
    ...options,
  });
};

/**
 * Mongo facet counts for set-filter columns (full DB / search+other filters).
 * Returns `{ facets: { [fieldKey]: { [value]: count } } }`.
 */
export const useExamRowFacets = (
  examId,
  { keys = [], search = '', searchKeys, filters, view = 'center-list', enabled, ...options } = {},
) => {
  const q = String(search || '').trim();
  const filtersSig = examRowsFiltersSig(filters);
  const viewKey = String(view || 'center-list');
  const keyList = (Array.isArray(keys) ? keys : []).map(String).filter(Boolean).sort();
  const keysSig = keyList.join(',');
  return useQuery({
    queryKey: queryKeys.exams.rowFacets(examId, viewKey, keysSig, q, filtersSig),
    queryFn: async () => {
      const data = await listExamRowFacets(examId, {
        keys: keyList,
        search: q,
        searchKeys,
        filters: filtersSig ? filters : undefined,
        view: viewKey,
      });
      const facets =
        data?.facets && typeof data.facets === 'object' && !Array.isArray(data.facets)
          ? data.facets
          : {};
      return { facets };
    },
    enabled:
      enabled !== undefined
        ? enabled
        : Boolean(examId) && keyList.length > 0,
    staleTime: 30_000,
    placeholderData: keepSameViewFacets(examId, viewKey),
    ...options,
  });
};

export const useInvalidateExams = () => {
  const queryClient = useQueryClient();
  const invalidateList = useCallback(
    () => {
      // An exam edit also changes the cached single-exam copies the explore pages read.
      queryClient.invalidateQueries({ queryKey: queryKeys.exams.details() });
      return queryClient.invalidateQueries({ queryKey: queryKeys.exams.list() });
    },
    [queryClient],
  );
  const invalidateConfig = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.exams.config() }),
    [queryClient],
  );
  const invalidateRows = useCallback(
    (examId) => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.exams.all, 'row-facets', String(examId || '')],
      });
      return queryClient.invalidateQueries({
        queryKey: [...queryKeys.exams.all, 'rows', String(examId || '')],
      });
    },
    [queryClient],
  );
  const refetchList = useCallback(
    () => queryClient.refetchQueries({ queryKey: queryKeys.exams.list() }),
    [queryClient],
  );
  const setList = useCallback(
    (updater) => {
      queryClient.setQueryData(queryKeys.exams.list(), (prev) =>
        typeof updater === 'function' ? updater(prev || []) : updater,
      );
    },
    [queryClient],
  );
  /**
   * Patch every cached rows page for this exam (15 / 200 / 500 keys).
   * Cell edits used to update only the active page key — a page-size flip or
   * unique-import query then put the old values back on screen / after refresh.
   */
  const setRows = useCallback(
    (examId, updater, _pageKey = {}) => {
      const id = String(examId || '');
      queryClient.setQueriesData(
        { queryKey: [...queryKeys.exams.all, 'rows', id] },
        (prev) => {
          if (prev == null) return prev;
          const base =
            prev && !Array.isArray(prev)
              ? prev
              : {
                  rows: Array.isArray(prev) ? prev : [],
                  total: Array.isArray(prev) ? prev.length : 0,
                  page: 1,
                  limit: 100,
                  totalPages: 1,
                };
          const nextRows =
            typeof updater === 'function' ? updater(base.rows || []) : updater;
          const totalDelta = (nextRows?.length || 0) - (base.rows?.length || 0);
          const total = Math.max(0, (Number(base.total) || 0) + totalDelta);
          return {
            ...base,
            rows: nextRows,
            total,
            totalPages: Math.max(1, Math.ceil(total / (base.limit || 100)) || 1),
          };
        },
      );
    },
    [queryClient],
  );
  return {
    invalidateList,
    invalidateConfig,
    invalidateRows,
    refetchList,
    setList,
    setRows,
    queryClient,
  };
};
