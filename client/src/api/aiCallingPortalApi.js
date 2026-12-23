import { apiClient } from './client';

const unwrap = (response) => response.data?.data ?? response.data;

/** Saved AI Calling → other portal settings. The API key is never returned — only `api_key_set`. */
export const fetchAiCallingPortalSettings = async () =>
  unwrap(await apiClient.get('/settings/ai-calling-portal'));

export const saveAiCallingPortalSettings = async (payload) =>
  unwrap(await apiClient.put('/settings/ai-calling-portal', payload));

/** Sends the open exam's AI Calling rows to the saved POST endpoint now. */
export const pushAiCallingPortalNow = async (examId) =>
  unwrap(await apiClient.post('/settings/ai-calling-portal/push', { exam_id: String(examId) }));

/** Fetches AI Calling results from the saved GET endpoint and updates matching rows now. */
export const pullAiCallingPortalNow = async (examId) =>
  unwrap(await apiClient.post('/settings/ai-calling-portal/pull', { exam_id: String(examId) }));
