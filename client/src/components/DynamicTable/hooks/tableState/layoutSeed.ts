import type { AggregationType, ColumnConfig, ConditionalFormatRule, DataRow, RowData, Density } from '../../types';
import { isFieldColumn } from '../../types';
import { getAssigneeLabel } from '../../editors/assigneeLabels';
import {
  clearTablePrefs,
  mergeColumnOrder,
  mergeColumnVisibility,
  pickLayoutSlice,
  type TablePrefs,
} from '../../utils/prefsStorage';
import { normalizeConditionalFormatRule } from '../../utils/conditionalFormat';
import {
  applyAggregations,
  diffAggregations,
  DEFAULT_LAYOUT_PAGE_SIZE,
  pinsOf,
  type LayoutSlice,
} from '../../utils/layoutDraft';

const looksLikeUserId = (value: unknown) => {
  const s = String(value || '').trim();
  if (!s) return false;
  return (
    /^[a-f0-9]{24}$/i.test(s) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
  );
};

/** Paint assignee cells with names in `values`, keep ids in `rawValues` for the next edit. */
export const applyAssigneePaint = (
  row: DataRow,
  colKey: string,
  newValue: unknown,
  columns: ColumnConfig[],
): DataRow => {
  const col = columns.find((c) => c.key === colKey);
  if (!isFieldColumn(col) || !col.userTags) {
    return { ...row, values: { ...row.values, [colKey]: newValue } };
  }
  const ids = (Array.isArray(newValue) ? newValue : newValue != null && newValue !== '' ? [newValue] : [])
    .map(String)
    .filter(Boolean);
  const labels = ids.map((id) => getAssigneeLabel(id) || (looksLikeUserId(id) ? '…' : id));
  const display =
    col.userTags.multiple === true || Array.isArray(newValue) ? labels : labels[0] || '';
  return {
    ...row,
    values: { ...row.values, [colKey]: display },
    rawValues: { ...(row.rawValues || row.values), [colKey]: newValue },
  };
};

export const sanitizeColumns = (cols: ColumnConfig[]): ColumnConfig[] => {
  return cols.map((col, idx) => ({
    order: col.order ?? idx + 1,
    visible: col.visible ?? true,
    pinned: col.pinned ?? null,
    width: col.width ?? 180,
    ...col,
  }));
};

/** Date × shift columns — template px from features.dateShifts. */
export const isDateShiftColumn = (col: { key?: string; dateShiftTemplate?: boolean } | string) => {
  if (typeof col === 'string') return String(col || '').toLowerCase().startsWith('ds_');
  if (col?.dateShiftTemplate) return true;
  return String(col?.key || '').toLowerCase().startsWith('ds_');
};

type LayoutSeed = {
  columnOrder: string[];
  columnVisibility: Record<string, boolean>;
  columnWidths: Record<string, number>;
  density: Density;
  /** Footer totals that differ from the page schema (`null` = removed). */
  columnAggregations: Record<string, AggregationType | null>;
  conditionalFormats: ConditionalFormatRule[];
  pageSize: number;
  /** Pinned columns: saved layout if one exists, otherwise the page's own pins. */
  columnPinned: Record<string, 'left' | 'right'>;
};

/**
 * Starting layout for the table.
 *  - 'saved' / 'current' → org (or personal) layout from the server only.
 *    Browser drafts are not restored after refresh; leave/refresh asks to save, then clears them.
 */
/** Exported for tests. */
export const resolveLayoutSeed = (
  cols: ColumnConfig[],
  serverLayout?: TablePrefs | null,
  tableId?: string,
  defaultDensity: Density = 'extra-compact',
  _mode: 'saved' | 'current' = 'current',
  /** Feature Builder default rows/page — used when personal/org layout has no pageSize yet. */
  featureDefaultPageSize?: number,
): LayoutSeed => {
  // Drop any leftover layout draft from a previous session (refresh without Save).
  if (tableId) clearTablePrefs(tableId);

  const keys = cols.map((c) => c.key);
  const schemaVisibility = cols.reduce<Record<string, boolean>>((acc, c) => {
    acc[c.key] = c.visible !== false;
    return acc;
  }, {});
  const layout = pickLayoutSlice(serverLayout);

  const preferred = {
    columnOrder: layout.columnOrder,
    columnVisibility: layout.columnVisibility,
    columnWidths: layout.columnWidths,
  };

  let density = (layout.density as Density) || null;
  if (!density) density = defaultDensity;

  const columnAggregations = layout.columnAggregations ?? {};
  const conditionalFormats = (layout.conditionalFormats ?? []).map(normalizeConditionalFormatRule);

  // Saved layout → Feature Builder default → hard default.
  const featurePs = Number(featureDefaultPageSize);
  const pageSizeRaw = Number(
    layout.pageSize ??
      (Number.isFinite(featurePs) && featurePs > 0 ? featurePs : undefined),
  );
  const pageSize =
    Number.isFinite(pageSizeRaw) && pageSizeRaw > 0
      ? Math.round(pageSizeRaw)
      : DEFAULT_LAYOUT_PAGE_SIZE;

  // Prefer saved/user widths; fall back to schema / date×shift template width.
  const preferredWidths = preferred.columnWidths || {};
  const columnWidths: Record<string, number> = {};
  cols.forEach((c) => {
    if (preferredWidths[c.key] != null) {
      columnWidths[c.key] = preferredWidths[c.key];
    } else if (c.width) {
      columnWidths[c.key] = c.width;
    }
  });
  // Sticky chrome columns are not in the schema — still restore their saved widths.
  ['__checkbox', '__actions'].forEach((k) => {
    if (preferredWidths[k] != null) columnWidths[k] = preferredWidths[k];
  });

  return {
    columnOrder: mergeColumnOrder(keys, preferred.columnOrder),
    columnVisibility: mergeColumnVisibility(keys, schemaVisibility, preferred.columnVisibility),
    columnWidths,
    density,
    columnAggregations,
    conditionalFormats,
    pageSize,
    columnPinned: layout.columnPinned ?? pinsOf(cols),
  };
};

/** Layout seed → the comparable slice. Footer totals are round-tripped so "same as schema" entries drop out. */
/** Exported for tests. */
export const seedToSlice = (seed: LayoutSeed, schema: ColumnConfig[]): LayoutSlice => ({
  columnOrder: seed.columnOrder,
  columnVisibility: seed.columnVisibility,
  columnWidths: seed.columnWidths,
  density: seed.density,
  columnAggregations: diffAggregations(applyAggregations(schema, seed.columnAggregations), schema),
  conditionalFormats: seed.conditionalFormats,
  pageSize: seed.pageSize || DEFAULT_LAYOUT_PAGE_SIZE,
  columnPinned: seed.columnPinned,
});

export const sanitizeRows = (rws: (DataRow | RowData)[]): DataRow[] => {
  return rws.map((r, idx) => {
    const { rowId, ...rest } = r;
    return {
      ...rest,
      rowId: rowId || r.id || `row_${idx + 1}`,
    };
  });
};

