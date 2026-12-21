import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';
import { deviceListFiltersSig, unwrapDeviceList } from './deviceListQueryHelpers';

const SYSTEM_VALUE_KEYS = new Set(['id', 'version', 'created_at', 'updated_at', 'exam_id']);

export const mapDeviceRows = (list) =>
  (Array.isArray(list) ? list : []).map((v) => ({
    rowId: String(v.id),
    version: v.version || 1,
    values: Object.fromEntries(Object.entries(v).filter(([k]) => !SYSTEM_VALUE_KEYS.has(k))),
  }));

export const fetchDevicePage = async ({
  examId,
  page = 1,
  limit = 50,
  search = '',
  filters,
  all = false,
} = {}) => {
  const filtersSig = deviceListFiltersSig(filters);
  const res = await apiClient.get('/devices', {
    params: {
      examId: String(examId || ''),
      ...(all ? { all: 1 } : { page, limit }),
      ...(String(search || '').trim() ? { search: String(search).trim() } : {}),
      ...(filtersSig ? { filters: filtersSig } : {}),
    },
  });
  return unwrapDeviceList(res.data?.data || res.data, mapDeviceRows, page, limit);
};

const fetchDeviceFacets = async ({ examId, keys, search, filters }) => {
  const filtersSig = deviceListFiltersSig(filters);
  const res = await apiClient.get('/devices/facets', {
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

const fetchDeviceConfig = async () => {
  const res = await apiClient.get('/devices/config');
  return res.data?.data || res.data || {};
};

export const useDevicesList = (examId, { page, limit, search, filters, enabled = true } = {}) => {
  const filtersSig = deviceListFiltersSig(filters);
  return useQuery({
    queryKey: queryKeys.devices.list(examId, page, limit, search, filtersSig),
    queryFn: () => fetchDevicePage({ examId, page, limit, search, filters }),
    enabled: Boolean(examId) && Boolean(enabled),
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey?.[2] === String(examId || '') ? previousData : undefined,
  });
};

export const useDevicesImportIndex = (examId, enabled) =>
  useQuery({
    queryKey: queryKeys.devices.importIndex(examId),
    queryFn: () => fetchDevicePage({ examId, all: true }),
    enabled: Boolean(examId) && Boolean(enabled),
  });

export const useDevicesFacets = (examId, { keys, search, filters, enabled } = {}) => {
  const filtersSig = deviceListFiltersSig(filters);
  const keysSig = (Array.isArray(keys) ? keys : []).join(',');
  return useQuery({
    queryKey: queryKeys.devices.facets(examId, keysSig, search, filtersSig),
    queryFn: () => fetchDeviceFacets({ examId, keys, search, filters }),
    enabled: Boolean(examId) && Boolean(enabled) && Boolean(keysSig),
  });
};

export const useDevicesConfig = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: queryKeys.devices.config(),
    queryFn: fetchDeviceConfig,
    enabled: Boolean(enabled),
  });

/** Param rows are the Device Master for one exam. Zero rows means it was never created. */
export const useDeviceMasterCreated = (examId, { enabled = true } = {}) => {
  const active = Boolean(examId) && Boolean(enabled);
  const query = useDevicesList(examId, { page: 1, limit: 1, enabled: active });
  return {
    isPending: active && query.isPending && !query.data,
    created: !enabled || Number(query.data?.total) > 0,
  };
};

export const useInvalidateDevices = (examId, listKey) => {
  const queryClient = useQueryClient();
  const listsKey = queryKeys.devices.lists(examId);
  const invalidateList = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: listsKey }),
        queryClient.invalidateQueries({ queryKey: queryKeys.devices.importIndex(examId) }),
        queryClient.invalidateQueries({ queryKey: [...queryKeys.devices.all, 'facets', String(examId || '')] }),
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
  const setConfigFields = useCallback(
    (fields) => {
      queryClient.setQueryData(queryKeys.devices.config(), (prev) => ({
        ...(prev && typeof prev === 'object' ? prev : {}),
        fields,
      }));
    },
    [queryClient],
  );
  return { invalidateList, refetchList, setList, setConfigFields, queryClient };
};
