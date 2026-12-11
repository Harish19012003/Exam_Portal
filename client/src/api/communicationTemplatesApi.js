import { apiClient } from './client';

const unwrap = (response) => response.data?.data ?? response.data;

const BASE = '/communication-templates';

/** `archived: true` lists the Trash instead of the active templates. */
export const fetchCommunicationTemplates = async ({ archived = false } = {}) =>
  unwrap(await apiClient.get(BASE, { params: archived ? { archived: true } : {} }));

/** `dto` is the whole composer draft (name, description, email, whatsapp, disabledChannels, customTags). */
export const createCommunicationTemplate = async (dto) => unwrap(await apiClient.post(BASE, dto));

/** Replaces the template's content. */
export const updateCommunicationTemplate = async (id, dto) => unwrap(await apiClient.put(`${BASE}/${id}`, dto));

/** Move to Trash (`true`) or restore (`false`). */
export const archiveCommunicationTemplate = async (id, archived) =>
  unwrap(await apiClient.patch(`${BASE}/${id}/archived`, { archived }));

/** Permanent delete — only works for templates already in the Trash. */
export const deleteCommunicationTemplate = async (id) => unwrap(await apiClient.delete(`${BASE}/${id}`));
