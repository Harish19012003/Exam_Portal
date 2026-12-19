import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';
import { deviceListFiltersSig, unwrapDeviceList } from './deviceListQueryHelpers';

const SYSTEM_VALUE_KEYS = new Set(['id', 'version', 'created_at', 'updated_at', 'exam_id']);

export const mapDeviceTabRows = (list) =>
  (Array.isArray(list) ? list : []).map((v) => ({
    rowId: String(v.id),
    version: v.version || 1,
    values: Object.fromEntries(Object.entries(v).filter(([k]) => !SYSTEM_VALUE_KEYS.has(k))),
  }));

const fetchTabFields = async (view) => {
  const res = await apiClient.get(`/devices/tabs/${encodeURIComponent(view)}/fields`);
  const data = res.data?.data || res.data || {};
  return Array.isArray(data.fields) ? data.fields : [];
};

export const fetchDeviceTabPage = async ({
  view,
  examId,
  page = 1,
  limit = 50,
  search = '',
  filters,
  all = false,
} = {}) => {
  const filtersSig = deviceListFiltersSig(filters);
  const res = await apiClient.get(`/devices/tabs/${encodeURIComponent(view)}/rows`, {
    params: {
      examId: String(examId || ''),
      ...(all ? { all: 1 } : { page, limit }),
      ...(String(search || '').trim() ? { search: String(search).trim() } : {}),
      ...(filtersSig ? { filters: filtersSig } : {}),
    },
  });
  return unwrapDeviceList(res.data?.data || res.data, mapDeviceTabRows, page, limit);
};

const fetchTabFacets = async ({ view, examId, keys, search, filters }) => {
  const filtersSig = deviceListFiltersSig(filters);
  const res = await apiClient.get(`/devices/tabs/${encodeURIComponent(view)}/facets`, {
    params: {
      examId: String(examId || ''),
      keys: (Array.isArray(keys) ? keys : []).join(','),
      ...(String(search || '').trim() ? { search: String(search).trim() } : {}),
      ...(filtersSig ? { filters: filtersSig } : {}),
    },
  });
  const data = res.data?.data || res.data || {};
  return data?.facets && typeof data.facets === 'object' ? data.facets : {};
};

export const useDeviceTabFields = (view) =>
  useQuery({
    queryKey: queryKeys.deviceTabs.fields(view),
    queryFn: () => fetchTabFields(view),
    enabled: Boolean(view),
  });

export const useDeviceTabList = (view, examId, { page, limit, search, filters, enabled = true } = {}) => {
  const filtersSig = deviceListFiltersSig(filters);
  return useQuery({
    queryKey: queryKeys.deviceTabs.list(view, examId, page, limit, search, filtersSig),
    queryFn: () => fetchDeviceTabPage({ view, examId, page, limit, search, filters }),
    enabled: Boolean(view && examId) && Boolean(enabled),
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey?.[3] === String(examId || '') ? previousData : undefined,
  });
};

export const useDeviceTabFacets = (view, examId, { keys, search, filters, enabled } = {}) => {
  const filtersSig = deviceListFiltersSig(filters);
  const keysSig = (Array.isArray(keys) ? keys : []).join(',');
  return useQuery({
    queryKey: queryKeys.deviceTabs.facets(view, examId, keysSig, search, filtersSig),
    queryFn: () => fetchTabFacets({ view, examId, keys, search, filters }),
    enabled: Boolean(view && examId) && Boolean(enabled) && Boolean(keysSig),
  });
};

export const useInvalidateDeviceTab = (view, examId, listKey) => {
  const queryClient = useQueryClient();
  const listsKey = queryKeys.deviceTabs.lists(view, examId);
  const fieldsKey = queryKeys.deviceTabs.fields(view);
  const invalidateList = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: listsKey }),
        queryClient.invalidateQueries({
          queryKey: [...queryKeys.deviceTabs.all, 'facets', String(view || ''), String(examId || '')],
        }),
      ]),
    [queryClient, listsKey, view, examId],
  );
  const invalidateFields = useCallback(
    () => queryClient.invalidateQueries({ queryKey: fieldsKey }),
    [queryClient, fieldsKey],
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
        const nextRows = typeof updater === 'function' ? updater(current.rows || []) : updater;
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
  return { invalidateList, invalidateFields, refetchList, setList, queryClient };
};
