import { apiClient } from './client';

export const fetchSystemHealth = async () => {
  const res = await apiClient.get('/settings/system-health');
  return res.data?.data ?? null;
};
