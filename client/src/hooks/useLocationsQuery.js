import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';

/** Top-level API keys that are not DynamicTable cell values. */
const META_KEYS = new Set(['id', 'version']);

const toIsoDateTime = (value) => {
  if (value == null || value === '') return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toISOString();
};

export const mapLocationRows = (list) =>
  (Array.isArray(list) ? list : []).map((v) => {
    const values = Object.fromEntries(Object.entries(v).filter(([k]) => !META_KEYS.has(k)));
    if (v.created_at != null) values.created_at = toIsoDateTime(v.created_at);
    if (v.updated_at != null) values.updated_at = toIsoDateTime(v.updated_at);
    if (v.__created_by != null || v.created_by_label != null || v.created_by != null) {
      values.__created_by = v.__created_by || v.created_by_label || v.created_by || '';
    }
    if (v.__updated_by != null || v.updated_by_label != null || v.updated_by != null) {
      values.__updated_by = v.__updated_by || v.updated_by_label || v.updated_by || '';
    }
    return {
      rowId: String(v.id),
      version: v.version || 1,
      values,
    };
  });

const fetchLocationList = async () => {
  const res = await apiClient.get('/locations');
  const list = res.data?.data || res.data;
  return mapLocationRows(list);
};

const fetchLocationConfig = async () => {
  const res = await apiClient.get('/locations/config');
  return res.data?.data || res.data || {};
};

export const useLocationsList = () =>
  useQuery({
    queryKey: queryKeys.locations.list(),
    queryFn: fetchLocationList,
  });

export const useLocationsConfig = () =>
  useQuery({
    queryKey: queryKeys.locations.config(),
    queryFn: fetchLocationConfig,
  });

export const useInvalidateLocations = () => {
  const queryClient = useQueryClient();
  const invalidateList = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.locations.list() }),
    [queryClient],
  );
  const refetchList = useCallback(
    () => queryClient.refetchQueries({ queryKey: queryKeys.locations.list() }),
    [queryClient],
  );
  const setList = useCallback(
    (updater) => {
      queryClient.setQueryData(queryKeys.locations.list(), (prev) =>
        typeof updater === 'function' ? updater(prev || []) : updater,
      );
    },
    [queryClient],
  );
  const setConfigFields = useCallback(
    (fields) => {
      queryClient.setQueryData(queryKeys.locations.config(), (prev) => ({
        ...(prev && typeof prev === 'object' ? prev : {}),
        fields,
      }));
    },
    [queryClient],
  );
  return { invalidateList, refetchList, setList, setConfigFields, queryClient };
};
