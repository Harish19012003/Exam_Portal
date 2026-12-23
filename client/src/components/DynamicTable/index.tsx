import { useCallback, useEffect, useState, useMemo, useRef } from 'react';
// Dynamic Table Root Component

import { COLUMN_CONFIG, MOCK_ROWS } from './tableData';
import { useTableState } from './hooks/useTableState';
import { useDynamicTableFeedback } from './hooks/useDynamicTableFeedback';
import { useProcessedRows } from './hooks/useProcessedRows';
import { useVirtualRows } from './hooks/useVirtualRows';
import { useKeyboardNav } from './hooks/useKeyboardNav';
import { useVisibleColumns } from './hooks/useVisibleColumns';
import { useFocusScroll } from './hooks/useFocusScroll';
import {
  exportToCSV,
  exportToExcel,
  exportToPDF,
  exportToJSON,
  copyToClipboardTSV,
  handlePrint,
} from './export';
import { buildCalculationsClipboardText } from './utils/formatAggregation';
import { getTableTheme } from './utils/tableTheme';
import { readAggFooterExpanded, writeAggFooterExpanded } from './utils/prefsStorage';
import { TableToolbar } from './components/TableToolbar';
import { TableShortcuts } from './components/TableShortcuts';
import { useSummaryChipsStore, pruneSummaryChipsToColumnKeys } from '../DynamicData/summaryChipsStore';
import { useQuickFiltersStore, pruneQuickFilterFieldsToColumnKeys } from '../DynamicData/quickFiltersStore';
import {
  absorbSetFilterValues,
  columnUsesSetFilter,
  countsRecordFromMemory,
  optionsFromDistinctSet,
  type SetFilterFieldMemory,
  type SetFilterKnown,
} from '../DynamicData/filterOptions';
import {
  SummaryChipsChromeProvider,
} from '../DynamicData/SummaryChipsChrome';
import { DynamicTableSummaryStrip } from './components/DynamicTableSummaryStrip';
import { useSharedViewFeatures } from '../DynamicData/sharedViewFeaturesStore';
import { DynamicTableGrid } from './DynamicTableGrid';
import { DynamicTableOverlays } from './DynamicTableOverlays';

import { useTableFeatureConfig } from './hooks/useTableFeatureConfig';


import type { RowActionsConfig, TableFeaturesConfig, DataRow, FilterValue } from './types';
import { resolveTableColors, tableColorStyle } from './utils/tableColors';
import { statusColorStyle } from './utils/statusColors';
import { DEFAULT_FEATURES, DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS, ROW_HEIGHT_MAX_PX, ROW_HEIGHT_MIN_PX, resolveActionsColumnWidthPx, resolveGridLines } from './types';

import type { DynamicTableProps, DynamicTableVisibilityApi, TablePermissions } from './dynamicTableTypes';
export type { DynamicTableProps, DynamicTableVisibilityApi, TablePermissions } from './dynamicTableTypes';

import { CenterInfoClickContext } from './CenterInfoClickContext';

export { TableSkeleton } from './components/TableSkeleton';

export function DynamicTable({
  isDarkMode,
  initialColumns,
  initialRows,
  features,
  enableFeatureBuilder = true,
  tableId,
  shareState = true,
  usePortalFeatures = false,
  onFeaturesChange,
  onSaveFeatures,
  isSavingFeatures = false,
  featuresDirty = false,
  layoutPrefs = null,
  defaultDensity,
  onLayoutPrefsChange,
  onSaveLayoutAsDefault,
  onResetLayoutToDefault,
  canSaveLayoutAsDefault = false,
  hasUserLayoutOverride = false,
  onRowUpdate,
  onRowDelete,
  onInsertRow,
  onBulkUpdate,
  onBulkUpdateByScope,
  onRowDeleteByScope,
  onRefresh,
  onEditRow,
  onDeleteRowRequest,
  onImportRows: onImportRowsProp,
  importMatchKeys,
  importDefaultMatchKey,
  importMatchCompositeKeys,
  importExistingRows,
  importAllowReplaceAll = false,
  importModalColumns,
  importScopeLabel,
  importScopeHint,
  importScopeHelp,
  onExploreRow,
  onDuplicateRow: onDuplicateRowProp,
  showAddRow,
  permissions,
  serverPagination,
  rowsFetching = false,
  getExportRows,
  visibilityApiRef,
  onVisibilityApiReady,
  onCenterInfoOpen = null,
  activeUsers,
  currentUserId,
}: DynamicTableProps) {
  const allow = (key: keyof TablePermissions) => permissions?.[key] !== false;
  const onImportRows = allow('import') ? onImportRowsProp : undefined;
  const onDuplicateRow = allow('create') ? onDuplicateRowProp : undefined;
  const resolvedFeatures = useMemo(() => {
    const base = { ...DEFAULT_FEATURES, ...(features || {}) };
    if (typeof showAddRow === 'boolean') {
      base.enableAddRow = showAddRow;
    }
    // Add Column removed from Feature Builder and table chrome.
    base.enableAddColumn = false;
    return base;
  }, [features, showAddRow]);

  const resolvedInitialColumns = initialColumns ?? COLUMN_CONFIG;
  const featureDefaultPageSize =
    Number(resolvedFeatures.defaultPageSize) > 0
      ? Number(resolvedFeatures.defaultPageSize)
      : DEFAULT_PAGE_SIZE;
  const state = useTableState(
    resolvedInitialColumns,
    (initialRows as DataRow[]) ?? MOCK_ROWS,
    {
      tableId,
      shareState,
      layoutPrefs,
      defaultDensity,
      featureDefaultPageSize,
      onLayoutPrefsChange,
      onRowUpdate,
      onRowDelete,
      onDeleteRowRequest,
      onBulkUpdate,
      onRefresh,
    },
  );

  // Warn before refresh/close when Feature Builder changes are unpublished.
  // Layout dirty uses the same browser prompt from useTableState (and clears any draft on leave).
  useEffect(() => {
    if (!featuresDirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [featuresDirty]);

  /**
   * Prefer live `columnWidths` (incl. user resize). Only fill missing date×shift
   * keys from the template — never overwrite a resized width.
   */
  const effectiveColumnWidths = useMemo(() => {
    const next = { ...state.columnWidths };
    const fillMissingTemplate = (cols: typeof resolvedInitialColumns) => {
      (cols || []).forEach((c) => {
        const isDs =
          Boolean((c as { dateShiftTemplate?: boolean }).dateShiftTemplate) ||
          String(c.key || '').toLowerCase().startsWith('ds_');
        if (!isDs || !c.width) return;
        if (next[c.key] == null) next[c.key] = c.width;
      });
    };
    fillMissingTemplate(state.columns);
    fillMissingTemplate(resolvedInitialColumns);
    return next;
  }, [state.columnWidths, state.columns, resolvedInitialColumns]);

  const columnVisibilityLiveRef = useRef(state.columnVisibility);
  columnVisibilityLiveRef.current = state.columnVisibility;
  const onVisibilityApiReadyRef = useRef(onVisibilityApiReady);
  onVisibilityApiReadyRef.current = onVisibilityApiReady;
  useEffect(() => {
    if (!visibilityApiRef) return undefined;
    visibilityApiRef.current = {
      getVisibility: () => columnVisibilityLiveRef.current || {},
      patchVisibility: (patch) => state.handlePatchColumnVisibility(patch),
    };
    onVisibilityApiReadyRef.current?.();
    return () => {
      visibilityApiRef.current = null;
    };
  }, [visibilityApiRef, state.handlePatchColumnVisibility]);

  const [editingRecordSidebarRow, setEditingRecordSidebarRow] = useState<DataRow | null>(null);
  const [detailModalRow, setDetailModalRow] = useState<DataRow | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importBgJob, setImportBgJob] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);

  const handleOpenRecordSidebar = useCallback((row: DataRow) => {
    setEditingRecordSidebarRow(row);
  }, []);

  const handleOpenRecordModal = useCallback((row: DataRow) => {
    setDetailModalRow(row);
  }, []);

  const summaryChipsStore = useSummaryChipsStore();
  const quickFiltersStore = useQuickFiltersStore();
  const sharedViewFeatures = useSharedViewFeatures();

  const quickFieldKeySet = useMemo(
    () => new Set(quickFiltersStore.enabled ? quickFiltersStore.fieldKeys : []),
    [quickFiltersStore.enabled, quickFiltersStore.fieldKeys],
  );

  /** One filter value per field: quick-bar fields are owned by the quick-filters store. */
  const handleSyncedFilterChange = useCallback(
    (colKey: string, filter: FilterValue | null) => {
      let nextHeaderFilters: Record<string, FilterValue> = { ...state.filters };
      if (quickFieldKeySet.has(colKey)) {
        quickFiltersStore.setValue(colKey, filter);
        if (state.filters[colKey]) {
          state.handleFilterChange(colKey, null);
          delete nextHeaderFilters[colKey];
        }
      } else {
        state.handleFilterChange(colKey, filter);
        if (filter === null) delete nextHeaderFilters[colKey];
        else nextHeaderFilters[colKey] = filter;
      }
      // Server-paginated exams: filters must hit the API (full dataset), not only this page.
      if (serverPagination?.onFiltersChange) {
        const forServer = { ...nextHeaderFilters };
        if (quickFiltersStore.enabled) {
          quickFiltersStore.fieldKeys.forEach((key) => {
            delete forServer[key];
          });
          Object.assign(forServer, quickFiltersStore.activeFilters);
          if (quickFieldKeySet.has(colKey)) {
            if (filter === null) delete forServer[colKey];
            else forServer[colKey] = filter;
          }
        }
        serverPagination.onFiltersChange(forServer);
        serverPagination.onPageChange?.(1);
      }
    },
    [
      quickFieldKeySet,
      quickFiltersStore,
      state.filters,
      state.handleFilterChange,
      serverPagination,
    ],
  );

  const handleFilterColumn = useCallback(
    (key: string, value: any) => {
      if (value !== undefined && value !== null) {
        handleSyncedFilterChange(key, { op: 'equals', value });
      }
    },
    [handleSyncedFilterChange],
  );

  const handleToggleColumnVis = useCallback((key: string) => {
    state.handleToggleColumnVisibility(key);
  }, [state.handleToggleColumnVisibility]);

  const handleSortColumn = useCallback((key: string) => {
    state.handleSort(key, false);
  }, [state.handleSort]);

  const featureConfig = useTableFeatureConfig({
    isDarkMode,
    initialFeatures: resolvedFeatures,
    onOpenRecordSidebar: handleOpenRecordSidebar,
    onOpenRecordModal: handleOpenRecordModal,
    onFilterColumn: handleFilterColumn,
    onToggleColumnVis: handleToggleColumnVis,
    onSortColumn: handleSortColumn,
  });

  const sharedToolbarFlags = {
    enableSearch: sharedViewFeatures.flags.enableSearch,
    enableRefresh: sharedViewFeatures.flags.enableRefresh,
    enableExport: sharedViewFeatures.flags.enableExport,
    enableFullScreen: sharedViewFeatures.flags.enableFullScreen,
    enableDensity: sharedViewFeatures.flags.enableDensity,
  };

  /** Portal pages (Exams): published `features` win. Feature Builder still edits live stores. */
  const lockToPortalProps = usePortalFeatures && !enableFeatureBuilder;

  const baseFeatures = useMemo(
    () => {
      const source = enableFeatureBuilder ? featureConfig.resolvedFeatures : resolvedFeatures;
      if (lockToPortalProps) {
        return {
          ...DEFAULT_FEATURES,
          ...source,
          enableSearch: Boolean(source.enableSearch),
          enableRefresh: Boolean(source.enableRefresh),
          enableExport: Boolean(source.enableExport),
          enableFullScreen: Boolean(source.enableFullScreen),
          enableDensity: Boolean(source.enableDensity),
          enableSummaryChips: Boolean(source.enableSummaryChips),
          enableQuickFilters: Boolean(source.enableQuickFilters),
          summaryChips: Array.isArray(source.summaryChips) ? source.summaryChips : [],
          selectionColumn: {
            ...DEFAULT_FEATURES.selectionColumn,
            ...source?.selectionColumn,
          },
          rowActions: {
            ...DEFAULT_FEATURES.rowActions,
            ...source?.rowActions,
          },
          gridLines: resolveGridLines(source?.gridLines),
        };
      }
      return {
        ...DEFAULT_FEATURES,
        ...source,
        // Shared stores are canonical across every Dynamic* view.
        ...sharedToolbarFlags,
        enableSummaryChips: summaryChipsStore.enabled,
        enableQuickFilters: quickFiltersStore.enabled,
        summaryChips: summaryChipsStore.chips,
        selectionColumn: {
          ...DEFAULT_FEATURES.selectionColumn,
          ...source?.selectionColumn,
        },
        rowActions: {
          ...DEFAULT_FEATURES.rowActions,
          ...source?.rowActions,
        },
        gridLines: resolveGridLines(source?.gridLines),
      };
    },
    [
      enableFeatureBuilder,
      lockToPortalProps,
      featureConfig.resolvedFeatures,
      resolvedFeatures,
      sharedToolbarFlags.enableSearch,
      sharedToolbarFlags.enableRefresh,
      sharedToolbarFlags.enableExport,
      sharedToolbarFlags.enableFullScreen,
      sharedToolbarFlags.enableDensity,
      summaryChipsStore.enabled,
      summaryChipsStore.chips,
      quickFiltersStore.enabled,
    ],
  );

  const permissionKey = ['create', 'edit', 'delete', 'import', 'export', 'recordSidebar']
    .map((k) => (allow(k as keyof TablePermissions) ? 1 : 0))
    .join('');
  const activeFeatures = useMemo(() => {
    if (!permissions) return baseFeatures;
    return {
      ...baseFeatures,
      enableAddRow: baseFeatures.enableAddRow && allow('create'),
      enableExport: baseFeatures.enableExport && allow('export'),
      enableImport: baseFeatures.enableImport && allow('import'),
      enableBulkActions: baseFeatures.enableBulkActions && (allow('edit') || allow('delete')),
      rowActions: {
        ...baseFeatures.rowActions,
        showRecordSidebar: baseFeatures.rowActions?.showRecordSidebar !== false && allow('recordSidebar'),
        showEdit: baseFeatures.rowActions?.showEdit !== false && allow('edit'),
        showDelete: baseFeatures.rowActions?.showDelete !== false && allow('delete'),
        showDuplicate: Boolean(baseFeatures.rowActions?.showDuplicate) && allow('create'),
        customButtons: (baseFeatures.rowActions?.customButtons || []).filter((btn) => {
          if (btn.action === 'edit') return allow('edit');
          if (btn.action === 'delete') return allow('delete');
          return true;
        }),
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseFeatures, permissionKey]);

  // Apply Feature Builder default rows/page when it changes — without a false "unsaved" bar.
  // Personal/org saved layout pageSize still wins (adoptFeatureDefaultPageSize no-ops then).
  // When serverPagination is on, the parent owns page size (do not call onPageSizeChange(20)
  // after the parent already resolved layout pageSize 100 — that caused a double rows fetch).
  const defaultPageSize = Number(activeFeatures.defaultPageSize);
  useEffect(() => {
    if (!(PAGE_SIZE_OPTIONS as readonly number[]).includes(defaultPageSize)) return;
    if (layoutPrefs?.pageSize) return;
    if (serverPagination) return;
    state.adoptFeatureDefaultPageSize(defaultPageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultPageSize, layoutPrefs?.pageSize, Boolean(serverPagination)]);

  useEffect(() => {
    if (!onFeaturesChange || !enableFeatureBuilder) return undefined;
    const timer = window.setTimeout(() => {
      const enabled = Boolean(quickFiltersStore.enabled);
      const prevEnabled = Boolean(baseFeatures.enableQuickFilters);
      const keys = quickFiltersStore.fieldKeys;
      const prev = Array.isArray(baseFeatures.quickFilterFieldKeys)
        ? baseFeatures.quickFilterFieldKeys
        : [];
      const keysSame = prev.length === keys.length && prev.every((k, i) => k === keys[i]);
      // Skip no-op syncs so load/prune does not flash a false "Publish for everyone" bar.
      if (enabled === prevEnabled && keysSame) return;
      onFeaturesChange({
        ...baseFeatures,
        enableQuickFilters: enabled,
        quickFilterFieldKeys: keys,
      } as TableFeaturesConfig);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    enableFeatureBuilder,
    onFeaturesChange,
    baseFeatures,
    quickFiltersStore.enabled,
    quickFiltersStore.fieldKeys,
  ]);

  // Drop chip / quick-filter fields that no longer exist on this table.
  useEffect(() => {
    const keys = state.columns.map((c) => c.key);
    pruneSummaryChipsToColumnKeys(keys);
    pruneQuickFilterFieldsToColumnKeys(keys);
  }, [state.columns]);

  const theme = useMemo(() => getTableTheme(isDarkMode), [isDarkMode]);
  const gridLines = resolveGridLines(activeFeatures.gridLines);
  const tableColors = resolveTableColors(activeFeatures.tableColors, isDarkMode);
  const statusThemeStyle = statusColorStyle(activeFeatures.statusColors);
  const { showSuccess, showNotice } = useDynamicTableFeedback(state);

  // When a field joins/leaves the quick-filter bar, migrate its value so both UIs stay in sync.
  const prevQuickKeysRef = useRef<string[]>([]);
  useEffect(() => {
    if (!quickFiltersStore.enabled) {
      prevQuickKeysRef.current = [];
      return;
    }
    const keys = quickFiltersStore.fieldKeys;
    const prev = prevQuickKeysRef.current;
    const added = keys.filter(k => !prev.includes(k));
    const removed = prev.filter(k => !keys.includes(k));
    added.forEach(key => {
      const tv = state.filters[key];
      if (tv) {
        quickFiltersStore.setValue(key, tv);
        state.handleFilterChange(key, null);
      }
    });
    removed.forEach(key => {
      const qv = quickFiltersStore.values[key];
      if (qv) {
        state.handleFilterChange(key, qv);
        quickFiltersStore.setValue(key, null);
      }
    });
    prevQuickKeysRef.current = keys;
  }, [quickFiltersStore.enabled, quickFiltersStore.fieldKeys]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Header + panels: table filters ∪ quick-bar values for shared fields. */
  const displayFilters = useMemo(() => {
    const result = { ...state.filters };
    if (quickFiltersStore.enabled) {
      quickFiltersStore.fieldKeys.forEach(key => {
        delete result[key];
        const v = quickFiltersStore.values[key];
        if (v) result[key] = v;
      });
    }
    return result;
  }, [
    state.filters,
    quickFiltersStore.enabled,
    quickFiltersStore.fieldKeys,
    quickFiltersStore.values,
  ]);

  const mergedFilters = useMemo(() => {
    const result = { ...state.filters };
    if (quickFiltersStore.enabled) {
      quickFiltersStore.fieldKeys.forEach(key => {
        delete result[key];
      });
      Object.assign(result, quickFiltersStore.activeFilters);
    }
    return result;
  }, [
    state.filters,
    quickFiltersStore.enabled,
    quickFiltersStore.fieldKeys,
    quickFiltersStore.activeFilters,
  ]);

  // Stable set-filter options + counts: absorb each row once; do not shrink after Apply.
  const setFilterMemoryRef = useRef<Map<string, SetFilterFieldMemory>>(new Map());
  const setFilterScopeRef = useRef(String(tableId || 'anon'));
  const [setFilterGen, setSetFilterGen] = useState(0);
  const setFilterScope = String(tableId || 'anon');
  useEffect(() => {
    if (setFilterScopeRef.current === setFilterScope) return;
    setFilterScopeRef.current = setFilterScope;
    setFilterMemoryRef.current = new Map();
    setSetFilterGen((g) => g + 1);
  }, [setFilterScope]);
  useEffect(() => {
    const keys = state.columns.filter(columnUsesSetFilter).map((c) => c.key);
    if (absorbSetFilterValues(setFilterMemoryRef.current, state.rows, keys)) {
      setSetFilterGen((g) => g + 1);
    }
  }, [state.rows, state.columns]);
  const serverFilterFacets = serverPagination?.filterFacets;
  const setFilterKnownByKey = useMemo(() => {
    const out: Record<string, SetFilterKnown> = {};
    const keys = new Set<string>([
      ...setFilterMemoryRef.current.keys(),
      ...Object.keys(serverFilterFacets || {}),
    ]);
    keys.forEach((key) => {
      const mem = setFilterMemoryRef.current.get(key);
      const selected = mergedFilters[key];
      const extra =
        selected?.op === 'in' && Array.isArray(selected.value)
          ? (selected.value as string[])
          : undefined;
      const facetCounts = serverFilterFacets?.[key];
      const useFacets =
        facetCounts && typeof facetCounts === 'object' && Object.keys(facetCounts).length > 0;
      const valueIter = useFacets
        ? Object.keys(facetCounts)
        : mem
          ? mem.counts.keys()
          : [];
      out[key] = {
        values: optionsFromDistinctSet(valueIter, extra),
        counts: useFacets ? facetCounts : countsRecordFromMemory(mem),
      };
    });
    return out;
  }, [setFilterGen, mergedFilters, serverFilterFacets]);

  const handleClearAllSynced = useCallback(() => {
    state.handleClearAll();
    if (serverPagination?.onSearchChange) serverPagination.onSearchChange('');
    if (serverPagination?.onFiltersChange) {
      serverPagination.onFiltersChange({});
      serverPagination.onPageChange?.(1);
    }
    if (quickFiltersStore.enabled) quickFiltersStore.clearValues();
  }, [state.handleClearAll, quickFiltersStore, serverPagination]);

  const page = serverPagination?.page ?? state.page;
  const pageSize = serverPagination?.pageSize ?? state.pageSize;
  // Keep layout dirty-tracking in sync when the parent owns paging (exam explore, etc.).
  const handlePageSizeChange = (size: number) => {
    state.setPageSize(size);
    if (serverPagination?.onPageSizeChange) {
      serverPagination.onPageSizeChange(size);
    }
  };
  const handlePageChange = serverPagination?.onPageChange ?? state.setPage;
  const serverSearchActive = Boolean(serverPagination?.onSearchChange);
  const serverFiltersActive = Boolean(serverPagination?.onFiltersChange);
  const parentDateShiftSig = serverFiltersActive
    ? JSON.stringify({
        exam_date: serverPagination?.filters?.exam_date ?? null,
        exam_shift: serverPagination?.filters?.exam_shift ?? null,
      })
    : '';
  useEffect(() => {
    if (!serverFiltersActive) return;
    (['exam_date', 'exam_shift'] as const).forEach((key) => {
      const next = (serverPagination?.filters?.[key] as FilterValue | undefined) ?? null;
      const current = state.filters[key] ?? null;
      if (JSON.stringify(current) !== JSON.stringify(next)) {
        state.handleFilterChange(key, next);
      }
    });
  }, [parentDateShiftSig, serverFiltersActive]); // eslint-disable-line react-hooks/exhaustive-deps
  const toolbarSearch = serverSearchActive
    ? String(serverPagination?.search ?? '')
    : state.search;
  const handleToolbarSearch = useCallback(
    (s: string) => {
      if (serverPagination?.onSearchChange) {
        serverPagination.onSearchChange(s);
        return;
      }
      state.handleSearch(s);
    },
    [serverPagination, state.handleSearch],
  );

  const { filteredRows, paginatedRows, filteredCount, totalCount, totalPages, aggregations } =
    useProcessedRows(
      state.rows,
      state.columns,
      mergedFilters,
      state.sort,
      toolbarSearch,
      page,
      pageSize,
      state.columnVisibility,
      serverPagination ? serverPagination.totalRowCount : null,
      serverSearchActive,
      serverFiltersActive,
    );

  const customRowHeight = Number(activeFeatures.rowHeight) || 0;
  const rowHeight = customRowHeight > 0
    ? Math.min(ROW_HEIGHT_MAX_PX, Math.max(ROW_HEIGHT_MIN_PX, Math.round(customRowHeight)))
    // Compact/extra-compact leave room for an inset editor ring without clipping.
    : state.density === 'extra-compact' ? 36 : state.density === 'compact' ? 52 : state.density === 'comfortable' ? 80 : state.density === 'spacious' ? 96 : state.density === 'extra-spacious' ? 120 : 64;

  const [isFooterExpanded, setIsFooterExpanded] = useState(() => readAggFooterExpanded(tableId));
  const [activeFooterDropdown, setActiveFooterDropdown] = useState<string | null>(null);

  useEffect(() => {
    setIsFooterExpanded(readAggFooterExpanded(tableId));
  }, [tableId]);

  const toggleFooterExpanded = useCallback(() => {
    setIsFooterExpanded((prev) => {
      const next = !prev;
      writeAggFooterExpanded(next, tableId);
      return next;
    });
  }, [tableId]);
  const [isSaving, setIsSaving] = useState(false);
  const [filterAnchorRect, setFilterAnchorRect] = useState<DOMRect | null>(null);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [iconPickerTarget, setIconPickerTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!activeFooterDropdown) return;
    const handleClickOutside = () => setActiveFooterDropdown(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [activeFooterDropdown]);

  const onScrollExtra = useCallback(() => {
    state.setOpenFilterKey(null);
    state.setContextMenu(null);
  }, [state.setOpenFilterKey, state.setContextMenu]);

  const { scrollWrapperRef, virtualRows, paddingTop, paddingBottom, handleScroll } =
    useVirtualRows({ paginatedRows, rowHeight, onScrollExtra });

  const { visibleColumns, stickyOffsets, totalWidth, CHECKBOX_WIDTH, ACTIONS_WIDTH } =
    useVisibleColumns({
      columns: state.columns,
      columnOrder: state.columnOrder,
      columnVisibility: state.columnVisibility,
      transitioningCols: state.transitioningCols,
      columnWidths: effectiveColumnWidths,
      enableRowSelection: activeFeatures.enableRowSelection,
      enableActionsColumn: activeFeatures.enableActionsColumn,
      enableAddColumn: activeFeatures.enableAddColumn,
      enableSubRows: activeFeatures.enableSubRows,
      selectionColumn: activeFeatures.selectionColumn,
      rowActions: activeFeatures.rowActions,
    });

  const displayColumns = visibleColumns;
  const displayRows = virtualRows;

  const exportColumns = useMemo(() => {
    return state.columnOrder
      .map(key => state.columns.find(c => c.key === key))
      .filter((c): c is NonNullable<typeof c> => Boolean(c) && state.columnVisibility[c!.key] !== false);
  }, [state.columnOrder, state.columns, state.columnVisibility]);

  /** Prefer parent-provided full filtered set when this table only holds one server page. */
  const resolveExportRows = useCallback(async () => {
    if (typeof getExportRows === 'function') {
      const rows = await getExportRows();
      return Array.isArray(rows) ? rows : filteredRows;
    }
    return filteredRows;
  }, [getExportRows, filteredRows]);

  const runExport = useCallback(
    async (exportFn: (rows: DataRow[], cols: typeof exportColumns) => void | Promise<void>) => {
      const rows = await resolveExportRows();
      await exportFn(rows, exportColumns);
    },
    [resolveExportRows, exportColumns],
  );

  /**
   * Bulk Import column order = what the user sees in the table: pinned-left, normal, pinned-right
   * (same arrangement as the grid), then hidden columns last so pasting a copy of the visible
   * table lines up column-for-column.
   * Pages can pass `importModalColumns` when the grid itself is not editable (e.g. Users).
   */
  const importColumns = useMemo(() => {
    if (Array.isArray(importModalColumns) && importModalColumns.length) return importModalColumns;
    const shown = new Set(visibleColumns.map((c) => c.key));
    const rest = state.columnOrder
      .map((key) => state.columns.find((c) => c.key === key))
      .filter((c): c is NonNullable<typeof c> => Boolean(c) && !shown.has(c!.key));
    const restKeys = new Set(rest.map((c) => c.key));
    const orphans = state.columns.filter((c) => !shown.has(c.key) && !restKeys.has(c.key));
    return [...visibleColumns, ...rest, ...orphans];
  }, [importModalColumns, visibleColumns, state.columnOrder, state.columns]);

  const handleOpenFilter = useCallback(
    (key: string, rect: DOMRect) => {
      setFilterAnchorRect(rect);
      state.setOpenFilterKey(key);
    },
    [state.setOpenFilterKey],
  );


  const handlePinColumn = useCallback((key: string, pin: 'left' | 'right' | null) => {
    state.handlePinColumn(key, pin);
  }, [state.handlePinColumn]);

  const handlePinColumnsUntil = useCallback((key: string) => {
    state.handlePinColumnsUntil(key);
  }, [state.handlePinColumnsUntil]);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, rowId: string) => {
      e.preventDefault();
      if (activeFeatures.enableContextMenu !== false) {
        state.setContextMenu({ x: e.clientX, y: e.clientY, rowId });
      }
    },
    [activeFeatures.enableContextMenu, state.setContextMenu],
  );

  const handleContextEdit = useCallback(() => {
    if (!state.contextMenu) return;
    const rowId = state.contextMenu.rowId;
    if (onEditRow) {
      const target = state.rows.find(r => r.rowId === rowId);
      state.setContextMenu(null);
      if (target) onEditRow(target);
      return;
    }
    state.setEditingRowIds(prev => {
      const next = new Set(prev);
      next.add(rowId);
      return next;
    });
    state.setEditingCell(null);
    state.setContextMenu(null);
  }, [onEditRow, state.rows, state.contextMenu, state.setEditingRowIds, state.setEditingCell, state.setContextMenu]);

  const handlePatchRowActions = useCallback(
    (patch: Partial<RowActionsConfig>) => {
      featureConfig.patchRowActions(patch);
      if (patch.widthPreset != null || patch.width != null) {
        const nextW = resolveActionsColumnWidthPx({
          ...featureConfig.customFeatures.rowActions,
          ...patch,
        });
        state.handleColumnWidthChange('__actions', nextW);
      }
    },
    [
      featureConfig.patchRowActions,
      featureConfig.customFeatures.rowActions,
      state.handleColumnWidthChange,
    ],
  );

  // When Feature Builder Actions width preset changes, adopt it. On first mount
  // keep the saved/user width — forcing the preset here was wiping resize on refresh.
  const actionsWidthPresetKey = `${activeFeatures.rowActions?.widthPreset ?? ''}:${activeFeatures.rowActions?.width ?? ''}:${activeFeatures.enableActionsColumn ? 1 : 0}`;
  const actionsWidthSyncRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeFeatures.enableActionsColumn === false) return;
    const nextW = resolveActionsColumnWidthPx(activeFeatures.rowActions);
    const cur = state.columnWidths['__actions'];
    const prevKey = actionsWidthSyncRef.current;
    if (prevKey === null) {
      actionsWidthSyncRef.current = actionsWidthPresetKey;
      return;
    }
    if (prevKey === actionsWidthPresetKey) return;
    actionsWidthSyncRef.current = actionsWidthPresetKey;
    if (cur !== nextW) state.handleColumnWidthChange('__actions', nextW);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when feature Actions width changes; ignore live drag
  }, [actionsWidthPresetKey, activeFeatures.enableActionsColumn]);

  const handleCopyCalculations = () => {
    const text = buildCalculationsClipboardText(state.columns, aggregations);
    if (text) {
      navigator.clipboard.writeText(text);
      showSuccess('Calculations copied to clipboard!');
    } else {
      showNotice('No calculations to copy');
    }
  };

  const allRowIds = paginatedRows.map(r => r.rowId);
  const allSelected = allRowIds.length > 0 && allRowIds.every(id => state.selectedRows.has(id));
  const someSelected = allRowIds.some(id => state.selectedRows.has(id));
  const activeFilterCount =
    Object.keys(displayFilters).length + (toolbarSearch ? 1 : 0) + state.sort.length;
  const hasActiveFilters = activeFilterCount > 0;

  const currentFilterCol = state.openFilterKey
    ? state.columns.find(c => c.key === state.openFilterKey)
    : null;

  const tableRootRef = useRef<HTMLDivElement>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const canEditCells = allow('edit') && activeFeatures.enableCellEditing !== false;
  const { handlePaste, selectCell, onCellMouseEnter, startDrag, range: cellRange, dragRef, clipRange, clipMode } = useKeyboardNav({
    tableRootRef,
    scrollWrapperRef,
    focusedCell: state.focusedCell,
    cellAnchor: state.cellAnchor,
    editingCell: state.editingCell,
    editingRowIds: state.editingRowIds,
    selectedRows: state.selectedRows,
    paginatedRows,
    visibleColumns,
    canEdit: canEditCells,
    canInsert: allow('create') && Boolean(onInsertRow || !serverPagination),
    canDelete: allow('delete') && Boolean(onRowDelete),
    enableCellEditing: activeFeatures.enableCellEditing !== false,
    setFocusedCell: state.setFocusedCell,
    setCellAnchor: state.setCellAnchor,
    setEditingCell: state.setEditingCell,
    setEditSeed: state.setEditSeed,
    handleCellsSave: state.handleCellsSave,
    onInsertRow: onInsertRow || (!serverPagination ? state.handleAddRow : undefined),
    onDeleteRows: (ids) => state.handleDeleteSelected(ids),
  });

  useFocusScroll({
    focusedCell: state.focusedCell,
    scrollWrapperRef,
    visibleColumns,
    columnWidths: effectiveColumnWidths,
    checkboxWidth: CHECKBOX_WIDTH,
    actionsWidth: ACTIONS_WIDTH,
    pausedRef: dragRef,
  });

  useEffect(() => {
    if (!state.editingCell) state.setEditSeed(null);
    if (!state.editingCell && scrollWrapperRef.current) {
      if (document.activeElement === document.body) {
        scrollWrapperRef.current.focus();
      }
    }
  }, [state.editingCell, state.setEditSeed, scrollWrapperRef]);

  const hasFirstCol = Boolean(activeFeatures.enableRowSelection || activeFeatures.enableSubRows || activeFeatures.selectionColumn?.customIconElements?.some(e => e.enabled));

  const showActionsCol =
    Boolean(activeFeatures.enableActionsColumn) && ACTIONS_WIDTH > 0;
  // Extra width before Actions so the sticky column sits on the container’s right edge
  // when there are few data columns (matches the reference “empty middle + ACTIONS right”).
  const [actionsSpacerWidth, setActionsSpacerWidth] = useState(0);
  useEffect(() => {
    if (!showActionsCol) {
      setActionsSpacerWidth(0);
      return undefined;
    }
    const el = scrollWrapperRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => {
      const gap = Math.max(0, Math.floor(el.clientWidth - totalWidth));
      setActionsSpacerWidth((prev) => (prev === gap ? prev : gap));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showActionsCol, totalWidth, scrollWrapperRef]);

  const colSpan =
    visibleColumns.length +
    (hasFirstCol ? 1 : 0) +
    (activeFeatures.enableActionsColumn ? 1 : 0) +
    (activeFeatures.enableAddColumn ? 1 : 0) +
    (showActionsCol ? 1 : 0);

  return (
    <CenterInfoClickContext.Provider value={onCenterInfoOpen || null}>
    <div
      ref={tableRootRef}
      className={isFullScreen ? `fixed inset-0 z-[9999] flex flex-col ${isDarkMode ? 'bg-gray-950' : 'bg-transparent'}` : `flex-1 flex flex-col overflow-hidden print:overflow-visible print:h-auto print:block bg-transparent gap-2 sm:gap-3`}
    >
      <div
        className={`flex flex-col ${isFullScreen ? 'm-0 rounded-none border-none' : 'm-0 rounded-2xl border shadow-sm'} overflow-hidden print:overflow-visible print:border-none print:shadow-none print:m-0 flex-1 min-h-0 print:min-h-auto relative print:block dt-themed ${theme.bgCard}`}
        data-dt-head={tableColors.set.headerBg ? '' : undefined}
        data-dt-foot={tableColors.set.footerBg ? '' : undefined}
        data-dt-stripe={tableColors.stripe ? '' : undefined}
        style={{ ...tableColorStyle(tableColors.set), ...statusThemeStyle }}
      >
        {(rowsFetching || serverPagination?.isFetching) && (
          <div
            className="pointer-events-none absolute inset-x-0 top-0 z-30 h-0.5 overflow-hidden print:hidden"
            role="progressbar"
            aria-busy="true"
            aria-label="Loading rows"
          >
            <div className="h-full w-1/3 rounded-full bg-[#13C296] animate-indeterminate-bar" />
          </div>
        )}
        <SummaryChipsChromeProvider>
        <TableToolbar
          search={toolbarSearch}
          onSearch={handleToolbarSearch}
          hasActiveFilters={hasActiveFilters}
          activeFilterCount={activeFilterCount}
          onClearAll={handleClearAllSynced}
          // API pages pass onRefresh. Never inject MOCK_ROWS into server-backed tables.
          onRefresh={() => {
            if (onRefresh) {
              void onRefresh();
              return;
            }
            if (serverPagination) return;
            state.setRows([...MOCK_ROWS]);
          }}
          onOpenSidebar={() => {
            state.setActiveSidebar('columns');
            state.setOpenFilterKey(null);
          }}
          onAddRow={state.handleAddRow}
          onResetPins={state.handleResetPins}
          onResetVisibility={state.handleResetVisibility}
          onResetOrder={state.handleResetOrder}
          onResetWidths={state.handleResetWidths}
          onFactoryReset={state.handleFactoryReset}
          selectedCount={state.selectedRows.size}
          onDeleteSelected={() => state.setShowBulkConfirm(true)}
          totalCount={totalCount}
          filteredCount={filteredCount}
          isDarkMode={isDarkMode}
          activeUsers={activeUsers}
          currentUserId={currentUserId}
          editingCount={state.editingRowIds.size}
          isSaving={isSaving}
          isFullScreen={isFullScreen}
          onToggleFullScreen={() => setIsFullScreen(p => !p)}
          onSaveAllEdits={() => {
            setIsSaving(true);
            setTimeout(() => {
              state.editingRowIds.forEach(id => state.commitRowDraft(id));
              setIsSaving(false);
              showSuccess('Rows saved successfully');
            }, 600);
          }}
          onCancelAllEdits={() => state.editingRowIds.forEach(id => state.cancelRowDraft(id))}
          onBulkUpdate={() => state.setShowBulkUpdate(true)}
          onEditSelected={() => state.handleEditSelectedRows()}
          onCancelSelection={state.handleClearSelection}
          onExportCSV={() => runExport(exportToCSV)}
          onExportExcel={() => runExport(exportToExcel)}
          onExportPDF={() => runExport(exportToPDF)}
          onExportJSON={() => runExport(exportToJSON)}
          onCopyTSV={() => runExport(copyToClipboardTSV)}
          onPrint={handlePrint}
          onPrintAll={() => runExport((rows, cols) => exportToPDF(rows, cols, 'print'))}
          onOpenImport={
            onImportRows ? () => setImportModalOpen(true) : undefined
          }
          density={state.density}
          onDensityChange={state.setDensity}
          savedViews={state.savedViews}
          activeViewId={state.activeViewId}
          onSaveView={state.handleSaveView}
          onLoadView={state.handleLoadView}
          onDeleteView={state.handleDeleteView}
          features={activeFeatures}
          onOpenShortcuts={() => setShortcutsOpen((v) => !v)}
        />

        <DynamicTableSummaryStrip
          showSummaryChrome={summaryChipsStore.enabled && summaryChipsStore.visible}
          showQuickFiltersChrome={quickFiltersStore.enabled && quickFiltersStore.visible}
          summaryChips={summaryChipsStore.chips}
          quickFilterFieldKeys={quickFiltersStore.fieldKeys}
          columns={state.columns}
          filteredRows={filteredRows}
          allRows={state.rows}
          isDarkMode={isDarkMode}
          onQuickFilterChange={handleSyncedFilterChange}
          setFilterKnownByKey={setFilterKnownByKey}
        />
        </SummaryChipsChromeProvider>

        <DynamicTableGrid
          scrollWrapperRef={scrollWrapperRef}
          handleScroll={handleScroll}
          handlePaste={handlePaste}
          selectCell={selectCell}
          onCellMouseEnter={onCellMouseEnter}
          startDrag={startDrag}
          cellRange={cellRange}
          clipRange={clipRange}
          clipMode={clipMode}
          gridLines={gridLines}
          isDarkMode={isDarkMode}
          totalWidth={totalWidth}
          actionsSpacerWidth={actionsSpacerWidth}
          CHECKBOX_WIDTH={CHECKBOX_WIDTH}
          displayColumns={displayColumns}
          effectiveColumnWidths={effectiveColumnWidths}
          activeFeatures={activeFeatures}
          showActionsCol={showActionsCol}
          ACTIONS_WIDTH={ACTIONS_WIDTH}
          state={state}
          displayFilters={displayFilters}
          handleOpenFilter={handleOpenFilter}
          allRowIds={allRowIds}
          allSelected={allSelected}
          someSelected={someSelected}
          handlePinColumn={handlePinColumn}
          handlePinColumnsUntil={handlePinColumnsUntil}
          stickyOffsets={stickyOffsets}
          colSpan={colSpan}
          paddingTop={paddingTop}
          displayRows={displayRows}
          rowHeight={rowHeight}
          paddingBottom={paddingBottom}
          paginatedRows={paginatedRows}
          theme={theme}
          onEditRow={onEditRow}
          handleContextMenu={handleContextMenu}
          onExploreRow={onExploreRow}
          onDuplicateRow={onDuplicateRow}
          visibleColumns={visibleColumns}
          aggregations={aggregations}
          activeFooterDropdown={activeFooterDropdown}
          setActiveFooterDropdown={setActiveFooterDropdown}
          isFooterExpanded={isFooterExpanded}
          handleCopyCalculations={handleCopyCalculations}
          onToggleFooterExpanded={toggleFooterExpanded}
          page={page}
          pageSize={pageSize}
          totalPages={totalPages}
          filteredCount={filteredCount}
          totalCount={totalCount}
          handlePageChange={handlePageChange}
          handlePageSizeChange={handlePageSizeChange}
          enableFeatureBuilder={enableFeatureBuilder}
          setEditingRecordSidebarRow={setEditingRecordSidebarRow}
        />
      </div>

      <DynamicTableOverlays
        state={state}
        currentFilterCol={currentFilterCol}
        filterAnchorRect={filterAnchorRect}
        displayFilters={displayFilters}
        handleSyncedFilterChange={handleSyncedFilterChange}
        setFilterKnownByKey={setFilterKnownByKey}
        isDarkMode={isDarkMode}
        enableFeatureBuilder={enableFeatureBuilder}
        featureConfig={featureConfig}
        sharedToolbarFlags={sharedToolbarFlags}
        summaryChipsStore={summaryChipsStore}
        quickFiltersStore={quickFiltersStore}
        iconPickerTarget={iconPickerTarget}
        setIconPickerTarget={setIconPickerTarget}
        onSaveFeatures={onSaveFeatures}
        baseFeatures={baseFeatures}
        isSavingFeatures={isSavingFeatures}
        featuresDirty={featuresDirty}
        handlePatchRowActions={handlePatchRowActions}
        detailModalRow={detailModalRow}
        setDetailModalRow={setDetailModalRow}
        canSaveLayoutAsDefault={canSaveLayoutAsDefault}
        hasUserLayoutOverride={hasUserLayoutOverride}
        onSaveLayoutAsDefault={onSaveLayoutAsDefault}
        onResetLayoutToDefault={onResetLayoutToDefault}
        effectiveColumnWidths={effectiveColumnWidths}
        resolvedInitialColumns={resolvedInitialColumns}
        serverPagination={serverPagination}
        handleContextEdit={handleContextEdit}
        filteredRows={filteredRows}
        toolbarSearch={toolbarSearch}
        onRowDeleteByScope={onRowDeleteByScope}
        onBulkUpdateByScope={onBulkUpdateByScope}
        importModalOpen={importModalOpen}
        onImportRows={onImportRows}
        importColumns={importColumns}
        importModalColumns={importModalColumns}
        visibleColumns={visibleColumns}
        tableId={tableId}
        importMatchKeys={importMatchKeys}
        importDefaultMatchKey={importDefaultMatchKey}
        importMatchCompositeKeys={importMatchCompositeKeys}
        importExistingRows={importExistingRows}
        importAllowReplaceAll={importAllowReplaceAll}
        importScopeLabel={importScopeLabel}
        importScopeHint={importScopeHint}
        importScopeHelp={importScopeHelp}
        setImportModalOpen={setImportModalOpen}
        setImportBgJob={setImportBgJob}
        importBgJob={importBgJob}
        editingRecordSidebarRow={editingRecordSidebarRow}
        setEditingRecordSidebarRow={setEditingRecordSidebarRow}
        activeFeatures={activeFeatures}
        showSuccess={showSuccess}
      />
      <TableShortcuts
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        isDarkMode={isDarkMode}
      />
    </div>
    </CenterInfoClickContext.Provider>
  );
}
