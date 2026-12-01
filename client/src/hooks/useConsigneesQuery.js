import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';

const SYSTEM_VALUE_KEYS = new Set(['id', 'version', 'created_at', 'updated_at']);

export const mapConsigneeRows = (list) =>
  (Array.isArray(list) ? list : []).map((v) => ({
    rowId: String(v.id),
    version: v.version || 1,
    values: Object.fromEntries(Object.entries(v).filter(([k]) => !SYSTEM_VALUE_KEYS.has(k))),
  }));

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
