import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../api/queryKeys';
import { fetchUserTableViews, saveUserTableViews } from '../../../api/tableLayoutApi';
import type { AggregationType, ColumnConfig, ConditionalFormatRule, DataRow, RowData, FilterValue, PendingDelete, SortConfig, PendingEdit, SavedView, Density } from '../types';
import { genRowId } from '../utils';
import {
  readPref,
  clearTablePrefs,
  TABLE_PREFS_KEY,
  mergeColumnOrder,
  mergeColumnVisibility,
  pinAuditColumnsLast,
  pickLayoutSlice,
  type TablePrefs,
} from '../utils/prefsStorage';
import { publishSharedColumns } from '../../DynamicData/schemaStore';
import { getSharedRows, publishSharedRows, subscribeSharedRows } from '../../DynamicData/rowsStore';
import { normalizeConditionalFormatRule } from '../utils/conditionalFormat';
import {
  applyAggregations,
  diffAggregations,
  DEFAULT_LAYOUT_PAGE_SIZE,
  applyPins,
  layoutSignature,
  pinsOf,
  summarizeLayoutChanges,
  type LayoutSlice,
} from '../utils/layoutDraft';
import { createCompositeColumnHandlers } from './tableState/compositeColumnHandlers';
import { createConditionalFormatHandlers } from './tableState/conditionalFormatHandlers';
import { createSavedViewHandlers, loadSavedViews } from './tableState/savedViewHandlers';
import { setLookupPick } from '../editors/lookupPicks';
import { seedLookupRow } from '../editors/lookupSeeds';
import { setLookupDisplayOverrides } from '../editors/lookupDisplayOverrides';
import type { BulkLookupPickMeta } from '../components/BulkLookupPicker';
import type { BulkAssigneePickMeta } from '../components/BulkAssigneePicker';
import { getAssigneeLabel, seedAssigneeLabels } from '../editors/assigneeLabels';
import { useDebouncedRowSave } from './useDebouncedRowSave';
export type { TableStateHandlers } from './tableState/types';
import type { TableStateHandlers } from './tableState/types';
import { isFieldColumn } from '../types';

import {
  resolveLayoutSeed,
  seedToSlice,
  sanitizeColumns,
  sanitizeRows,
  applyAssigneePaint,
  isDateShiftColumn,
} from './tableState/layoutSeed';

export { resolveLayoutSeed, seedToSlice, isDateShiftColumn } from './tableState/layoutSeed';
import { useRowInteractionHandlers } from './tableState/rowInteractionHandlers';

export type UseTableStateOptions = {
  tableId?: string;
  /** When false, do not sync into the shared Dynamic* view store (e.g. Vendors). Default true. */
  shareState?: boolean;
  /** Resolved layout from API (user override or org default). */
  layoutPrefs?: TablePrefs | null;
  /** Used when neither server nor local layout has a density yet. */
  defaultDensity?: Density;
  /** Feature Builder default rows/page when personal/org layout has no pageSize. */
  featureDefaultPageSize?: number;
  /** Publishes the shared layout when the user clicks Save on the unsaved-changes bar. May reject on failure. */
  onLayoutPrefsChange?: (prefs: TablePrefs) => void | Promise<unknown>;
  onRowUpdate?: (rowId: string, updatedValues: Record<string, unknown>, row: DataRow) => Promise<void> | void;
  onRowDelete?: (rowIds: string[]) => Promise<void> | void;
  /**
   * When set, deleting a row hands it to the page instead of removing it from the table (no undo toast).
   * The page runs its own checks and confirmation, then reloads the rows.
   */
  onDeleteRowRequest?: (row: DataRow) => void;
  /** One call for a whole bulk update. When omitted, each row goes through onRowUpdate. */
  onBulkUpdate?: (items: { rowId: string; values: Record<string, unknown>; row: DataRow }[]) => Promise<void> | void;
  onRefresh?: () => Promise<void> | void;
};

export function useTableState(
  initialColumns: ColumnConfig[],
  initialRows: DataRow[],
  options: UseTableStateOptions = {},
): TableStateHandlers {
  const {
    tableId,
    shareState = true,
    layoutPrefs = null,
    defaultDensity = 'extra-compact',
    featureDefaultPageSize = DEFAULT_LAYOUT_PAGE_SIZE,
    onLayoutPrefsChange,
    onRowUpdate,
    onRowDelete,
    onDeleteRowRequest,
    onBulkUpdate,
  } = options;

  const featureDefaultPageSizeRef = useRef(featureDefaultPageSize);
  featureDefaultPageSizeRef.current = featureDefaultPageSize;

  const [rows, setRows] = useState<DataRow[]>(() =>
    sanitizeRows((shareState ? getSharedRows() : null) ?? initialRows),
  );

  // Cell values whose save has not finished yet. The parent's rows can briefly lag behind (a
  // refresh or another cell's response may arrive first), so these are re-applied on every sync
  // until the save settles. Keyed rowId → colKey → { value, seq }.
  const inFlightRef = useRef<Map<string, Map<string, { value: unknown; seq: number }>>>(new Map());
  const inFlightSeqRef = useRef(0);
  /** Parent/server rows — used to roll back local paint when a save is rejected. */
  const initialRowsRef = useRef(initialRows);
  initialRowsRef.current = initialRows;
  // Cell edits of the row being edited that have not been sent yet. They are saved together as
  // ONE request when the user leaves the row (Enter, clicking another row, or clicking away).
  const cellBatchRef = useRef<{ rowId: string; values: Record<string, unknown>; row: DataRow } | null>(null);
  const applyInFlight = useCallback((source: DataRow[]): DataRow[] => {
    const map = inFlightRef.current;
    const batch = cellBatchRef.current;
    if (!map.size && !batch) return source;
    return source.map((row) => {
      const pending = map.get(row.rowId);
      const batched = batch && batch.rowId === row.rowId ? batch.values : null;
      if ((!pending || !pending.size) && !batched) return row;
      const values = { ...row.values };
      pending?.forEach((entry, key) => {
        values[key] = entry.value;
      });
      if (batched) Object.assign(values, batched);
      return { ...row, values };
    });
  }, []);
  // Starting layout: the saved layout, plus this browser's draft when it is still based on it.
  // Computed once; later schema changes recompute below.
  const [seeds] = useState(() => {
    const schema = sanitizeColumns(initialColumns);
    return {
      current: resolveLayoutSeed(
        schema,
        layoutPrefs,
        tableId,
        defaultDensity,
        'current',
        featureDefaultPageSize,
      ),
      saved: resolveLayoutSeed(
        schema,
        layoutPrefs,
        tableId,
        defaultDensity,
        'saved',
        featureDefaultPageSize,
      ),
      schema,
    };
  });
  /** The page's own column definitions — footer totals are saved as differences from these. */
  const schemaColumnsRef = useRef<ColumnConfig[]>(seeds.schema);
  const [columns, setColumns] = useState<ColumnConfig[]>(() =>
    applyPins(applyAggregations(seeds.schema, seeds.current.columnAggregations), seeds.current.columnPinned),
  );
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  /** The last SAVED layout — "unsaved changes" means the table differs from this. */
  const savedSliceRef = useRef<LayoutSlice>(seedToSlice(seeds.saved, seeds.schema));
  const [savedSig, setSavedSig] = useState(() => layoutSignature(savedSliceRef.current));
  const [layoutSaving, setLayoutSaving] = useState(false);
  const [layoutSaveError, setLayoutSaveError] = useState<string | null>(null);

  const [sort, setSort] = useState<SortConfig[]>([]);
  const [filters, setFilters] = useState<Record<string, FilterValue>>({});
  const [search, setSearch] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(
    () => seeds.current.pageSize || DEFAULT_LAYOUT_PAGE_SIZE,
  );

  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(new Set());
  const [editingCell, setEditingCell] = useState<{ rowId: string; colKey: string } | null>(null);

  const [editingRowIds, setEditingRowIds] = useState<Set<string>>(new Set());
  const [rowDrafts, setRowDrafts] = useState<Record<string, Record<string, unknown>>>({});
  const rowDraftsRef = useRef(rowDrafts);
  rowDraftsRef.current = rowDrafts;
  const [focusedCell, setFocusedCell] = useState<{ rowId: string; colKey: string } | null>(null);
  const [cellAnchor, setCellAnchor] = useState<{ rowId: string; colKey: string } | null>(null);
  const [editSeed, setEditSeed] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; rowId: string } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [pendingEdit, setPendingEdit] = useState<PendingEdit | null>(null);

  const initialSeed = seeds.current;

  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(() => initialSeed.columnWidths);

  const queryClient = useQueryClient();
  const [savedViews, setSavedViews] = useState<SavedView[]>(() => loadSavedViews(tableId));
  const [activeViewId, setActiveViewId] = useState<string | null>(null);

  const viewsQuery = useQuery({
    queryKey: queryKeys.tableViews(tableId),
    queryFn: () => fetchUserTableViews(tableId),
    enabled: Boolean(tableId),
  });

  useEffect(() => {
    if (Array.isArray(viewsQuery.data)) {
      setSavedViews(viewsQuery.data as SavedView[]);
    }
  }, [viewsQuery.data]);

  const persistSavedViews = useCallback(
    (next: SavedView[]) => {
      if (!tableId) return;
      queryClient.setQueryData(queryKeys.tableViews(tableId), next);
      void saveUserTableViews(tableId, next).catch(() => {
        /* keep local cache; next load will resync from server */
      });
    },
    [queryClient, tableId],
  );

  const [columnOrder, setColumnOrder] = useState<string[]>(() => initialSeed.columnOrder);

  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>(
    () => initialSeed.columnVisibility,
  );

  const [highlightedColKey, setHighlightedColKey] = useState<string | null>(null);

  useEffect(() => {
    if (highlightedColKey) {
      const timer = setTimeout(() => {
        setHighlightedColKey(null);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [highlightedColKey]);
  const [transitioningCols, setTransitioningCols] = useState<Record<string, 'show' | 'hide'>>({});

  const [density, setDensity] = useState<Density>(() => initialSeed.density);

  const [conditionalFormats, setConditionalFormats] = useState<ConditionalFormatRule[]>(
    () => seeds.current.conditionalFormats,
  );
  const [recentFormatColors, setRecentFormatColors] = useState<string[]>(() =>
    readPref('recentFormatColors', [], tableId),
  );

  // Sync when parent switches presets (prop identity change) — not on first mount,
  // so we don't clobber rows another view already published this session.
  const skipInitialPropSync = useRef(true);
  const skipInitialRowsSync = useRef(true);
  const layoutPrefsRef = useRef(layoutPrefs);
  layoutPrefsRef.current = layoutPrefs;
  /** Last date×shift template widths from props — only re-apply when the template itself changes. */
  const lastDateShiftTemplateWidthsRef = useRef<Record<string, number>>({});

  // Columns / table identity — reset chrome when schema changes; keep live resize widths.
  useEffect(() => {
    const cleanCols = sanitizeColumns(initialColumns);
    const featurePs = featureDefaultPageSizeRef.current;
    const seed = resolveLayoutSeed(
      cleanCols,
      layoutPrefsRef.current,
      tableId,
      defaultDensity,
      'current',
      featurePs,
    );
    const keySet = new Set(cleanCols.map((c) => c.key));
    // Keep footer totals: saved / draft ones, plus anything changed in this session on columns that still exist.
    const sessionAggs = diffAggregations(columnsRef.current, schemaColumnsRef.current);
    Object.keys(sessionAggs).forEach((k) => {
      if (!keySet.has(k)) delete sessionAggs[k];
    });
    schemaColumnsRef.current = cleanCols;
    setColumns(
      applyPins(applyAggregations(cleanCols, { ...seed.columnAggregations, ...sessionAggs }), seed.columnPinned),
    );
    // The page's schema changed (e.g. a preset switch): re-measure "saved" against the new columns.
    savedSliceRef.current = seedToSlice(
      resolveLayoutSeed(
        cleanCols,
        layoutPrefsRef.current,
        tableId,
        defaultDensity,
        'saved',
        featurePs,
      ),
      cleanCols,
    );
    setSavedSig(layoutSignature(savedSliceRef.current));
    setColumnOrder(seed.columnOrder);
    setColumnVisibility(seed.columnVisibility);
    // Merge: keep in-session (or just-resized) widths; adopt new template when it changes.
    // Preserve sticky chrome cols (__checkbox / __actions) — dropping them forced preset reset.
    setColumnWidths((prev) => {
      const next: Record<string, number> = {};
      ['__checkbox', '__actions'].forEach((k) => {
        if (prev[k] != null) next[k] = prev[k];
        else if (seed.columnWidths[k] != null) next[k] = seed.columnWidths[k];
      });
      keySet.forEach((k) => {
        const col = cleanCols.find((c) => c.key === k);
        const templateW = col?.width;
        if (isDateShiftColumn(col || k) && templateW) {
          const prevTemplate = lastDateShiftTemplateWidthsRef.current[k];
          if (prevTemplate !== undefined && prevTemplate !== templateW) {
            next[k] = templateW;
            return;
          }
        }
        if (prev[k] != null) next[k] = prev[k];
        else if (seed.columnWidths[k] != null) next[k] = seed.columnWidths[k];
        else if (templateW != null) next[k] = templateW;
      });
      return next;
    });
    {
      const seen: Record<string, number> = {};
      cleanCols.forEach((c) => {
        if (isDateShiftColumn(c) && c.width) seen[c.key] = c.width;
      });
      lastDateShiftTemplateWidthsRef.current = seen;
    }
    if (seed.density) setDensity(seed.density);
    if (seed.pageSize > 0) setPageSize(seed.pageSize);
    setSort([]);
    setFilters({});
    setSearch('');
    setSelectedRows(new Set());
    if (skipInitialPropSync.current) {
      skipInitialPropSync.current = false;
      return;
    }
    setRows(sanitizeRows(applyInFlight(initialRows)));
    // initialRows intentionally omitted — row data syncs in the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialColumns, tableId, defaultDensity]);

  // Keep local rows in sync with parent (server / React Query cache). Saves still in flight are
  // re-applied on top, so a lagging parent snapshot cannot blank a cell the user just edited.
  useEffect(() => {
    if (skipInitialRowsSync.current) {
      skipInitialRowsSync.current = false;
      return;
    }
    setRows(sanitizeRows(applyInFlight(initialRows)));
  }, [initialRows, applyInFlight]);

  // Soft-sync accent + date×shift template metadata without fighting interactive resize.
  useEffect(() => {
    setColumns((prev) => {
      let changed = false;
      const next = prev.map((c) => {
        const src = initialColumns.find((ic) => ic.key === c.key);
        const accent = src?.accentColor || undefined;
        const width = src?.width;
        let col = c;
        if ((c.accentColor || undefined) !== accent) {
          col = { ...col, accentColor: accent };
          changed = true;
        }
        // Keep column def width in sync with template for defaults / auto-fit — display uses columnWidths.
        if (isDateShiftColumn(src || c) && width && c.width !== width) {
          col = col === c ? { ...c, width } : { ...col, width };
          changed = true;
        }
        return col;
      });
      return changed ? next : prev;
    });

    setColumnWidths((prev) => {
      let changed = false;
      const next = { ...prev };
      const seen: Record<string, number> = {};
      initialColumns.forEach((c) => {
        if (!isDateShiftColumn(c) || !c.width) return;
        seen[c.key] = c.width;
        const prevTemplate = lastDateShiftTemplateWidthsRef.current[c.key];
        if (prevTemplate === undefined) {
          // First time we see this column: fill only if layout has no width yet.
          if (next[c.key] == null) {
            next[c.key] = c.width;
            changed = true;
          }
        } else if (prevTemplate !== c.width) {
          // Bulk Fields / date-shift template width changed — adopt the new template.
          next[c.key] = c.width;
          changed = true;
        }
        // else: keep the user's resized width
      });
      lastDateShiftTemplateWidthsRef.current = seen;
      return changed ? next : prev;
    });
  }, [initialColumns]);


  /** The layout as it is right now — what Save would store. */
  const currentSlice = useMemo<LayoutSlice>(
    () => ({
      columnOrder,
      columnVisibility,
      columnWidths,
      density,
      columnAggregations: diffAggregations(columns, schemaColumnsRef.current),
      conditionalFormats,
      pageSize,
      columnPinned: pinsOf(columns),
    }),
    [columnOrder, columnVisibility, columnWidths, density, columns, conditionalFormats, pageSize],
  );
  const currentSig = useMemo(() => layoutSignature(currentSlice), [currentSlice]);
  const onLayoutPrefsChangeRef = useRef(onLayoutPrefsChange);
  onLayoutPrefsChangeRef.current = onLayoutPrefsChange;

  /** Unsaved personal changes (only for tables that can save a layout). */
  const layoutDirty = Boolean(onLayoutPrefsChange) && currentSig !== savedSig;
  const layoutChangeSummary = useMemo(
    () => (layoutDirty ? summarizeLayoutChanges(currentSlice, savedSliceRef.current) : []),
    // savedSig stands in for the saved slice (a ref) so the list refreshes after a save
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layoutDirty, currentSlice, savedSig],
  );

  // Unsaved layout stays in memory only. Warn on refresh/close; clear any leftover draft if they leave.
  useEffect(() => {
    if (!layoutDirty) {
      if (tableId) clearTablePrefs(tableId);
      return undefined;
    }
    const warn = (event: BeforeUnloadEvent) => {
      if (tableId) clearTablePrefs(tableId);
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [layoutDirty, tableId]);

  /** Publish shared layout to Mongo (org default). Returns true on success. */
  const saveLayoutChanges = useCallback(async (): Promise<boolean> => {
    const save = onLayoutPrefsChangeRef.current;
    if (!save) return false;
    setLayoutSaving(true);
    setLayoutSaveError(null);
    try {
      await save(pickLayoutSlice(currentSlice as TablePrefs));
      savedSliceRef.current = currentSlice;
      setSavedSig(currentSig);
      clearTablePrefs(tableId);
      return true;
    } catch (error) {
      const message =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Could not save your table changes. Try again.';
      setLayoutSaveError(message);
      return false;
    } finally {
      setLayoutSaving(false);
    }
  }, [currentSlice, currentSig, tableId]);

  /**
   * Adopt Feature Builder default rows/page without marking personal layout dirty.
   * No-op when the user/org already saved a pageSize.
   */
  const adoptFeatureDefaultPageSize = useCallback((nextSize: number) => {
    const n = Math.round(Number(nextSize));
    if (!Number.isFinite(n) || n <= 0) return;
    if (layoutPrefsRef.current?.pageSize) return;
    setPageSize(n);
    const nextSaved = { ...savedSliceRef.current, pageSize: n };
    savedSliceRef.current = nextSaved;
    setSavedSig(layoutSignature(nextSaved));
  }, []);

  /** Throw away unsaved changes and go back to the last saved layout. Returns restored page size. */
  const discardLayoutChanges = useCallback(() => {
    const saved = savedSliceRef.current;
    clearTablePrefs(tableId);
    setColumnOrder(saved.columnOrder || []);
    setColumnVisibility(saved.columnVisibility || {});
    setColumnWidths(saved.columnWidths || {});
    if (saved.density) setDensity(saved.density as Density);
    const restoredPageSize =
      typeof saved.pageSize === 'number' && saved.pageSize > 0
        ? saved.pageSize
        : DEFAULT_LAYOUT_PAGE_SIZE;
    setPageSize(restoredPageSize);
    setConditionalFormats(saved.conditionalFormats || []);
    setColumns((prev) => {
      const schemaTotals = new Map(schemaColumnsRef.current.map((c) => [c.key, c.aggregation]));
      const reset = prev.map((c) => ({ ...c, aggregation: schemaTotals.get(c.key) }));
      return applyPins(applyAggregations(reset, saved.columnAggregations), saved.columnPinned);
    });
    setLayoutSaveError(null);
    return restoredPageSize;
  }, [tableId]);

  // Let the sibling Dynamic* views render composites/formulas built here.
  useEffect(() => {
    if (!shareState) return;
    publishSharedColumns(columns);
  }, [columns, shareState]);

  // Keep parent chrome + sibling views on the same live row set.
  useEffect(() => {
    if (!shareState) return;
    publishSharedRows(rows);
  }, [rows, shareState]);

  // Pick up edits published by List/Card/… without fighting our own publishes.
  useEffect(() => {
    if (!shareState) return undefined;
    return subscribeSharedRows(() => {
      const next = getSharedRows();
      if (!next) return;
      setRows(prev => (prev === next ? prev : next));
    });
  }, [shareState]);

  const [openFilterKey, setOpenFilterKey] = useState<string | null>(null);
  const [activeSidebar, setActiveSidebar] = useState<'columns' | 'construction' | null>(null);
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const [showBulkUpdate, setShowBulkUpdate] = useState(false);
  const [dragColKey, setDragColKey] = useState<string | null>(null);

  // Keep timer refs for pending delete/edit so we can cancel on undo
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Wraps the parent's save so the values stay visible until it settles (see inFlightRef above).
  const trackedRowUpdate = useCallback(
    (rowId: string, updatedValues: Record<string, unknown>, row: DataRow) => {
      if (!onRowUpdate) return undefined;
      const seq = ++inFlightSeqRef.current;
      let rowMap = inFlightRef.current.get(rowId);
      if (!rowMap) {
        rowMap = new Map();
        inFlightRef.current.set(rowId, rowMap);
      }
      Object.entries(updatedValues).forEach(([key, value]) => {
        rowMap!.set(key, { value, seq });
      });
      const release = () => {
        const map = inFlightRef.current.get(rowId);
        if (!map) return;
        // Only drop a key if no newer save for the same cell has started since.
        Object.keys(updatedValues).forEach((key) => {
          if (map.get(key)?.seq === seq) map.delete(key);
        });
        if (!map.size) inFlightRef.current.delete(rowId);
      };
      // Snapshot before the parent's optimistic cache write, which would otherwise be the "previous" value.
      const src = (initialRowsRef.current || []).find(
        (r) => String(r.rowId) === String(rowId) || String(r.id) === String(rowId),
      );
      /** Rejected save must not leave the typed value on screen (e.g. Calling phone conflict). */
      const revertLocalPaint = () => {
        setRows((prev) =>
          prev.map((r) => {
            if (String(r.rowId) !== String(rowId) && String(r.id) !== String(rowId)) return r;
            const values = { ...r.values };
            const rawValues = { ...(r.rawValues || {}) };
            Object.keys(updatedValues).forEach((key) => {
              if (src?.values && Object.prototype.hasOwnProperty.call(src.values, key)) {
                values[key] = src.values[key];
              } else {
                values[key] = '';
              }
              if (src?.rawValues && Object.prototype.hasOwnProperty.call(src.rawValues, key)) {
                rawValues[key] = src.rawValues[key];
              } else {
                delete rawValues[key];
              }
            });
            return { ...r, values, rawValues };
          }),
        );
      };
      // Callers fire-and-forget; the parent reports the error, so a rejection only rolls back.
      let result: Promise<void> | void;
      try {
        result = onRowUpdate(rowId, updatedValues, row);
      } catch {
        release();
        revertLocalPaint();
        return Promise.resolve();
      }
      return Promise.resolve(result).then(
        () => release(),
        () => {
          release();
          revertLocalPaint();
        },
      );
    },
    [onRowUpdate],
  );

  // Latest parent save, read through a ref so the batch helpers below stay stable.
  const trackedRowUpdateRef = useRef(trackedRowUpdate);
  trackedRowUpdateRef.current = trackedRowUpdate;

  /** Send the batched cell edits of one row as a single save. */
  const flushCellBatch = useCallback(() => {
    const batch = cellBatchRef.current;
    if (!batch) return;
    cellBatchRef.current = null;
    void trackedRowUpdateRef.current(batch.rowId, batch.values, batch.row);
  }, []);

  /** Add one finished cell edit to the row's batch (flushes a batch from another row first). */
  const queueCellEdit = useCallback(
    (rowId: string, values: Record<string, unknown>, row: DataRow) => {
      if (cellBatchRef.current && cellBatchRef.current.rowId !== rowId) flushCellBatch();
      const current = cellBatchRef.current;
      cellBatchRef.current = {
        rowId,
        values: { ...(current?.values || {}), ...values },
        row,
      };
    },
    [flushCellBatch],
  );

  // The batch stays open while the user moves between cells of the same row (Tab). It is sent
  // once the editor is no longer on that row (Enter, click elsewhere, or Escape).
  useEffect(() => {
    const batch = cellBatchRef.current;
    if (!batch) return;
    if (editingCell?.rowId === batch.rowId) return;
    flushCellBatch();
  }, [editingCell, flushCellBatch]);

  // Never lose a batch on page close or unmount.
  useEffect(() => {
    const onLeave = () => flushCellBatch();
    window.addEventListener('beforeunload', onLeave);
    return () => {
      window.removeEventListener('beforeunload', onLeave);
      flushCellBatch();
    };
  }, [flushCellBatch]);

  // Coalesce rapid inline edits into one PATCH per row.
  const { queueSave, flushRow, flushAll, cancelRow } = useDebouncedRowSave(
    onRowUpdate ? trackedRowUpdate : undefined,
    450,
  );

  const {
    handleSort,
    handleSetSortDirection,
    handleFilterChange,
    handleSearch,
    handleClearAll,
    handleToggleRowSelect,
    handleSelectAll,
    handleClearSelection,
    handleCellSave,
    handleCellsSave,
    handleRowDraftChange,
    commitRowDraft,
    cancelRowDraft,
    handleEditSelectedRows,
    handleDeleteRow,
    handleUndoDelete,
    handleUndoEdit,
    handleDeleteSelected,
    handleBulkUpdate,
    handleAddRow,
  } = useRowInteractionHandlers({
    rows,
    columns,
    selectedRows,
    setRows,
    setSort,
    setFilters,
    setSearch,
    setSelectedRows,
    setEditingCell,
    setEditingRowIds,
    setRowDrafts,
    rowDraftsRef,
    setContextMenu,
    setPendingDelete,
    setPendingEdit,
    pendingDelete,
    pendingEdit,
    setPage,
    setShowBulkConfirm,
    setShowBulkUpdate,
    deleteTimerRef,
    editTimerRef,
    onRowUpdate: onRowUpdate ? trackedRowUpdate : undefined,
    onRowDelete,
    onDeleteRowRequest,
    onBulkUpdate,
    queueSave,
    flushRow,
    flushAll,
    cancelRow,
    queueCellEdit,
  });

  // ── Column management ──────────────────────────────────────────────────────
  const handleColumnWidthChange = useCallback((key: string, width: number) => {
    const minW = key === '__checkbox' ? 32 : key === '__actions' ? 40 : 50;
    setColumnWidths(prev => ({ ...prev, [key]: Math.max(minW, width) }));
  }, []);

  /** Batch width update (multi-column resize) — one React commit. */
  const handleColumnWidthsChange = useCallback((updates: Record<string, number>) => {
    setColumnWidths((prev) => {
      let changed = false;
      const next = { ...prev };
      Object.entries(updates).forEach(([key, width]) => {
        const minW = key === '__checkbox' ? 32 : key === '__actions' ? 40 : 50;
        const w = Math.max(minW, width);
        if (next[key] !== w) {
          next[key] = w;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, []);

  const handleColumnReorder = useCallback((fromKey: string, toKey: string) => {
    setColumnOrder((prev) => {
      const arr = [...prev];
      const fi = arr.indexOf(fromKey);
      const ti = arr.indexOf(toKey);
      if (fi === -1 || ti === -1) return prev;
      arr.splice(fi, 1);
      arr.splice(ti, 0, fromKey);
      // Created / Modify by & at stay at the far right after any drag.
      return pinAuditColumnsLast(arr);
    });
  }, []);

  const handleToggleColumnVisibility = useCallback((key: string) => {
    const isVisibleNow = columnVisibility[key] !== false;
    const type = isVisibleNow ? 'hide' : 'show';
    
    setTransitioningCols(curr => ({ ...curr, [key]: type }));
    
    if (!isVisibleNow) {
      setHighlightedColKey(key);
    }
    
    setTimeout(() => {
      setTransitioningCols(curr => {
        const next = { ...curr };
        delete next[key];
        return next;
      });
    }, type === 'show' ? 1500 : 400);

    setColumnVisibility(prev => ({ ...prev, [key]: !isVisibleNow }));
  }, [columnVisibility]);

  /** Bulk show/hide (e.g. Center list shift chips). */
  const handlePatchColumnVisibility = useCallback((patch: Record<string, boolean>) => {
    if (!patch || typeof patch !== 'object') return;
    setColumnVisibility((prev) => {
      let changed = false;
      const next = { ...prev };
      Object.entries(patch).forEach(([key, visible]) => {
        if (!key) return;
        const want = Boolean(visible);
        const wasVisible = next[key] !== false;
        if (wasVisible === want) return;
        next[key] = want;
        changed = true;
      });
      return changed ? next : prev;
    });
  }, []);

  const handlePinColumn = useCallback((key: string, pin: 'left' | 'right' | null) => {
    setColumns(prev => prev.map(c => c.key === key ? { ...c, pinned: pin } : c));
  }, []);

  const handlePinColumnsUntil = useCallback((key: string) => {
    setColumns(prev => {
      const idx = prev.findIndex(c => c.key === key);
      if (idx === -1) return prev;
      return prev.map((c, i) => ({
        ...c,
        pinned: i <= idx ? 'left' : (c.pinned === 'left' ? null : c.pinned),
      }));
    });
  }, []);

  // ── Resets ─────────────────────────────────────────────────────────────────
  const handleResetPins = useCallback(() => {
    setColumns(prev => prev.map(c => {
      const initCol = initialColumns.find(ic => ic.key === c.key);
      return { ...c, pinned: initCol ? initCol.pinned : null };
    }));
  }, [initialColumns]);

  const handleResetVisibility = useCallback(() => {
    const keys = initialColumns.map((c) => c.key);
    const schemaDefaults = initialColumns.reduce<Record<string, boolean>>((acc, c) => {
      acc[c.key] = c.visible !== false;
      return acc;
    }, {});
    setColumnVisibility(mergeColumnVisibility(keys, schemaDefaults, null));
  }, [initialColumns]);

  const handleResetOrder = useCallback(() => {
    setColumnOrder(
      pinAuditColumnsLast(
        [...initialColumns].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((c) => c.key),
      ),
    );
  }, [initialColumns]);

  const handleResetWidths = useCallback(() => {
    const w: Record<string, number> = {};
    initialColumns.forEach((c) => {
      if (c.width) w[c.key] = c.width;
    });
    setColumnWidths(w);
    setColumns((prev) =>
      prev.map((c) => {
        const src = initialColumns.find((ic) => ic.key === c.key);
        const width = src?.width ?? c.width;
        return width && c.width !== width ? { ...c, width } : c;
      }),
    );
  }, [initialColumns]);

  const handleFactoryReset = useCallback(() => {
    const clean = sanitizeColumns(initialColumns);
    const w: Record<string, number> = {};
    clean.forEach((c) => {
      if (c.width) w[c.key] = c.width;
    });
    setColumns(clean);
    setSort([]);
    setFilters({});
    setSearch('');
    setColumnWidths(w);
    setColumnVisibility(
      mergeColumnVisibility(
        clean.map((c) => c.key),
        clean.reduce<Record<string, boolean>>((acc, c) => {
          acc[c.key] = c.visible !== false;
          return acc;
        }, {}),
        null,
      ),
    );
    setColumnOrder(pinAuditColumnsLast(clean.map((c) => c.key)));
    localStorage.removeItem(TABLE_PREFS_KEY);
    setActiveViewId(null);
  }, [initialColumns]);

  const {
    handleAddCompositeColumn,
    handleAddCompositeColumnAndContinue,
    handleDeleteCompositeColumn,
    handleUpdateCompositeColumn,
  } = createCompositeColumnHandlers(setColumns, setColumnOrder, setColumnWidths, setColumnVisibility);

  const {
    handleSaveView,
    handleLoadView,
    handleDeleteView,
  } = createSavedViewHandlers(
    savedViews,
    activeViewId,
    columnOrder,
    columnVisibility,
    columnWidths,
    filters,
    sort,
    setSavedViews,
    setActiveViewId,
    setColumnOrder,
    setColumnVisibility,
    setColumnWidths,
    setFilters,
    setSort,
    tableId,
    persistSavedViews,
  );

  const {
    handleAddConditionalFormat,
    handleUpdateConditionalFormat,
    handleDeleteConditionalFormat,
    handleToggleConditionalFormat,
    handlePushRecentFormatColor,
  } = createConditionalFormatHandlers(setConditionalFormats, setRecentFormatColors);

  const handleAddFormulaColumn = useCallback((col: ColumnConfig) => {
    setColumns(prev => [...prev, col]);
    setColumnOrder(prev => {
      const idx = prev.findIndex(k => k === col.key);
      if (idx === -1) {
        return [...prev, col.key];
      }
      return prev;
    });
    setColumnWidths(prev => ({ ...prev, [col.key]: col.width ?? 180 }));
    setColumnVisibility(prev => ({ ...prev, [col.key]: true }));
  }, []);

  const handleUpdateFormulaColumn = useCallback((oldKey: string, newCol: ColumnConfig) => {
    setColumns(prev => prev.map(c => c.key === oldKey ? newCol : c));
  }, []);

  const handleUpdateColumnAggregation = useCallback((colKey: string, agg: AggregationType | undefined) => {
    setColumns(prev => prev.map(c => c.key === colKey ? { ...c, aggregation: agg } : c));
  }, []);

  const handleUpdateColumnProp = useCallback((colKey: string, prop: string, value: unknown) => {
    setColumns(prev => prev.map(c => c.key === colKey ? { ...c, [prop]: value } : c));
  }, []);

  const handleToggleExpandRow = useCallback((rowId: string) => {
    setExpandedRowIds(prev => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  }, []);

  return {
    rows, setRows, columns, setColumns,
    sort, filters, search,
    handleSort, handleSetSortDirection, handleFilterChange, handleSearch, handleClearAll,
    page, pageSize, setPage, setPageSize,
    selectedRows, handleToggleRowSelect, handleSelectAll, handleClearSelection,
    expandedRowIds, handleToggleExpandRow,
    editingCell, setEditingCell,
    editingRowIds, setEditingRowIds,
    rowDrafts, setRowDrafts,
    focusedCell,
    setFocusedCell,
    cellAnchor,
    setCellAnchor,
    editSeed,
    setEditSeed,
    handleRowDraftChange, commitRowDraft, cancelRowDraft,
    handleEditSelectedRows, handleCellSave, handleCellsSave,
    handleDeleteRow, handleUndoDelete, handleDeleteSelected, handleAddRow,
    contextMenu, setContextMenu,
    pendingDelete, setPendingDelete,
    pendingEdit, setPendingEdit, handleUndoEdit,
    columnWidths, columnOrder, columnVisibility, highlightedColKey, transitioningCols,
    handleColumnWidthChange, handleColumnWidthsChange, handleColumnReorder,
    handleToggleColumnVisibility, handlePatchColumnVisibility, handlePinColumn, handlePinColumnsUntil, handleAddCompositeColumn, handleAddCompositeColumnAndContinue,
    handleDeleteCompositeColumn, handleUpdateCompositeColumn,
    handleResetPins, handleResetVisibility, handleResetOrder, handleResetWidths, handleFactoryReset,
    openFilterKey, setOpenFilterKey,
    density, setDensity,
    activeSidebar, setActiveSidebar,
    showBulkConfirm, setShowBulkConfirm,
    showBulkUpdate, setShowBulkUpdate, handleBulkUpdate,
    dragColKey, setDragColKey,
    savedViews, activeViewId, handleSaveView, handleLoadView, handleDeleteView,
    handleUpdateColumnAggregation,
    handleUpdateColumnProp,
    layoutDirty, layoutSaving, layoutSaveError, layoutChangeSummary, saveLayoutChanges, discardLayoutChanges,
    adoptFeatureDefaultPageSize,
    handleAddFormulaColumn,
    handleUpdateFormulaColumn,
    conditionalFormats,
    recentFormatColors,
    handleAddConditionalFormat,
    handleUpdateConditionalFormat,
    handleDeleteConditionalFormat,
    handleToggleConditionalFormat,
    handlePushRecentFormatColor,
  };

}
