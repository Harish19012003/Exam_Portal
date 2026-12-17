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

export const mapConsigneeRows = (list) =>
  (Array.isArray(list) ? list : []).map((v) => {
    const values = Object.fromEntries(Object.entries(v).filter(([k]) => !META_KEYS.has(k)));
    if (v.created_at != null) values.created_at = toIsoDateTime(v.created_at);
    if (v.updated_at != null) values.updated_at = toIsoDateTime(v.updated_at);
    // Match exam audit column keys when actor labels exist on the payload.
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

const fetchConsigneeList = async () => {
  const res = await apiClient.get('/consignees');
  const list = res.data?.data || res.data;
  return mapConsigneeRows(list);
};

const fetchConsigneeConfig = async () => {
  const res = await apiClient.get('/consignees/config');
  return res.data?.data || res.data || {};
};

export const useConsigneesList = () =>
  useQuery({
    queryKey: queryKeys.consignees.list(),
    queryFn: fetchConsigneeList,
  });

export const useConsigneesConfig = () =>
  useQuery({
    queryKey: queryKeys.consignees.config(),
    queryFn: fetchConsigneeConfig,
  });

export const useInvalidateConsignees = () => {
  const queryClient = useQueryClient();
  const invalidateList = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.consignees.list() }),
    [queryClient],
  );
  const refetchList = useCallback(
    () => queryClient.refetchQueries({ queryKey: queryKeys.consignees.list() }),
    [queryClient],
  );
  const setList = useCallback(
    (updater) => {
      queryClient.setQueryData(queryKeys.consignees.list(), (prev) =>
        typeof updater === 'function' ? updater(prev || []) : updater,
      );
    },
    [queryClient],
  );
  const setConfigFields = useCallback(
    (fields) => {
      queryClient.setQueryData(queryKeys.consignees.config(), (prev) => ({
        ...(prev && typeof prev === 'object' ? prev : {}),
        fields,
      }));
    },
    [queryClient],
  );
  return { invalidateList, refetchList, setList, setConfigFields, queryClient };
};
