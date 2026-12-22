import type { MutableRefObject, ReactNode } from 'react';
import type { ColumnConfig, DataRow, FilterValue, RowData, TableFeaturesConfig } from './types';
import type { BulkDeleteScope } from './components/BulkDeleteModal';

export interface DynamicTableProps {
  isDarkMode: boolean;
  initialColumns?: ColumnConfig[];
  initialRows?: RowData[];
  features?: TableFeaturesConfig;
  enableFeatureBuilder?: boolean;
  /**
   * Unique prefs namespace per portal table (localStorage + SQL).
   * Use a stable id from `constants/tableIds` — never share one id across tables.
   */
  tableId?: string;
  /** When false, skip shared Dynamic* store (use for standalone pages like Vendors) */
  shareState?: boolean;
  /**
   * When true with shareState=false, table chrome comes from `features` props
   * (portal-published config) instead of browser-local Feature Builder stores.
   */
  usePortalFeatures?: boolean;
  /** Fired when Feature Builder toggles change (live draft — not persisted until Save). */
  onFeaturesChange?: (features: TableFeaturesConfig) => void;
  /** Explicit Save from Feature Builder footer (persist to SQL). */
  onSaveFeatures?: (features: TableFeaturesConfig) => void | Promise<void>;
  isSavingFeatures?: boolean;
  featuresDirty?: boolean;
  /** Resolved SQL layout (user → org default). */
  layoutPrefs?: import('./utils/prefsStorage').TablePrefs | null;
  /** Fallback density when no saved layout density exists (e.g. center list → compact). */
  defaultDensity?: import('./types').Density;
  /** Publishes the shared layout when the user clicks Save on the unsaved-changes bar. May reject on failure. */
  onLayoutPrefsChange?: (prefs: import('./utils/prefsStorage').TablePrefs) => void | Promise<unknown>;
  /** Admin: same as Save — persist shared layout for everyone. */
  onSaveLayoutAsDefault?: (prefs: import('./utils/prefsStorage').TablePrefs) => void | Promise<void>;
  /** @deprecated Personal overrides removed — unused. */
  onResetLayoutToDefault?: () => void | Promise<void>;
  canSaveLayoutAsDefault?: boolean;
  hasUserLayoutOverride?: boolean;
  onRowUpdate?: (rowId: string, updatedValues: Record<string, unknown>, row: DataRow) => Promise<void> | void;
  onRowDelete?: (rowIds: string[]) => Promise<void> | void;
  /** Persist a blank row for Ctrl+Shift+= . When omitted, insert stays local-only on non-server tables. */
  onInsertRow?: () => Promise<void> | void;
  /** Called once for a bulk update (all selected rows). Falls back to onRowUpdate per row. */
  onBulkUpdate?: (items: { rowId: string; values: Record<string, unknown>; row: DataRow }[]) => Promise<void> | void;
  /**
   * DB-scoped Mass Edit (Selected / Filtered / All). When set, the page resolves which
   * database rows to update — not only the currently loaded page.
   */
  onBulkUpdateByScope?: (payload: {
    updates: Record<string, unknown>;
    scope: 'selected' | 'filtered' | 'all';
    selectedRowIds: string[];
    filters: Record<string, unknown>;
    search: string;
    columns: ColumnConfig[];
    columnVisibility: Record<string, boolean>;
    lookupPicks?: import('./components/BulkLookupPicker').BulkLookupPickMeta[];
    assigneePicks?: import('./components/BulkAssigneePicker').BulkAssigneePickMeta[];
  }) => Promise<void> | void;
  /**
   * DB-scoped bulk delete (Selected / Filtered / All). When set, the page resolves which
   * database rows to delete — not only the currently loaded page.
   */
  onRowDeleteByScope?: (payload: {
    scope: BulkDeleteScope;
    selectedRowIds: string[];
    /** Loaded rows in scope (Selected / Filtered / All). Pages may prefer DB wipe for All. */
    targetRowIds?: string[];
    filters: Record<string, unknown>;
    search: string;
    columns: ColumnConfig[];
    columnVisibility: Record<string, boolean>;
  }) => Promise<void> | void;
  onRefresh?: () => Promise<void> | void;
  /**
   * CSV import: receives parsed objects keyed by column label/key.
   * Feature Builder `enableImport` controls toolbar visibility.
   * Optional handlers.onProgress supports chunked uploads without freezing the UI.
   */
  onImportRows?: (
    rows: Record<string, string>[],
    handlers?: {
      onProgress?: (done: number, total: number) => void;
      mode?: 'add' | 'update' | 'upsert' | 'replace';
      matchKey?: string;
    },
  ) => Promise<void> | void;
  /** Columns that can match pasted rows to existing records (Update / Upsert). */
  importMatchKeys?: { key: string; label: string }[];
  /** Preferred match column for Update / Upsert. */
  importDefaultMatchKey?: string;
  /** Unique-import composite match keys (Op/Guard List State · City · Vendor). */
  importMatchCompositeKeys?: string[];
  /** Existing rows used for match preview (id + values). */
  importExistingRows?: { id: string; values?: Record<string, unknown> | null }[];
  /** Show “Replace all” (wipe existing, then import incoming). Off by default. */
  importAllowReplaceAll?: boolean;
  /**
   * Columns for the Bulk Import modal. When set, used instead of the live table columns
   * (needed when the grid is display-only / editable:false, e.g. Users).
   */
  importModalColumns?: ColumnConfig[];
  /** Shown in Bulk Import so the operator knows which list/group the import targets. */
  importScopeLabel?: string;
  importScopeHint?: string;
  importScopeHelp?: ReactNode;
  /** Actions column Explore — page defines destination. */
  onExploreRow?: (row: DataRow) => void;
  /** Actions column Duplicate — page creates a copy of the row. */
  onDuplicateRow?: (row: DataRow) => void | Promise<void>;
  /** @deprecated Prefer features.enableAddRow */
  showAddRow?: boolean;
  /**
   * Edit button / context-menu Edit: the page opens its own editor for this row instead of the table's inline row edit.
   */
  onEditRow?: (row: DataRow) => void;
  /**
   * Delete button / context-menu Delete: the page runs its own checks and confirmation for this row.
   * The table does not remove the row itself; the page reloads the rows afterwards.
   */
  onDeleteRowRequest?: (row: DataRow) => void;
  /**
   * What the signed-in user may do here (from their group permissions). Anything `false` is hidden;
   * omitted keys are allowed. Column-level view/edit is applied by the page via column `editable`.
   */
  permissions?: TablePermissions;
  /**
   * Optional override for Export / Copy / Print All. When the table only holds one
   * server page (`serverPagination`), return the full filtered set (sync or async).
   * Defaults to the table’s `filteredRows`.
   */
  getExportRows?: () => DataRow[] | Promise<DataRow[]>;
  /**
   * Server-driven pagination. When set, `initialRows` is one page from the API —
   * the footer pages against `totalRowCount` and calls these handlers (no client slice).
   * Pass `onSearchChange` so toolbar search queries the full dataset (not only this page).
   */
  serverPagination?: {
    totalRowCount: number;
    page: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    onPageSizeChange: (pageSize: number) => void;
    /** Controlled search string when the page owns fetching. */
    search?: string;
    /** Parent applies search across all records (API or full in-memory set). */
    onSearchChange?: (search: string) => void;
    /** Controlled header filters when the page owns fetching. */
    filters?: Record<string, FilterValue>;
    /** Parent applies filters across all records (API), then returns the page. */
    onFiltersChange?: (filters: Record<string, FilterValue>) => void;
    /**
     * Mongo facet counts per set-filter field: `{ [fieldKey]: { [value]: count } }`.
     * When set, filter dropdowns use these DB totals instead of page-local counts.
     */
    filterFacets?: Record<string, Record<string, number>>;
    /**
     * True while the parent is refetching the current page (search / filter / pager).
     * Shows a thin top loading strip; keeps existing rows mounted.
     */
    isFetching?: boolean;
  };
  /**
   * Show a thin indeterminate loading strip at the top of the table card while
   * rows are refetching in place (search / filter / page). Prefer this over
   * unmounting into `TableSkeleton` once the grid has already painted.
   */
  rowsFetching?: boolean;
  /**
   * Optional handle for pages that bulk-toggle column visibility
   * (e.g. Center list shift chips). Always reads live table state.
   */
  visibilityApiRef?: MutableRefObject<DynamicTableVisibilityApi | null>;
  /** Fired after `visibilityApiRef.current` is attached (and cleared on unmount). */
  onVisibilityApiReady?: () => void;
  /** Exam Explore: open Center Code info popover for a row (columns with openCenterInfo). */
  onCenterInfoOpen?: (
    row: DataRow,
    anchor: Pick<DOMRect, 'top' | 'left' | 'bottom' | 'right' | 'width' | 'height'>,
  ) => void;
  /** Users currently viewing this table (live Socket.IO presence). */
  activeUsers?: import('./types').ActiveTableUser[];
  /** Current signed-in user id (used to label "(You)" in presence list). */
  currentUserId?: string;
}

export interface DynamicTableVisibilityApi {
  getVisibility: () => Record<string, boolean>;
  patchVisibility: (patch: Record<string, boolean>) => void;
}

export interface TablePermissions {
  create?: boolean;
  edit?: boolean;
  delete?: boolean;
  import?: boolean;
  export?: boolean;
  recordSidebar?: boolean;
}

