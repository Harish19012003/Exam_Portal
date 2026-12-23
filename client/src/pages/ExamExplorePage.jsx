import { useConfirm, useFeedback } from '../feedback';
import { diagnoseExamDayBlank } from './exams/examDayBlankReason';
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
  examViewTableId,
  isExamDayView,
  isExamViewKey,
  isCallingRowsView,
  isOperatorGuardCallingView,
  resolveCallingExpandForLabel,
  resolveCallingLabelConfig,
  supportsServerUniqueRollup,
} from '@exam-view/shared';
import { useExamRowFacets, useExamRows, useInvalidateExams } from '../hooks/useExamsQuery';
import { useExamTableSocket } from '../hooks/useExamTableSocket';
import { useTableLayoutPrefs } from '../hooks/useTableLayoutPrefs';
import { useUrlListState, useUrlValue } from '../hooks/useUrlListState';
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
import { DEFAULT_EXAM_TABLE_FEATURES } from './exams/examTableConfig';
import {
  resolveUniqueImportFeatures,
  uniqueAggregateTargetKeys,
} from './exams/examUniqueRows';
import {
  DATE_SHIFT_ALL_DAY_KEY,
  applyDateShiftHiddenToVisibility,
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
import { CenterInfoModal } from './exams/CenterInfoModal';
import {
  isCenterInfoPopupActive,
  normalizeCenterInfoPopup,
} from './exams/centerInfoPopup';

export const ExamExplorePage = () => {
  const confirm = useConfirm();
  const feedback = useFeedback();
  /** Prevent re-spamming the blank-Exam-Day alert for the same cause. */
  const examDayBlankAlertKeyRef = useRef('');
  const queryClient = useQueryClient();
  const params = useParams();
  const examId = examIdFromUrl(params.examId);
  const view = isExamViewKey(params.subTab) ? params.subTab : DEFAULT_EXAM_VIEW;
  const { activeUsers } = useExamTableSocket(examId, view);
  const viewTitle = examViewLabel(view);
  const navigate = useNavigate();
  const configVersion = useConfigLists();
  const { setBreadcrumbTail } = useOutletContext() || {};
  const { access, me, can } = useAccess();
  /** Creating the table / changing its columns needs the explore table's configure right. */
  const accessTable = examViewTableId(view);
  const isAdmin = can(accessTable, 'configure') || can('exam_rows', 'configure');
  const canCreateRow = can(accessTable, 'create');

  const [exam, setExam] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ready | missing | error
  const [tableInfo, setTableInfo] = useState(null); // exam_tables row, or null when not created
  const [fields, setFields] = useState([]);
  const [features, setFeatures] = useState(() => tableFeaturesFor(null));
  const { invalidateRows, setRows: setRowsCache } = useInvalidateExams();
  const [rowsPageSize, setRowsPageSize] = useState(
    () => Number(DEFAULT_EXAM_TABLE_FEATURES.defaultPageSize) || 20,
  );
  /**
   * Page, toolbar page size, search and header filters live in the URL (?page=&size=&q=&f=)
   * so they survive refresh. Header filters are server-applied for normal paging and
   * client-applied in unique-import mode.
   */
  const {
    rowsPage,
    setRowsPage,
    userPageSize,
    setUserPageSize,
    rowsSearchInput,
    setRowsSearchInput,
    rowsSearch,
    setRowsSearch,
    rowsFilters,
    setRowsFilters,
  } = useUrlListState({ searchDebounceMs: null });
  /** Focus exam date for Unique-import pages (sheet-style Total Center / Max All Day). */
  const [focusDateId, setFocusDateId] = useUrlValue('date', '');
  /** Exam Day date filter — empty = Show All dates for the page. */
  const [examDayDateFilterId, setExamDayDateFilterId] = useUrlValue('day', '');

  const [tableError, setTableError] = useState('');
  const [presets, setPresets] = useState([]);
  const [message, setMessage] = useState('');
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [isAiPortalOpen, setIsAiPortalOpen] = useState(false);
  /** Center Code popover: row + cell anchor for positioning. */
  const [centerInfo, setCenterInfo] = useState(null);
  const [isDateShiftsOpen, setIsDateShiftsOpen] = useState(false);
  const [isSavingDateShifts, setIsSavingDateShifts] = useState(false);
  /** Bumped when date×shift template widths/colors save — forces table remount. */
  const [dateShiftLayoutEpoch, setDateShiftLayoutEpoch] = useState(0);
  /** Lets Date shifts modal hide/show shift column groups on the live Center list. */
  const tableVisibilityApiRef = useRef(null);
  const [featuresDirty, setFeaturesDirty] = useState(false);
  const [isSavingFeatures, setIsSavingFeatures] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(
    () => document.documentElement.getAttribute('data-theme') === 'dark' || localStorage.getItem('theme') === 'dark',
  );

  const featuresRef = useRef(features);
  featuresRef.current = features;

  const centerInfoPopup = useMemo(
    () => normalizeCenterInfoPopup(features?.centerInfoPopup),
    [
      features?.centerInfoPopup,
      features?.centerInfoPopup?.layout,
      features?.centerInfoPopup?.fieldKeys,
      features?.centerInfoPopup?.fullRowKeys,
      features?.centerInfoPopup?.enabled,
    ],
  );
  const centerInfoPopupActive = isCenterInfoPopupActive(features);

  useEffect(() => {
    setCenterInfo(null);
  }, [view, examId]);

  // Shared by service + tab (all Bio-Metric Center lists share one layout). Extra
  // exam-only columns stay on that exam; missing keys in the shared layout are ignored.
  // Wait for `exam` so layout id is stable (service key) — switching null→per-exam→service
  // used to load two page sizes (Feature default 15, then saved 50).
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

  const ALLOWED_PAGE_SIZES = useMemo(
    () => [10, 15, 20, 25, 50, 100, 200, 500],
    [],
  );

  // Preset layout pageSize (service default) — same source the grid uses when org layout has none.
  const presetLayoutPageSize = useMemo(() => {
    const preset = findPresetForService(presets, serviceValue, view);
    const n = Number(preset?.layout?.pageSize);
    return Number.isFinite(n) && ALLOWED_PAGE_SIZES.includes(n) ? n : null;
  }, [presets, serviceValue, view, ALLOWED_PAGE_SIZES]);

  // Block rows until exam + saved layout config are ready — one limit only.
  const pageSizeReady =
    Boolean(tableInfo) && Boolean(exam) && Boolean(layoutTableId) && layoutReady;

  /**
   * One page size for the rows API — match saved display config only.
   * Priority: user override → saved/org layout pageSize → preset layout pageSize → default.
   * Never fetch until layoutReady (see useTableLayoutPrefs) or we reintroduce limit=20 then 50.
   */
  const resolvedRowsPageSize = useMemo(() => {
    if (!pageSizeReady) return null;
    if (userPageSize != null && ALLOWED_PAGE_SIZES.includes(Number(userPageSize))) {
      return Number(userPageSize);
    }
    const saved = Number(savedLayoutPrefs?.pageSize);
    if (Number.isFinite(saved) && ALLOWED_PAGE_SIZES.includes(saved)) return saved;
    if (presetLayoutPageSize != null) return presetLayoutPageSize;
    return Number(DEFAULT_EXAM_TABLE_FEATURES.defaultPageSize) || 20;
  }, [
    userPageSize,
    pageSizeReady,
    savedLayoutPrefs?.pageSize,
    presetLayoutPageSize,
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
    let base = savedLayoutPrefs || (layoutSource === 'none' ? presetLayout : null);
    // Chip-off date×shift keys stay hidden even if an older saved layout still has them on.
    const hideCfg = features?.dateShifts;
    if (
      view === DEFAULT_EXAM_VIEW &&
      base &&
      typeof base === 'object' &&
      Array.isArray(hideCfg?.hiddenColumnKeys) &&
      hideCfg.hiddenColumnKeys.length
    ) {
      base = {
        ...base,
        columnVisibility: applyDateShiftHiddenToVisibility(base.columnVisibility, hideCfg),
      };
    }
    if (Array.isArray(columnOrderOverride) && columnOrderOverride.length > 0) {
      return { ...(base && typeof base === 'object' ? base : {}), columnOrder: columnOrderOverride };
    }
    return base;
  }, [savedLayoutPrefs, layoutSource, presetLayout, columnOrderOverride, view, features?.dateShifts]);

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

  // Same Unique-import resolution on every tab (and on the server slim payload).
  const uniqueImportResolved = useMemo(
    () => resolveUniqueImportFeatures(features, matchedPreset?.features),
    [features, matchedPreset?.features],
  );
  const uniqueRowKeys = uniqueImportResolved.uniqueRowKeys;
  const uniqueRowAggregates = uniqueImportResolved.uniqueRowAggregates;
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
  const callingLabel = useMemo(
    () =>
      resolveCallingLabelConfig(features?.callingLabel, matchedPreset?.features?.callingLabel),
    [features?.callingLabel, matchedPreset?.features?.callingLabel],
  );
  const callingExpand = useMemo(() => {
    const raw =
      features?.callingExpand != null
        ? features.callingExpand
        : matchedPreset?.features?.callingExpand;
    return resolveCallingExpandForLabel(raw, callingLabel);
  }, [features?.callingExpand, matchedPreset?.features?.callingExpand, callingLabel]);
  // Unique import: load every shared center, then page in the UI — except views that
  // server-rollup + page (Op/Guard List, Bio Address) to stop multi‑MB all=1 downloads.
  // Exam Day: server-paginate Center list, expand only this page (prefer one exam date).
  // Op/Guard Calling: own row bag with server pagination (never all:true).
  const uniqueServerRollup =
    uniqueImportActive && !examDayLive && supportsServerUniqueRollup(view);
  const loadAllSharedCenters = uniqueImportActive && !examDayLive && !uniqueServerRollup;
  /** Slim API payload to this tab’s columns (Exam Day still reads center-list rows). */
  const rowsSlimForView = examDayLive ? EXAM_DAY_VIEW : view;
  // Wait for bootstrap ready + layout page size so Unique-import (all vs page)
  // and pageSize are stable — avoids 15-then-50 / page-then-all double fetches.
  const rowsQueryEnabled =
    status === 'ready' &&
    Boolean(examId) &&
    Boolean(tableInfo) &&
    resolvedRowsPageSize != null;
  const rowsSearchTrimmed = String(rowsSearch || '').trim();
  const rowsQuery = useExamRows(examId, {
    view: examDayLive ? DEFAULT_EXAM_VIEW : view,
    slimForView: rowsSlimForView,
    ...(loadAllSharedCenters
      ? { all: true }
      : {
          page: rowsPage,
          limit: resolvedRowsPageSize || rowsPageSize,
          search: rowsSearch,
          // searchKeys only matter when searching — skip the huge key list on open.
          ...(rowsSearchTrimmed ? { searchKeys: rowSearchKeys } : {}),
          filters: rowsFilters,
          // Unique-import focus date, or Exam Day date filter (centers with Max Day N > 0).
          ...((uniqueServerRollup && focusDateId) ||
          (examDayLive && examDayDateFilterId)
            ? {
                focusDateId: examDayLive ? examDayDateFilterId : focusDateId,
              }
            : {}),
        }),
    enabled: rowsQueryEnabled,
  });
  // Same-view search/filter keeps previous rows via placeholderData; show them
  // (with a top loading strip) instead of blanking the grid. Tab/exam switches
  // do not keep placeholder data (see keepSameViewRows in useExamsQuery).
  const rows = rowsQuery.data?.rows || [];
  const rowsTotal = Number(rowsQuery.data?.total) || 0;
  const rowsHaveCurrentData = Boolean(rowsQuery.data);
  const rowsLoading =
    Boolean(tableInfo) &&
    (status !== 'ready' ||
      resolvedRowsPageSize == null ||
      (rowsQuery.isPending && !rowsHaveCurrentData));
  /** In-place refetch (search / filter / page) — strip only, not full skeleton. */
  const rowsFetching =
    Boolean(tableInfo) &&
    rowsHaveCurrentData &&
    (rowsQuery.isFetching || rowsQuery.isPlaceholderData === true);
  const rowsPageKey = loadAllSharedCenters
    ? { all: true, view, slimForView: rowsSlimForView }
    : {
        page: rowsPage,
        limit: resolvedRowsPageSize || rowsPageSize,
        view: examDayLive ? DEFAULT_EXAM_VIEW : view,
        slimForView: rowsSlimForView,
        ...(examDayLive && examDayDateFilterId
          ? { focusDateId: examDayDateFilterId }
          : {}),
      };

  // Set-filter DB facets (option lists + counts) — not the current page slice.
  const FACET_FIELD_TYPES = useMemo(
    () => new Set(['status', 'dropdown', 'select', 'multiselect', 'tags', 'smartPick']),
    [],
  );
  const facetKeys = useMemo(
    () =>
      (fields || [])
        .filter(
          (f) =>
            f?.key &&
            (f.filterAsList || FACET_FIELD_TYPES.has(String(f.dataType || ''))),
        )
        .map((f) => String(f.key)),
    [fields, FACET_FIELD_TYPES],
  );
  // Defer facets until rows have painted — facets were racing rows (~1.4s) on open.
  const facetsQuery = useExamRowFacets(examId, {
    keys: facetKeys,
    search: loadAllSharedCenters ? '' : rowsSearch,
    ...(rowsSearchTrimmed ? { searchKeys: rowSearchKeys } : {}),
    filters: loadAllSharedCenters ? undefined : rowsFilters,
    view: examDayLive ? DEFAULT_EXAM_VIEW : view,
    enabled:
      rowsQueryEnabled &&
      Boolean(rowsQuery.data) &&
      facetKeys.length > 0 &&
      !isCallingRowsView(view),
  });
  const filterFacets = facetsQuery.data?.facets || {};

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
  const centerListFields = useMemo(() => {
    const fromTable = centerTableQuery.data?.fields;
    if (Array.isArray(fromTable) && fromTable.length) return fromTable;
    if (Array.isArray(centerListPreset?.fields) && centerListPreset.fields.length) {
      return fieldsFromPreset(centerListPreset.fields);
    }
    return [];
  }, [centerTableQuery.data?.fields, centerListPreset]);
  const centerListDateShifts = useMemo(() => {
    if (!needsCenterDateShifts) return effectiveDateShifts;
    return resolveDateShiftsConfig(
      centerTableQuery.data?.features?.dateShifts,
      centerListPreset?.features?.dateShifts ||
        presetWithDateShifts?.features?.dateShifts ||
        effectiveDateShifts,
      centerListFields,
    );
  }, [
    needsCenterDateShifts,
    centerTableQuery.data?.features?.dateShifts,
    centerListPreset,
    presetWithDateShifts,
    effectiveDateShifts,
    centerListFields,
  ]);
  /** Center-list columnVisibility + chip-off keys → hidden shift ids for Exam Day. */
  const hiddenExamDayShiftIds = useMemo(() => {
    if (!examDayLive) return new Set();
    const columnVisibility = applyDateShiftHiddenToVisibility(
      (centerListLayoutPrefs && typeof centerListLayoutPrefs === 'object'
        ? centerListLayoutPrefs.columnVisibility
        : null) || {},
      centerListDateShifts,
    );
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
    appliedView,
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

  /** Snapshot for this route view is painted — false mid-switch (avoids empty/preset flash). */
  const viewApplied = appliedView === view;
  /** Revisit / warm cache: keep the grid mounted instead of flashing TableSkeleton. */
  const showTableSkeleton =
    status === 'loading' ||
    // Unsettled route view — don't keep painting the previous tab's grid.
    !viewApplied ||
    (viewApplied &&
      Boolean(tableInfo) &&
      fields.length > 0 &&
      (rowsLoading || !layoutReady) &&
      !rowsHaveCurrentData);
  // Only show "Load preset" / empty after this tab's snapshot is applied with no table.
  // Mid-switch must never flash PresetActions over a working exam.
  const showPresetEmpty =
    viewApplied && status === 'ready' && !tableInfo && !showTableSkeleton;
  const showNoFieldsEmpty =
    viewApplied &&
    status === 'ready' &&
    Boolean(tableInfo) &&
    fields.length === 0 &&
    !showTableSkeleton;

  const {
    tableColumns,
    tablePerms,
    createFields,
    examSourceFields,
    savedTableRows,
    tableRows,
    uniqueAllRows,
    examDayPageRows,
    examDayExpandSkipped,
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
    focusDateTitle,
    callingStatusCounts: features?.callingStatusCounts,
    centerInfoPopupActive,
    rows,
    exam,
    rowsSearch,
    rowsFilters,
    rowsPage,
    rowsPageSize,
    rowsTotal,
    serverUniqueRollup: uniqueServerRollup,
  });

  const examDayBlankDiagnosis = useMemo(() => {
    const tableReady = Boolean(tableInfo);
    if (
      !examDayLive ||
      status === 'loading' ||
      showTableSkeleton ||
      rowsLoading ||
      rowsFetching
    ) {
      return null;
    }
    if (showPresetEmpty || showNoFieldsEmpty) {
      return diagnoseExamDayBlank({
        hasTable: tableReady,
        fieldsCount: fields.length,
        displayRowCount: 0,
      });
    }
    if (!tableReady || fields.length === 0) return null;
    if (displayTableRows.length > 0) return null;
    return diagnoseExamDayBlank({
      hasTable: tableReady,
      fieldsCount: fields.length,
      centerRows: tableRows,
      rowsTotal,
      dateShiftsConfig: centerListDateShifts,
      dateFilterId: examDayDateFilterId,
      rowsSearch,
      rowsFilters,
      expandSkipped: examDayExpandSkipped,
      displayRowCount: displayTableRows.length,
    });
  }, [
    examDayLive,
    status,
    tableInfo,
    showTableSkeleton,
    rowsLoading,
    rowsFetching,
    showPresetEmpty,
    showNoFieldsEmpty,
    fields.length,
    displayTableRows.length,
    tableRows,
    rowsTotal,
    centerListDateShifts,
    examDayDateFilterId,
    rowsSearch,
    rowsFilters,
    examDayExpandSkipped,
  ]);

  useEffect(() => {
    if (!examDayBlankDiagnosis) {
      examDayBlankAlertKeyRef.current = '';
      return undefined;
    }
    const key = `${examId}|${view}|${examDayBlankDiagnosis.code}`;
    if (examDayBlankAlertKeyRef.current === key) return undefined;
    examDayBlankAlertKeyRef.current = key;
    feedback.show('alert.warning', {
      title: examDayBlankDiagnosis.title,
      message: examDayBlankDiagnosis.reason,
      tertiary: examDayBlankDiagnosis.fix,
      okLabel: 'Got it',
    });
    return undefined;
  }, [examDayBlankDiagnosis, examId, view, feedback]);

  /**
   * Export must cover the full filtered set, not only the current pager page,
   * and must show display names (not stored user / lookup ids).
   */
  const getExportRows = useCallback(async () => {
    let built;
    if (uniqueServerRollup) {
      const payload = await listExamRows(examId, {
        all: true,
        view,
        slimForView: rowsSlimForView,
        search: rowsSearch,
        ...(rowsSearchTrimmed ? { searchKeys: rowSearchKeys } : {}),
        filters: rowsFilters,
        ...(focusDateId ? { focusDateId } : {}),
      });
      built = buildExamTableRows(Array.isArray(payload?.rows) ? payload.rows : []);
    } else if (uniqueImportActive && !examDayLive) {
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
        ...(examDayLive && examDayDateFilterId
          ? { focusDateId: examDayDateFilterId }
          : {}),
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
    uniqueServerRollup,
    uniqueImportActive,
    examDayLive,
    derivedFilteredRows,
    examId,
    rowsSearch,
    rowsSearchTrimmed,
    rowSearchKeys,
    rowsFilters,
    view,
    rowsSlimForView,
    focusDateId,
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
    appliedView,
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
              isAdmin={isAdmin}
              effectiveDateShifts={effectiveDateShifts}
              setIsDateShiftsOpen={setIsDateShiftsOpen}
              viewPresets={viewPresets}
              openReloadPreset={openReloadPreset}
              creating={creating}
              setIsBuilderOpen={setIsBuilderOpen}
              onOpenAiCallingPortal={() => setIsAiPortalOpen(true)}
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

      {isAdmin && viewApplied && hasTable && presetOutdated && matchedPreset && (
        <ExamExplorePresetBanner
          matchedPreset={matchedPreset}
          presetDiff={presetDiff}
          creating={creating}
          onUpdateFromPreset={handleUpdateFromPreset}
          onReloadFromStart={openReloadPreset}
        />
      )}

      <ExamExploreTablePanel
        pageLoading={pageLoading}
        showTableSkeleton={showTableSkeleton}
        showPresetEmpty={showPresetEmpty}
        showNoFieldsEmpty={showNoFieldsEmpty}
        hasTable={hasTable}
        fields={fields}
        rowsLoading={rowsLoading}
        rowsFetching={rowsFetching}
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
        importMatchCompositeKeys={uniqueRowKeys}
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
        filterFacets={filterFacets}
        onCenterInfoOpen={
          centerInfoPopupActive
            ? (row, anchor) => setCenterInfo({ row, anchor })
            : null
        }
        activeUsers={activeUsers}
        currentUserId={me?.id}
      />

      <CenterInfoModal
        open={Boolean(centerInfo?.row)}
        row={centerInfo?.row}
        anchor={centerInfo?.anchor}
        fields={fields}
        fieldKeys={centerInfoPopup.fieldKeys}
        layout={centerInfoPopup.layout}
        fullRowKeys={centerInfoPopup.fullRowKeys}
        isDarkMode={isDarkMode}
        onClose={() => setCenterInfo(null)}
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
        isAiPortalOpen={isAiPortalOpen}
        setIsAiPortalOpen={setIsAiPortalOpen}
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
