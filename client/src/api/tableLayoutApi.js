import { apiClient } from './client';

/**
 * Portal table layout prefs (SQL).
 * Scoped by `tableId` — each DynamicTable gets its own user + org-default layout.
 * Keys on server:
 *   user  → user_preferences.pref_key = `table:${tableId}`
 *   org   → system_settings.setting_key = `table_layout_default:${tableId}`
 */

const unwrap = (response) => response?.data?.data ?? response?.data ?? null;

const emptyBundle = () => ({
  layout: null,
  source: 'none',
  hasUserOverride: false,
  hasOrgDefault: false,
  orgDefault: null,
});

/** Shared layout for any table (org default → null). Per-user overrides are ignored. */
export const fetchTableLayout = async (tableId) => {
  if (!tableId) return emptyBundle();
  const { data } = await apiClient.get(`/settings/table-layout/${encodeURIComponent(tableId)}`);
  return unwrap(data) || emptyBundle();
};

/** @deprecated Personal layouts removed — use saveOrgTableLayoutDefault. */
export const saveUserTableLayout = async (tableId, layout) =>
  saveOrgTableLayoutDefault(tableId, layout);

/** @deprecated Personal layouts removed — no-op reload of shared layout. */
export const clearUserTableLayout = async (tableId) => fetchTableLayout(tableId);

/** Admins: set org-wide shared layout for this table (everyone). */
export const saveOrgTableLayoutDefault = async (tableId, layout) => {
  const { data } = await apiClient.put(
    `/settings/table-layout/${encodeURIComponent(tableId)}/default`,
    layout,
  );
  return unwrap(data);
};

/** Personal saved views for the signed-in user on this table. */
export const fetchUserTableViews = async (tableId) => {
  if (!tableId) return [];
  const { data } = await apiClient.get(`/settings/table-views/${encodeURIComponent(tableId)}`);
  const out = unwrap(data);
  return Array.isArray(out?.views) ? out.views : [];
};

export const saveUserTableViews = async (tableId, views) => {
  if (!tableId) return [];
  const { data } = await apiClient.put(`/settings/table-views/${encodeURIComponent(tableId)}`, { views });
  const out = unwrap(data);
  return Array.isArray(out?.views) ? out.views : views;
};

const readUser = (user = null) => {
  if (user) return user;
  try {
    return JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return {};
  }
};

export const isSuperAdminUser = (user = null) => readUser(user)?.role === 'super_admin';

/** Who may publish the shared table layout for everyone. */
export const canSaveSharedTableLayout = (user = null) => {
  const role = readUser(user)?.role;
  return role === 'super_admin' || role === 'global_admin' || role === 'admin';
};
