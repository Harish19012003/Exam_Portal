import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';

const SYSTEM_VALUE_KEYS = new Set(['id', 'version', 'created_at', 'updated_at', 'exam_id']);

export const mapCenterCsrRows = (list) =>
  (Array.isArray(list) ? list : []).map((v) => ({
    rowId: String(v.id),
    version: v.version || 1,
    values: Object.fromEntries(Object.entries(v).filter(([k]) => !SYSTEM_VALUE_KEYS.has(k))),
  }));

export const centerCsrFiltersSig = (filters) => {
  if (!filters || typeof filters !== 'object') return '';
  const keys = Object.keys(filters).filter((k) => filters[k] != null && filters[k] !== '').sort();
  if (!keys.length) return '';
  const slim = {};
  keys.forEach((k) => {
    slim[k] = filters[k];
  });
  return JSON.stringify(slim);
};

const unwrap = (res) => res.data?.data || res.data || {};

/** One server page of Center-CSR rows (lookups already joined). */
export const fetchCenterCsrPage = async ({
  examId,
  page = 1,
  limit = 50,
  search = '',
  filters,
  all = false,
  stored = false,
} = {}) => {
  const filtersSig = centerCsrFiltersSig(filters);
  const res = await apiClient.get('/center-csr-matching', {
    params: {
      examId: String(examId || ''),
      ...(all ? { all: 1 } : { page, limit }),
      ...(stored ? { stored: 1 } : {}),
      ...(String(search || '').trim() ? { search: String(search).trim() } : {}),
      ...(filtersSig ? { filters: filtersSig } : {}),
    },
  });
  const data = unwrap(res);
  const rawRows = Array.isArray(data) ? data : data.rows;
  const rows = mapCenterCsrRows(rawRows);
  return {
    rows,
    total: Number(data?.total) || rows.length,
    page: Number(data?.page) || page,
    limit: Number(data?.limit) || limit,
  };
};

const fetchConfig = async () => {
  const res = await apiClient.get('/center-csr-matching/config');
  return res.data?.data || res.data || {};
};

const fetchFacets = async ({ examId, keys, search, filters }) => {
  const filtersSig = centerCsrFiltersSig(filters);
  const res = await apiClient.get('/center-csr-matching/facets', {
    params: {
      examId: String(examId || ''),
      keys: (Array.isArray(keys) ? keys : []).join(','),
      ...(String(search || '').trim() ? { search: String(search).trim() } : {}),
      ...(filtersSig ? { filters: filtersSig } : {}),
    },
  });
  const data = unwrap(res);
  return data?.facets && typeof data.facets === 'object' ? data.facets : {};
};

export const useCenterCsrMatchingList = (examId, { page, limit, search, filters, enabled = true } = {}) => {
  const filtersSig = centerCsrFiltersSig(filters);
  return useQuery({
    queryKey: queryKeys.centerCsrMatching.list(examId, page, limit, search, filtersSig),
    queryFn: () => fetchCenterCsrPage({ examId, page, limit, search, filters }),
    enabled: Boolean(examId) && Boolean(enabled),
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey?.[2] === String(examId || '') ? previousData : undefined,
  });
};

export const useCenterCsrImportIndex = (examId, enabled) =>
  useQuery({
    queryKey: queryKeys.centerCsrMatching.importIndex(examId),
    queryFn: () => fetchCenterCsrPage({ examId, all: true, stored: true }),
    enabled: Boolean(examId) && Boolean(enabled),
  });

export const useCenterCsrFacets = (examId, { keys, search, filters, enabled } = {}) => {
  const filtersSig = centerCsrFiltersSig(filters);
  const keysSig = (Array.isArray(keys) ? keys : []).join(',');
  return useQuery({
    queryKey: queryKeys.centerCsrMatching.facets(examId, keysSig, search, filtersSig),
    queryFn: () => fetchFacets({ examId, keys, search, filters }),
    enabled: Boolean(examId) && Boolean(enabled) && Boolean(keysSig),
  });
};

export const useCenterCsrMatchingConfig = () =>
  useQuery({
    queryKey: queryKeys.centerCsrMatching.config(),
    queryFn: fetchConfig,
  });

export const useInvalidateCenterCsrMatching = (examId, listKey) => {
  const queryClient = useQueryClient();
  const listsKey = queryKeys.centerCsrMatching.lists(examId);
  const invalidateList = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: listsKey }),
        queryClient.invalidateQueries({ queryKey: queryKeys.centerCsrMatching.importIndex(examId) }),
        queryClient.invalidateQueries({ queryKey: [...queryKeys.centerCsrMatching.all, 'facets', String(examId || '')] }),
      ]),
    [queryClient, listsKey, examId],
  );
  const refetchList = useCallback(
    () => queryClient.refetchQueries({ queryKey: listsKey }),
    [queryClient, listsKey],
  );
  const setList = useCallback(
    (updater) => {
      if (!listKey) return;
      queryClient.setQueryData(listKey, (prev) => {
        const current = prev && typeof prev === 'object' ? prev : { rows: [], total: 0 };
        const nextRows =
          typeof updater === 'function' ? updater(current.rows || []) : updater;
        const rows = Array.isArray(nextRows) ? nextRows : [];
        const removed = (current.rows || []).length - rows.length;
        return {
          ...current,
          rows,
          total: Math.max(0, (Number(current.total) || 0) - Math.max(0, removed)),
        };
      });
    },
    [queryClient, listKey],
  );
  const setConfigFields = useCallback(
    (fields) => {
      queryClient.setQueryData(queryKeys.centerCsrMatching.config(), (prev) => ({
        ...(prev && typeof prev === 'object' ? prev : {}),
        fields,
      }));
    },
    [queryClient],
  );
  return { invalidateList, refetchList, setList, setConfigFields, queryClient };
};
