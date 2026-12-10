import { useConfirm } from '../feedback';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../api/queryKeys';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useExamExploreRowOps } from './exams/useExamExploreRowOps';
import { PageHeading, PageShell } from '../components/PageHeading';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import {
  DEFAULT_EXAM_VIEW,
  EXAM_DAY_VIEW,
  examViewLabel,
  isExamDayView,
  isExamViewKey,
  isOperatorGuardCallingView,
  normalizeCallingLabel,
  resolveCallingExpandForLabel,
} from '@exam-view/shared';
import { useExamRows, useInvalidateExams } from '../hooks/useExamsQuery';
import { useTableLayoutPrefs } from '../hooks/useTableLayoutPrefs';
import { useAccess } from '../hooks/useAccess';
import {
  apiErrorMessage,
  getExamTable,
  listExamRows,
  saveExamTableConfig,
} from './exams/examTableApi';
import { buildExamTableRows } from './exams/examTableAdapter';
import { expandCenterRowsToExamDay } from './exams/examDayExpand';
import { resolveRowsForExport } from './exams/resolveRowsForExport';
import { getStorageKey } from '../components/DynamicTable/utils/prefsStorage';
import {
  findPresetForService,
  presetsForView,
  diffPresetAgainstFields,
  fieldsFromPreset,
} from './exams/examPresetApi';
import { resolveExamLayoutTableId } from './exams/examTableLayoutId';
import { DateShiftVisibilityBar } from './exams/DateShiftVisibilityBar';
import { DEFAULT_EXAM_TABLE_FEATURES } from './exams/examTableConfig';
import {
  normalizeUniqueRowAggregates,
  normalizeUniqueRowKeys,
  uniqueAggregateTargetKeys,
} from './exams/examUniqueRows';
import {
  buildDateShiftVisibilityGroups,
  DATE_SHIFT_ALL_DAY_KEY,
  focusDateColumnLabels,
  hasDateShiftTemplate,
  hiddenShiftIdsFromCenterVisibility,
  mergeDateShiftFields,
  normalizeDateShiftsConfig,
  resolveDateShiftsConfig,
} from './exams/dateShiftsConfig';
import { useConfigLists } from './settings/useConfigLists';
import { buildExamLabel } from './exams/examLabel';
import { examIdFromUrl, examPath } from './exams/examUrl';
import './ExamsPage.css';
import './ExamExplorePage.css';

import { tableFeaturesFor } from './exams/examExploreFeatures';
import { CallingSyncProgressModal, ExamExploreMassEditChip } from './exams/ExamExploreOverlays';
import { useExamExploreDisplayModel } from './exams/useExamExploreDisplayModel';
import { ExamExploreToolbar } from './exams/ExamExploreToolbar';
import { ExamExplorePresetBanner } from './exams/ExamExplorePresetBanner';
import { ExamExploreTablePanel } from './exams/ExamExploreTablePanel';
import { ExamExploreFatalState } from './exams/ExamExploreFatalState';
import { useExamExplorePresetOps } from './exams/useExamExplorePresetOps';
import { useExamExploreCreateForm } from './exams/useExamExploreCreateForm.jsx';
import { useExamExploreBootstrap } from './exams/useExamExploreBootstrap';
import { useExamExploreFieldAndFeatures } from './exams/useExamExploreFieldAndFeatures';
import { ExamExploreAuxiliaryModals } from './exams/ExamExploreAuxiliaryModals';

export const ExamExplorePage = () => {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const params = useParams();
  const examId = examIdFromUrl(params.examId);
  const view = isExamViewKey(params.subTab) ? params.subTab : DEFAULT_EXAM_VIEW;
  const viewTitle = examViewLabel(view);
  const navigate = useNavigate();
  const configVersion = useConfigLists();
  const { setBreadcrumbTail } = useOutletContext() || {};
  const { access, can } = useAccess();
  /** Creating the table / changing its columns needs the explore table's configure right. */
  const isAdmin = can('exam_rows', 'configure');
  const canCreateRow = can('exam_rows', 'create');

  const [exam, setExam] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | missing | error
  const [tableInfo, setTableInfo] = useState(null); // exam_tables row, or null when not created
  const [fields, setFields] = useState([]);
  const [features, setFeatures] = useState(() => tableFeaturesFor(null));
  const { invalidateRows, setRows: setRowsCache } = useInvalidateExams();
  const [rowsPage, setRowsPage] = useState(1);
  const [rowsPageSize, setRowsPageSize] = useState(
    () => Number(DEFAULT_EXAM_TABLE_FEATURES.defaultPageSize) || 20,
  );
  /** Explicit toolbar page-size choice — wins over layout until exam/tab changes. */
  const [userPageSize, setUserPageSize] = useState(null);
  /** Toolbar search (immediate). Debounced value drives API / unique-row filtering. */
  const [rowsSearchInput, setRowsSearchInput] = useState('');
  const [rowsSearch, setRowsSearch] = useState('');
  /** Header filters — server-applied for normal paging; client-applied in unique-import mode. */
  const [rowsFilters, setRowsFilters] = useState({});
  /** Focus exam date for Unique-import pages (sheet-style Total Center / Max All Day). */
  const [focusDateId, setFocusDateId] = useState('');
  /** Exam Day date filter — defaults to first exam date; empty = Show All dates for the page. */
  const [examDayDateFilterId, setExamDayDateFilterId] = useState('');

  const [tableError, setTableError] = useState('');
  const [presets, setPresets] = useState([]);
  const [message, setMessage] = useState('');
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [isDateShiftsOpen, setIsDateShiftsOpen] = useState(false);
  const [isSavingDateShifts, setIsSavingDateShifts] = useState(false);
  const [shiftVisBarOpen, setShiftVisBarOpen] = useState(false);
  const [shiftVisApiEpoch, setShiftVisApiEpoch] = useState(0);
  /** Bumped when date×shift template widths/colors save — forces table remount. */
  const [dateShiftLayoutEpoch, setDateShiftLayoutEpoch] = useState(0);
  const tableVisibilityApiRef = useRef(null);
  const [featuresDirty, setFeaturesDirty] = useState(false);
  const [isSavingFeatures, setIsSavingFeatures] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(
    () => document.documentElement.getAttribute('data-theme') === 'dark' || localStorage.getItem('theme') === 'dark',
  );

  const featuresRef = useRef(features);
  featuresRef.current = features;

  // Shared by service + tab (all Bio-Metric Center lists share one layout). Extra
  // exam-only columns stay on that exam; missing keys in the shared layout are ignored.
  // Wait for `exam` so we don't briefly key by per-exam id before service is known.
  const serviceValue = exam?.values?.service;
  const layoutTableId =
    tableInfo && exam
      ? resolveExamLayoutTableId({ serviceValue, tableId: tableInfo.id, view })
      : null;
  const {
    layoutReady,
    layoutPrefs: savedLayoutPrefs,
    layoutSource,
    hasUserLayoutOverride,
    layoutEpoch,
    canSaveLayoutAsDefault,
    onLayoutPrefsChange,
    onSaveLayoutAsDefault,
    onResetLayoutToDefault,
  } = useTableLayoutPrefs(layoutTableId, { enabled: Boolean(layoutTableId) });

  // Need table + layout prefs (when a layout id exists) before the first rows fetch.
  const pageSizeReady = Boolean(tableInfo) && (!layoutTableId || layoutReady);
  const ALLOWED_PAGE_SIZES = useMemo(
    () => [10, 15, 20, 25, 50, 100, 200, 500],
    [],
  );

  /** Final page size for the rows query — resolved before enable (no 20→100 double fetch). */
  const resolvedRowsPageSize = useMemo(() => {
    if (!pageSizeReady) return null;
    if (userPageSize != null && ALLOWED_PAGE_SIZES.includes(Number(userPageSize))) {
      return Number(userPageSize);
    }
    const saved = Number(savedLayoutPrefs?.pageSize);
    if (Number.isFinite(saved) && ALLOWED_PAGE_SIZES.includes(saved)) return saved;
    const fromFeatures = Number(features?.defaultPageSize);
    if (ALLOWED_PAGE_SIZES.includes(fromFeatures)) return fromFeatures;
    return Number(DEFAULT_EXAM_TABLE_FEATURES.defaultPageSize) || 20;
  }, [
    userPageSize,
    pageSizeReady,
    savedLayoutPrefs?.pageSize,
    features?.defaultPageSize,
    ALLOWED_PAGE_SIZES,
  ]);

  // Exam Day mirrors Center-list shift hide/show (OP S4 off → hide S4 family on Exam Day).
  const centerListLayoutTableId =
    tableInfo && exam
      ? resolveExamLayoutTableId({
          serviceValue,
          tableId: tableInfo.id,
          view: DEFAULT_EXAM_VIEW,
        })
      : null;
  const { layoutPrefs: centerListLayoutPrefs } = useTableLayoutPrefs(centerListLayoutTableId, {
    enabled: Boolean(isExamDayView(view) && centerListLayoutTableId),
  });

  /** After load/reload preset: force grid order to match fields until the user saves a layout. */
  const [columnOrderOverride, setColumnOrderOverride] = useState(null);
  const [presetOrderEpoch, setPresetOrderEpoch] = useState(0);

  const label = exam ? buildExamLabel(exam) : '';
  const viewPresets = useMemo(() => presetsForView(presets, view), [presets, view]);
  const matchedPreset = useMemo(
    () => findPresetForService(presets, exam?.values?.service, view),
    [presets, exam?.values?.service, view],
  );
  // A table nobody has laid out yet starts with the layout saved on its service's preset.
  const presetLayout = matchedPreset?.layout || null;
  const layoutPrefs = useMemo(() => {
    const base = savedLayoutPrefs || (layoutSource === 'none' ? presetLayout : null);
    if (Array.isArray(columnOrderOverride) && columnOrderOverride.length > 0) {
      return { ...(base && typeof base === 'object' ? base : {}), columnOrder: columnOrderOverride };
    }
    return base;
  }, [savedLayoutPrefs, layoutSource, presetLayout, columnOrderOverride]);

  const handleLayoutPrefsChange = useCallback(
    async (prefs) => {
      // User explicitly saved a layout — stop forcing preset field order.
      setColumnOrderOverride(null);
      return onLayoutPrefsChange?.(prefs);
    },
    [onLayoutPrefsChange],
  );

  /**
   * Load/reload/update preset writes fields[] order, but DynamicTable keeps an older layout
   * columnOrder (user/org/preset layout or browser draft). Align the grid to the applied fields.
   */
  const syncColumnOrderFromPresetFields = useCallback(
    async (snap, { persistUserLayout = true } = {}) => {
      const nextFields = Array.isArray(snap?.fields) ? snap.fields : [];
      const order = nextFields.map((f) => f?.key).filter(Boolean).map(String);
      if (!order.length) return;

      const tableId = snap?.table?.id || tableInfo?.id;
      const tid =
        resolveExamLayoutTableId({
          serviceValue: exam?.values?.service ?? serviceValue,
          tableId,
          view,
        }) || layoutTableId;
      if (tid) {
        try {
          localStorage.removeItem(getStorageKey(tid));
        } catch {
          /* private mode / quota */
        }
      }

      setColumnOrderOverride(order);
      setPresetOrderEpoch((n) => n + 1);

      if (!persistUserLayout || !tid || !onLayoutPrefsChange) return;
      const base =
        (savedLayoutPrefs && typeof savedLayoutPrefs === 'object' ? savedLayoutPrefs : null) ||
        (presetLayout && typeof presetLayout === 'object' ? presetLayout : null) ||
        {};
      try {
        await onLayoutPrefsChange({ ...base, columnOrder: order });
        // Persisted — override still needed until remount reads the new bundle; keep it.
      } catch {
        /* override alone still remounts the table in preset order */
      }
    },
    [
      tableInfo?.id,
      view,
      layoutTableId,
      onLayoutPrefsChange,
      savedLayoutPrefs,
      presetLayout,
      exam?.values?.service,
      serviceValue,
    ],
  );

  const uniqueRowKeys = useMemo(() => {
    const fromExam = normalizeUniqueRowKeys(features?.uniqueRowKeys);
    if (fromExam.length) return fromExam;
    return normalizeUniqueRowKeys(matchedPreset?.features?.uniqueRowKeys);
  }, [features?.uniqueRowKeys, matchedPreset?.features?.uniqueRowKeys]);
  const uniqueRowAggregates = useMemo(() => {
    const fromExam = normalizeUniqueRowAggregates(features?.uniqueRowAggregates);
    if (fromExam.length) return fromExam;
    // Preset may have Count/Sum before the exam features were refreshed.
    return normalizeUniqueRowAggregates(matchedPreset?.features?.uniqueRowAggregates);
  }, [features?.uniqueRowAggregates, matchedPreset?.features?.uniqueRowAggregates]);
  const uniqueImportActive = uniqueRowKeys.length > 0;
  const aggregateTargetKeys = useMemo(
    () => uniqueAggregateTargetKeys(uniqueRowAggregates),
    [uniqueRowAggregates],
  );

  const uniqueRowKeysSig = uniqueRowKeys.join('|');

  const rowSearchKeys = useMemo(
    () => (fields || []).map((f) => String(f.key || '').trim()).filter(Boolean),
    [fields],
  );

  const examDayLive = isExamDayView(view);
  const callingLive = isOperatorGuardCallingView(view);
  const callingLabel = useMemo(() => {
    if (features?.callingLabel != null) return normalizeCallingLabel(features.callingLabel);
    return normalizeCallingLabel(matchedPreset?.features?.callingLabel);
  }, [features?.callingLabel, matchedPreset?.features?.callingLabel]);
  const callingExpand = useMemo(() => {
    const raw =
      features?.callingExpand != null
        ? features.callingExpand
        : matchedPreset?.features?.callingExpand;
    return resolveCallingExpandForLabel(raw, callingLabel);
  }, [features?.callingExpand, matchedPreset?.features?.callingExpand, callingLabel]);
  // Unique import: load every shared center, then page in the UI.
  // Exam Day: server-paginate Center list, expand only this page (prefer one exam date).
  // Op/Guard Calling: own row bag with server pagination (never all:true).
  const loadAllSharedCenters = uniqueImportActive && !examDayLive;
  /** Slim API payload to this tab’s columns (Exam Day still reads center-list rows). */
  const rowsSlimForView = examDayLive ? EXAM_DAY_VIEW : view;
  const rowsQueryEnabled =
    Boolean(examId) && Boolean(tableInfo) && resolvedRowsPageSize != null;
  const rowsQuery = useExamRows(examId, {
    view: examDayLive ? DEFAULT_EXAM_VIEW : view,
    slimForView: rowsSlimForView,
    ...(loadAllSharedCenters
      ? { all: true }
      : {
          page: rowsPage,
          limit: resolvedRowsPageSize || rowsPageSize,
          search: rowsSearch,
          searchKeys: rowSearchKeys,
          filters: rowsFilters,
        }),
    enabled: rowsQueryEnabled,
  });
  const rows = rowsQuery.data?.rows || [];
  const rowsTotal = Number(rowsQuery.data?.total) || 0;
  const rowsLoading =
    Boolean(tableInfo) &&
    (resolvedRowsPageSize == null || (rowsQuery.isPending && !rowsQuery.data));
  const rowsPageKey = loadAllSharedCenters
    ? { all: true, view, slimForView: rowsSlimForView }
    : {
        page: rowsPage,
        limit: resolvedRowsPageSize || rowsPageSize,
        view: examDayLive ? DEFAULT_EXAM_VIEW : view,
        slimForView: rowsSlimForView,
      };

  // Do not prefetch assignable on page load — each tag set was doubling Network noise
  // (OPTIONS+GET × N fields). Picker loads on first cell open via UserAssigneeEditor.
  const presetWithDateShifts = useMemo(() => {
    if (matchedPreset && hasDateShiftTemplate(matchedPreset.features?.dateShifts)) {
      return matchedPreset;
    }
    return viewPresets.find((p) => hasDateShiftTemplate(p.features?.dateShifts)) || null;
  }, [matchedPreset, viewPresets]);
  const effectiveDateShifts = useMemo(
    () =>
      resolveDateShiftsConfig(
        features?.dateShifts,
        presetWithDateShifts?.features?.dateShifts,
      ),
    [features?.dateShifts, presetWithDateShifts],
  );
  // Unique-import + Exam Day consume Center list dates/shifts.
  const needsCenterDateShifts =
    (uniqueImportActive && view !== DEFAULT_EXAM_VIEW) || examDayLive;
  const centerTableQuery = useQuery({
    queryKey: queryKeys.exams.table(examId, DEFAULT_EXAM_VIEW),
    queryFn: () => getExamTable(examId, DEFAULT_EXAM_VIEW),
    enabled: Boolean(examId) && needsCenterDateShifts,
    staleTime: 60_000,
  });
  const centerListPreset = useMemo(
    () => findPresetForService(presets, exam?.values?.service, DEFAULT_EXAM_VIEW),
    [presets, exam?.values?.service],
  );
  const centerListDateShifts = useMemo(() => {
    if (!needsCenterDateShifts) return effectiveDateShifts;
    return resolveDateShiftsConfig(
      centerTableQuery.data?.features?.dateShifts,
      centerListPreset?.features?.dateShifts ||
        presetWithDateShifts?.features?.dateShifts ||
        effectiveDateShifts,
    );
  }, [
    needsCenterDateShifts,
    centerTableQuery.data?.features?.dateShifts,
    centerListPreset,
    presetWithDateShifts,
    effectiveDateShifts,
  ]);
  const centerListFields = useMemo(() => {
    const fromTable = centerTableQuery.data?.fields;
    if (Array.isArray(fromTable) && fromTable.length) return fromTable;
    if (Array.isArray(centerListPreset?.fields) && centerListPreset.fields.length) {
      return fieldsFromPreset(centerListPreset.fields);
    }
    return [];
  }, [centerTableQuery.data?.fields, centerListPreset]);
  /** Center-list columnVisibility (saved org layout) → hidden shift ids for Exam Day. */
  const hiddenExamDayShiftIds = useMemo(() => {
    if (!examDayLive) return new Set();
    const columnVisibility =
      (centerListLayoutPrefs && typeof centerListLayoutPrefs === 'object'
        ? centerListLayoutPrefs.columnVisibility
        : null) || {};
    return hiddenShiftIdsFromCenterVisibility({
      dateShiftsConfig: centerListDateShifts,
      centerListFields,
      columnVisibility,
    });
  }, [
    examDayLive,
    centerListLayoutPrefs,
    centerListDateShifts,
    centerListFields,
  ]);
  const focusDateOptions = useMemo(
    () =>
      (centerListDateShifts?.dates || []).map((d) => ({
        value: String(d.id),
        label: String(d.title || d.id),
      })),
    [centerListDateShifts],
  );
  // Focus-date picker is Unique-import only (renames Total Center / Max All Day columns).
  // Bio Address does not use focus-date column renaming — keep that toolbar clear.
  const canFocusExamDate =
    uniqueImportActive &&
    view !== 'bio-address' &&
    focusDateOptions.length > 0 &&
    hasDateShiftTemplate(centerListDateShifts);
  // Exam Day date filter — default first exam date so page size ≈ centers (not centers×dates).
  const canFilterExamDayDate =
    examDayLive &&
    focusDateOptions.length > 0 &&
    hasDateShiftTemplate(centerListDateShifts);
  const examDayDateFilterOptions = useMemo(
    () => [{ value: '', label: 'Show All' }, ...focusDateOptions],
    [focusDateOptions],
  );
  const focusDateTitle =
    focusDateOptions.find((o) => o.value === focusDateId)?.label || '';
  const focusLabels = useMemo(
    () => (focusDateId && focusDateTitle ? focusDateColumnLabels(focusDateTitle) : null),
    [focusDateId, focusDateTitle],
  );
  const focusCountTargetKey = useMemo(() => {
    const rule = uniqueRowAggregates.find((r) => r.op === 'count');
    return rule?.targetKey || '';
  }, [uniqueRowAggregates]);
  const focusSumTargetKey = useMemo(() => {
    const rule = uniqueRowAggregates.find(
      (r) =>
        r.op === 'sum' &&
        (r.sourceKey === DATE_SHIFT_ALL_DAY_KEY || /allday/i.test(String(r.sourceKey || ''))),
    );
    return rule?.targetKey || '';
  }, [uniqueRowAggregates]);

  const {
    applySnapshot,
    loadRows,
    serverFieldsRef,
    fieldsRef,
    lastSavedFeaturesRef,
    featuresSyncReadyRef,
    saveTimerRef,
  } = useExamExploreBootstrap({
    examId,
    view,
    label,
    queryClient,
    setBreadcrumbTail,
    setExam,
    setStatus,
    setTableError,
    setTableInfo,
    fields,
    setFields,
    setFeatures,
    setFeaturesDirty,
    setPresets,
    setMessage,
    message,
    rowsSearchInput,
    setIsDarkMode,
    setUserPageSize,
    setRowsPageSize,
    resolvedRowsPageSize,
    setRowsPage,
    setRowsFilters,
    setRowsSearchInput,
    setRowsSearch,
    setFocusDateId,
    setExamDayDateFilterId,
    setColumnOrderOverride,
    uniqueImportActive,
    uniqueRowKeysSig,
    canFocusExamDate,
    focusDateOptions,
    focusDateId,
    canFilterExamDayDate,
    examDayDateFilterId,
    layoutTableId,
    viewTitle,
    invalidateRows,
    featuresRef,
  });
  fieldsRef.current = fields;

  const {
    tableColumns,
    tablePerms,
    createFields,
    examSourceFields,
    savedTableRows,
    tableRows,
    uniqueAllRows,
    examDayPageRows,
    summaryLiveRows,
    rowsWithSummary,
    derivedFilteredRows,
    displayTableRows,
    examDayDateCount,
    displayTotal,
  } = useExamExploreDisplayModel({
    examId,
    view,
    fields,
    effectiveDateShifts,
    access,
    configVersion,
    aggregateTargetKeys,
    focusLabels,
    focusCountTargetKey,
    focusSumTargetKey,
    examDayLive,
    hiddenExamDayShiftIds,
    centerListDateShifts,
    examDayDateFilterId,
    uniqueImportActive,
    uniqueRowKeys,
    uniqueRowAggregates,
    canFocusExamDate,
    focusDateId,
    rows,
    exam,
    rowsSearch,
    rowsFilters,
    rowsPage,
    rowsPageSize,
    rowsTotal,
  });

  /**
   * Export must cover the full filtered set, not only the current pager page,
   * and must show display names (not stored user / lookup ids).
   */
  const getExportRows = useCallback(async () => {
    let built;
    if (uniqueImportActive && !examDayLive) {
      built = derivedFilteredRows;
    } else if (!examId) {
      built = derivedFilteredRows;
    } else {
      const payload = await listExamRows(examId, {
        all: true,
        search: rowsSearch,
        searchKeys: rowSearchKeys,
        filters: rowsFilters,
        view: examDayLive ? DEFAULT_EXAM_VIEW : view,
        slimForView: rowsSlimForView,
      });
      const raw = Array.isArray(payload?.rows) ? payload.rows : [];
      built = buildExamTableRows(raw);

      if (examDayLive) {
        const { rows: expanded } = expandCenterRowsToExamDay({
          centerRows: built,
          dateShiftsConfig: centerListDateShifts,
          targetFields: fields,
          dateIds: examDayDateFilterId ? [examDayDateFilterId] : null,
        });
        built = expanded;
      }
    }

    return resolveRowsForExport(built, fields);
  }, [
    uniqueImportActive,
    examDayLive,
    derivedFilteredRows,
    examId,
    rowsSearch,
    rowSearchKeys,
    rowsFilters,
    view,
    rowsSlimForView,
    centerListDateShifts,
    fields,
    examDayDateFilterId,
  ]);

  const {
    handleFieldsChange,
    handleApplyDateShifts,
    handleFeaturesChange,
    handleSaveFeatures,
    handleResetLayoutToDefault,
  } = useExamExploreFieldAndFeatures({
    confirm,
    examId,
    view,
    viewTitle,
    isAdmin,
    fields,
    uniqueImportActive,
    focusCountTargetKey,
    focusSumTargetKey,
    setFields,
    setFeatures,
    setFeaturesDirty,
    setMessage,
    setIsSavingFeatures,
    setIsSavingDateShifts,
    setIsDateShiftsOpen,
    applySnapshot,
    loadRows,
    fieldsRef,
    serverFieldsRef,
    featuresRef,
    lastSavedFeaturesRef,
    featuresSyncReadyRef,
    saveTimerRef,
    onResetLayoutToDefault,
    setColumnOrderOverride,
  });

  /* ── Row mutation handlers (extracted hook) ──────────────────────────────────────
   * persistRowValues, handleRowUpdate, handleBulkUpdate, handleBulkUpdateByScope,
   * handleRowDelete, handleRowDeleteByScope, handleDuplicateRow, handleImportRows,
   * handleRefreshExamDayView, handleSyncCalling, handleCallingExpandModeChange,
   * + massEditJob, callingSyncJob, syncingCalling, importingExamDay state.
   * ─────────────────────────────────────────────────────────────────────────────── */
  const {
    persistRowValues,
    handleRowUpdate,
    handleBulkUpdate,
    handleBulkUpdateByScope,
    handleRowDelete,
    handleRowDeleteByScope,
    handleDuplicateRow,
    handleImportRows,
    handleRefreshExamDayView,
    handleSyncCalling,
    handleCallingExpandModeChange,
    massEditJob,
    setMassEditJob,
    callingSyncJob,
    setCallingSyncJob,
    syncingCalling,
    setSyncingCalling,
    importingExamDay,
    setImportingExamDay,
  } = useExamExploreRowOps({
    examId,
    view,
    viewTitle,
    rows,
    fields,
    fieldsRef,
    features,
    callingExpand,
    callingLabel,
    centerListDateShifts,
    uniqueImportActive,
    uniqueRowKeys,
    examDayLive,
    callingLive,
    examDayPageRows,
    examDayDateFilterId,
    createFields,
    rowsPageKey,
    rowsSearch,
    rowsFilters,
    setMessage,
    setRowsCache,
    setFeatures,
    setFeaturesDirty,
    lastSavedFeaturesRef,
    invalidateRows,
    loadRows,
    queryClient,
  });

  const presetOps = useExamExplorePresetOps({
    confirm,
    examId,
    view,
    viewTitle,
    tableInfo,
    fields,
    matchedPreset,
    applySnapshot,
    syncColumnOrderFromPresetFields,
    loadRows,
    featuresRef,
    setPresets,
    setMessage,
    setTableError,
    autoLoadMatchedPreset: isAdmin,
    pageReady: status === 'ready',
  });
  const {
    creating,
    isReloadPresetOpen,
    setIsReloadPresetOpen,
    reloadPresetId,
    setReloadPresetId,
    handleCreateTable,
    handleUpdateFromPreset,
    handleLoadPreset,
    openReloadPreset: openReloadPresetBase,
    handleReloadFromPreset,
    handleSaveLayoutAsDefault: saveLayoutAsDefaultWithPreset,
  } = presetOps;

  const openReloadPreset = useCallback(
    (presetId = '') => openReloadPresetBase(presetId, viewPresets),
    [openReloadPresetBase, viewPresets],
  );

  const handleSaveLayoutAsDefault = useCallback(
    (prefs) => saveLayoutAsDefaultWithPreset(prefs, { onSaveLayoutAsDefault }),
    [saveLayoutAsDefaultWithPreset, onSaveLayoutAsDefault],
  );

  const {
    isCreateOpen,
    setIsCreateOpen,
    formError,
    submitting,
    openCreate,
    handleSubmit,
    renderFieldInput,
    importMatchKeys,
    importDefaultMatchKey,
    importExistingRows,
  } = useExamExploreCreateForm({
    examId,
    view,
    fields,
    exam,
    createFields,
    examSourceFields,
    uniqueRowKeys,
    rows,
    setRowsCache,
    rowsPageKey,
    setMessage,
  });

  const backButton = (
    <button
      type="button"
      className="exam-explore-back"
      onClick={() => navigate('/exams')}
      aria-label="Back to exam management"
      title="Back to exam management"
    >
      <ArrowLeft size={18} strokeWidth={2} />
    </button>
  );

  if (status === 'missing' || status === 'error') {
    return (
      <ExamExploreFatalState
        status={status}
        viewTitle={viewTitle}
        onBack={() => navigate('/exams')}
      />
    );
  }

  const pageLoading = status === 'loading';
  const hasTable = Boolean(tableInfo);
  const shiftVisGroups =
    view === DEFAULT_EXAM_VIEW
      ? buildDateShiftVisibilityGroups(effectiveDateShifts, fields)
      : [];
  const canToggleShiftColumns = shiftVisGroups.length > 0;
  // Plain computation (not a hook): this runs after the early returns above.
  const presetDiff = matchedPreset && fields.length ? diffPresetAgainstFields(matchedPreset.fields, fields) : null;
  const presetOutdated = Boolean(presetDiff && (presetDiff.changed.length || presetDiff.added.length || presetDiff.reordered));
  return (
    <PageShell className="exams-page exams-page--table exam-explore-page">
      <PageHeading
        leading={backButton}
        title={viewTitle}
        actions={
          !pageLoading && hasTable ? (
            <ExamExploreToolbar
              canFocusExamDate={canFocusExamDate}
              focusDateId={focusDateId}
              setFocusDateId={setFocusDateId}
              focusDateOptions={focusDateOptions}
              canFilterExamDayDate={canFilterExamDayDate}
              examDayDateFilterId={examDayDateFilterId}
              setExamDayDateFilterId={setExamDayDateFilterId}
              setRowsPage={setRowsPage}
              examDayDateFilterOptions={examDayDateFilterOptions}
              view={view}
              canToggleShiftColumns={canToggleShiftColumns}
              shiftVisBarOpen={shiftVisBarOpen}
              setShiftVisBarOpen={setShiftVisBarOpen}
              isAdmin={isAdmin}
              effectiveDateShifts={effectiveDateShifts}
              setIsDateShiftsOpen={setIsDateShiftsOpen}
              viewPresets={viewPresets}
              openReloadPreset={openReloadPreset}
              creating={creating}
              setIsBuilderOpen={setIsBuilderOpen}
              examDayLive={examDayLive}
              handleRefreshExamDayView={handleRefreshExamDayView}
              importingExamDay={importingExamDay}
              fields={fields}
              callingLive={callingLive}
              callingExpand={callingExpand}
              handleCallingExpandModeChange={handleCallingExpandModeChange}
              handleSyncCalling={handleSyncCalling}
              syncingCalling={syncingCalling}
              canCreateRow={canCreateRow}
              openCreate={openCreate}
              createFields={createFields}
            />
          ) : null
        }
      />

      {message && (
        <div className="exams-page-toast" role="status" aria-live="polite">
          {message}
        </div>
      )}

      {massEditJob ? (
        <ExamExploreMassEditChip
          job={massEditJob}
          isDarkMode={isDarkMode}
          onDismiss={() => setMassEditJob(null)}
        />
      ) : null}

      {callingSyncJob ? (
        <CallingSyncProgressModal
          job={callingSyncJob}
          isDarkMode={isDarkMode}
          onDismiss={() => setCallingSyncJob(null)}
        />
      ) : null}

      {isAdmin && hasTable && presetOutdated && matchedPreset && (
        <ExamExplorePresetBanner
          matchedPreset={matchedPreset}
          presetDiff={presetDiff}
          creating={creating}
          onUpdateFromPreset={handleUpdateFromPreset}
          onReloadFromStart={openReloadPreset}
        />
      )}

      {view === DEFAULT_EXAM_VIEW &&
        !pageLoading &&
        shiftVisBarOpen &&
        canToggleShiftColumns &&
        hasTable &&
        fields.length > 0 &&
        !rowsLoading &&
        layoutReady && (
        <DateShiftVisibilityBar
          key={shiftVisApiEpoch}
          dateShifts={effectiveDateShifts}
          fields={fields}
          visibilityApiRef={tableVisibilityApiRef}
        />
      )}

      <ExamExploreTablePanel
        pageLoading={pageLoading}
        hasTable={hasTable}
        fields={fields}
        rowsLoading={rowsLoading}
        layoutReady={layoutReady}
        isDarkMode={isDarkMode}
        viewTitle={viewTitle}
        isAdmin={isAdmin}
        examDayLive={examDayLive}
        callingLive={callingLive}
        matchedPreset={matchedPreset}
        exam={exam}
        tableError={tableError}
        viewPresets={viewPresets}
        creating={creating}
        onCreateTable={handleCreateTable}
        onLoadPreset={handleLoadPreset}
        layoutEpoch={layoutEpoch}
        presetOrderEpoch={presetOrderEpoch}
        savedLayoutPrefs={savedLayoutPrefs}
        presetLayout={presetLayout}
        dateShiftLayoutEpoch={dateShiftLayoutEpoch}
        configVersion={configVersion}
        layoutTableId={layoutTableId}
        tableColumns={tableColumns}
        displayTableRows={displayTableRows}
        getExportRows={getExportRows}
        handleRefreshExamDayView={handleRefreshExamDayView}
        loadRows={loadRows}
        layoutPrefs={layoutPrefs}
        resolvedRowsPageSize={resolvedRowsPageSize}
        rowsPageSize={rowsPageSize}
        tableVisibilityApiRef={tableVisibilityApiRef}
        view={view}
        setShiftVisApiEpoch={setShiftVisApiEpoch}
        handleLayoutPrefsChange={handleLayoutPrefsChange}
        canSaveLayoutAsDefault={canSaveLayoutAsDefault}
        hasUserLayoutOverride={hasUserLayoutOverride}
        handleSaveLayoutAsDefault={handleSaveLayoutAsDefault}
        handleResetLayoutToDefault={handleResetLayoutToDefault}
        handleRowUpdate={handleRowUpdate}
        handleBulkUpdate={handleBulkUpdate}
        handleBulkUpdateByScope={handleBulkUpdateByScope}
        handleRowDelete={handleRowDelete}
        handleRowDeleteByScope={handleRowDeleteByScope}
        handleDuplicateRow={handleDuplicateRow}
        handleImportRows={handleImportRows}
        importMatchKeys={importMatchKeys}
        importDefaultMatchKey={importDefaultMatchKey}
        importExistingRows={importExistingRows}
        tablePerms={tablePerms}
        handleFeaturesChange={handleFeaturesChange}
        handleSaveFeatures={handleSaveFeatures}
        isSavingFeatures={isSavingFeatures}
        featuresDirty={featuresDirty}
        features={features}
        displayTotal={displayTotal}
        rowsPage={rowsPage}
        ALLOWED_PAGE_SIZES={ALLOWED_PAGE_SIZES}
        setUserPageSize={setUserPageSize}
        setRowsPageSize={setRowsPageSize}
        setRowsPage={setRowsPage}
        rowsSearchInput={rowsSearchInput}
        setRowsSearchInput={setRowsSearchInput}
        rowsFilters={rowsFilters}
        setRowsFilters={setRowsFilters}
      />

      <ExamExploreAuxiliaryModals
        isCreateOpen={isCreateOpen}
        setIsCreateOpen={setIsCreateOpen}
        label={label}
        formError={formError}
        createFields={createFields}
        renderFieldInput={renderFieldInput}
        submitting={submitting}
        handleSubmit={handleSubmit}
        isReloadPresetOpen={isReloadPresetOpen}
        setIsReloadPresetOpen={setIsReloadPresetOpen}
        creating={creating}
        viewTitle={viewTitle}
        viewPresets={viewPresets}
        reloadPresetId={reloadPresetId}
        setReloadPresetId={setReloadPresetId}
        handleReloadFromPreset={handleReloadFromPreset}
        isBuilderOpen={isBuilderOpen}
        setIsBuilderOpen={setIsBuilderOpen}
        fields={fields}
        examSourceFields={examSourceFields}
        examId={examId}
        view={view}
        hiddenExamDayShiftIds={hiddenExamDayShiftIds}
        examDayLive={examDayLive}
        handleFieldsChange={handleFieldsChange}
        effectiveDateShifts={effectiveDateShifts}
        features={features}
        featuresRef={featuresRef}
        fieldsRef={fieldsRef}
        handleSaveFeatures={handleSaveFeatures}
        setDateShiftLayoutEpoch={setDateShiftLayoutEpoch}
        uniqueRowKeys={uniqueRowKeys}
        uniqueRowAggregates={uniqueRowAggregates}
        isDateShiftsOpen={isDateShiftsOpen}
        presetWithDateShifts={presetWithDateShifts}
        tableVisibilityApiRef={tableVisibilityApiRef}
        isSavingDateShifts={isSavingDateShifts}
        setIsDateShiftsOpen={setIsDateShiftsOpen}
        handleApplyDateShifts={handleApplyDateShifts}
      />
    </PageShell>
  );
};
