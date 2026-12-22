import type { AggregationType, ColumnConfig, SavedView, Density, ConditionalFormatRule } from '../types';

/** Legacy global key (factory reset only). Per-table drafts use getStorageKey(). */
export const TABLE_PREFS_KEY = 'dynamic_table_prefs_v8';

export interface TablePrefs {
  columns?: ColumnConfig[];
  columnWidths?: Record<string, number>;
  density?: Density;
  savedViews?: SavedView[];
  columnOrder?: string[];
  columnVisibility?: Record<string, boolean>;
  conditionalFormats?: ConditionalFormatRule[];
  recentFormatColors?: string[];
  /** Footer totals that differ from the page schema (`null` = removed). Part of the saved layout. */
  columnAggregations?: Record<string, AggregationType | null>;
  /** Rows-per-page footer control — part of personal/org layout (Save / Discard). */
  pageSize?: number;
  /** Pinned columns: `{ [key]: 'left' | 'right' }`. Part of the saved layout. */
  columnPinned?: Record<string, 'left' | 'right'>;
  /**
   * Browser draft only: signature of the SAVED layout this draft was made from. If the saved layout
   * has changed since (e.g. saved from another device), the draft is stale and ignored.
   */
  baseSig?: string;
}

export function getStorageKey(tableId?: string): string {
  // Layout drafts are always per-table — never fall back to a global key (that leaked
  // Vendor ↔ Consignee density / page size when tableId was briefly missing).
  if (!tableId) return '';
  // v8: stop restoring sticky drafts written while the table was actually clean.
  return `dynamic_table_prefs_${tableId}_v8`;
}

export function loadTablePrefs(tableId?: string): TablePrefs | null {
  try {
    const key = getStorageKey(tableId);
    if (!key) return null;
    const saved = localStorage.getItem(key);
    if (!saved) return null;
    return JSON.parse(saved) as TablePrefs;
  } catch {
    return null;
  }
}

export function saveTablePrefs(prefs: TablePrefs, tableId?: string): void {
  try {
    const key = getStorageKey(tableId);
    if (!key) return;
    localStorage.setItem(key, JSON.stringify(prefs));
  } catch {
    // Ignore quota / private-mode failures
  }
}

/** Drop the browser layout draft for this table (clean / Discard / after Save). */
export function clearTablePrefs(tableId?: string): void {
  try {
    const key = getStorageKey(tableId);
    if (!key) return;
    localStorage.removeItem(key);
  } catch {
    // Ignore private-mode failures
  }
}

export function readPref<K extends keyof TablePrefs>(
  key: K,
  fallback: NonNullable<TablePrefs[K]>,
  tableId?: string,
): NonNullable<TablePrefs[K]> {
  const prefs = loadTablePrefs(tableId);
  const value = prefs?.[key];
  return (value ?? fallback) as NonNullable<TablePrefs[K]>;
}

/**
 * Created / Modify by & at — always trail the table (never mid-grid from drag or saved layout).
 * Matches system audit keys and common builder autofill aliases.
 */
export function isAuditColumnKey(key: string): boolean {
  const k = String(key || '').trim().toLowerCase();
  if (!k) return false;
  if (k === '__created_by' || k === '__updated_by') return true;
  if (k === 'created_at' || k === 'updated_at' || k === 'modified_at') return true;
  if (k === 'created_by' || k === 'createdby' || k === 'created_by_user') return true;
  if (
    k === 'modify_by' ||
    k === 'modified_by' ||
    k === 'updated_by' ||
    k === 'modifyby' ||
    k === 'modifiedby'
  ) {
    return true;
  }
  return false;
}

/** Stable audit trailing order: Created by → Modify by → Created at → Updated at → other audit. */
const AUDIT_TRAIL_RANK: Record<string, number> = {
  __created_by: 1,
  created_by: 1,
  createdby: 1,
  created_by_user: 1,
  __updated_by: 2,
  modify_by: 2,
  modified_by: 2,
  updated_by: 2,
  modifyby: 2,
  modifiedby: 2,
  created_at: 3,
  updated_at: 4,
  modified_at: 4,
};

export function pinAuditColumnsLast(order: string[]): string[] {
  const list = Array.isArray(order) ? order.filter(Boolean) : [];
  if (!list.length) return [];
  const body: string[] = [];
  const audit: string[] = [];
  list.forEach((k) => {
    if (isAuditColumnKey(k)) audit.push(k);
    else body.push(k);
  });
  audit.sort((a, b) => {
    const ra = AUDIT_TRAIL_RANK[String(a).toLowerCase()] ?? 50;
    const rb = AUDIT_TRAIL_RANK[String(b).toLowerCase()] ?? 50;
    if (ra !== rb) return ra - rb;
    return String(a).localeCompare(String(b));
  });
  return [...body, ...audit];
}

/** Keep saved order for known keys; append any new schema columns at the end; audit always last. */
export function mergeColumnOrder(schemaKeys: string[], savedOrder?: string[] | null): string[] {
  const keys = Array.isArray(schemaKeys) ? schemaKeys.filter(Boolean) : [];
  if (!keys.length) return [];
  const keySet = new Set(keys);
  const ordered = (Array.isArray(savedOrder) ? savedOrder : []).filter((k) => keySet.has(k));
  const seen = new Set(ordered);
  keys.forEach((k) => {
    if (!seen.has(k)) ordered.push(k);
  });
  return pinAuditColumnsLast(ordered);
}

export function mergeColumnVisibility(
  schemaKeys: string[],
  schemaDefaults: Record<string, boolean>,
  saved?: Record<string, boolean> | null,
): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  schemaKeys.forEach((key) => {
    if (saved && Object.prototype.hasOwnProperty.call(saved, key)) {
      next[key] = Boolean(saved[key]);
    } else if (isAuditColumnKey(key)) {
      // Created by / Modify by / Created at / Updated at: off until turned on in column visibility.
      next[key] = false;
    } else {
      next[key] = schemaDefaults[key] !== false;
    }
  });
  return next;
}

export function pickLayoutSlice(prefs: Partial<TablePrefs> | null | undefined): TablePrefs {
  if (!prefs || typeof prefs !== 'object') return {};
  const slice: TablePrefs = {};
  if (Array.isArray(prefs.columnOrder)) slice.columnOrder = prefs.columnOrder;
  if (prefs.columnVisibility && typeof prefs.columnVisibility === 'object') {
    slice.columnVisibility = prefs.columnVisibility;
  }
  if (prefs.columnWidths && typeof prefs.columnWidths === 'object') {
    slice.columnWidths = prefs.columnWidths;
  }
  if (typeof prefs.density === 'string') slice.density = prefs.density;
  if (prefs.columnAggregations && typeof prefs.columnAggregations === 'object') {
    slice.columnAggregations = prefs.columnAggregations;
  }
  if (Array.isArray(prefs.conditionalFormats)) slice.conditionalFormats = prefs.conditionalFormats;
  const pageSize = Number(prefs.pageSize);
  if (Number.isFinite(pageSize) && pageSize > 0) slice.pageSize = Math.round(pageSize);
  if (prefs.columnPinned && typeof prefs.columnPinned === 'object') slice.columnPinned = prefs.columnPinned;
  return slice;
}

/** Aggregation footer expand/collapse — UI chrome only (not part of layout Save/Discard). Default: hidden. */
export function getAggFooterExpandedKey(tableId?: string): string {
  return tableId ? `dt_agg_footer_expanded_${tableId}` : 'dt_agg_footer_expanded';
}

export function readAggFooterExpanded(tableId?: string): boolean {
  try {
    const raw = localStorage.getItem(getAggFooterExpandedKey(tableId));
    if (raw === null) return false;
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export function writeAggFooterExpanded(expanded: boolean, tableId?: string): void {
  try {
    localStorage.setItem(getAggFooterExpandedKey(tableId), expanded ? '1' : '0');
  } catch {
    // Ignore quota / private-mode failures
  }
}
