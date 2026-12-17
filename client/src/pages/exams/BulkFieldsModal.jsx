import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ListPlus, Plus, X } from 'lucide-react';
import {
  DEFAULT_EXAM_VIEW,
  EXAM_DAY_VIEW,
  examViewLabel,
  importedSourceLabel,
  isOwnRowSetView,
} from '@exam-view/shared';
import { orderExamDayImportFields } from './examDayExpand';
import { useConfirm } from '../../feedback';
import {
  EXAM_FIELD_TYPES,
  normalizeFieldKey,
  slugifyKey,
} from './examFieldTypes';
import { loadConfigDropdownLists } from '../settings/configStorage';
import { fetchConfigLists } from '../settings/configListApi';
import { listLookupSources } from './tableLookupApi';
import { toFieldDefinition } from './examBulkFields';
import { listAssignableTags } from './assigneeApi';
import { BulkFieldsNestedModals } from './BulkFieldsNestedModals';
import {
  focusDateTargetsFromAggregates,
  normalizeUniqueRowAggregates,
  normalizeUniqueRowKeys,
} from './examUniqueRows';
import {
  DATE_SHIFT_ALL_DAY_KEY,
  FOCUS_MAX_ALL_DAY_COLUMN_KEY,
  FOCUS_TOTAL_CENTER_COLUMN_KEY,
  allDayColumnLabel,
  dateShiftsConfigEqual,
  emptyAllDayColumn,
  emptyDateShiftColumnWidths,
  emptyDateShiftsConfig,
  emptySummaryColumn,
  ensureFocusDateFields,
  isFocusDateField,
  newShiftColumn,
  normalizeDateShiftColumnWidths,
  normalizeDateShiftsConfig,
  resolveDateShiftColumnWidth,
  summaryColumnLabel,
} from './dateShiftsConfig';
import {
  bulkTypesForView,
  isBulkableField,
  INITIAL_ROWS,
  MAX_ROWS,
  newRow,
  rowFromField,
  rowToItem,
  changedField,
  isBlank,
  validateRows,
  downloadSample,
} from './bulkFieldsFormModel';
import { useBulkFieldsPaste } from './useBulkFieldsPaste';
import { useBulkFieldsShiftDraft } from './useBulkFieldsShiftDraft';
import { runBulkFieldsImportFromTab } from './bulkFieldsImportFromTab';
import { handleBulkFieldsGridKeyDown } from './bulkFieldsGridNav';
import { dedupeRowsByKey, insertBulkRowsIntoGrid } from './bulkFieldsInsertRows';
import { useBulkFieldsRowDrag } from './useBulkFieldsRowDrag';
import { useBulkFieldsColumnPin } from './useBulkFieldsColumnPin.jsx';
import { useBulkFieldsExamDayImport } from './useBulkFieldsExamDayImport';
import { BulkFieldsToolbar } from './BulkFieldsToolbar';
import { BulkFieldsDateShiftsPanel } from './BulkFieldsDateShiftsPanel';
import { BulkFieldsGrid } from './BulkFieldsGrid';
import { BulkFieldsFooter } from './BulkFieldsFooter';
import { CallingStatusCountsModal } from './CallingStatusCountsModal';
import {
  callingStatusCountsLabel,
  normalizeCallingStatusCounts,
} from './callingStatusCounts';
import { buildUniqueRoleByKey } from './bulkFieldsUniqueRoleMap';
import { buildUniqueImportSummary } from './bulkFieldsUniqueImportSummary';
import { buildBulkFieldsSubmitPayload } from './bulkFieldsBuildSubmitPayload';
import { useBulkFieldsModalChrome } from './useBulkFieldsModalChrome';
import {
  combinedPartChoices,
  createBulkFieldsSummaryLookupHandlers,
  sharedBagFieldsForCombine,
} from './bulkFieldsSummaryLookupHandlers';

const isOpGuardListView = (view) => String(view || '').trim() === 'op-guard-list';

export const BulkFieldsModal = ({
  fields,
  onClose,
  onAdd,
  title = 'Bulk add fields',
  /** Where the user is editing, e.g. "Field preset · Bio-Metric · Mock Day". */
  workingContext = '',
  labelPlaceholder = 'e.g. Exam Type',
  keyPlaceholder = 'exam_type',
  reservedKeys = [],
  allowUnique = false,
  saving = false,
  error = '',
  examSourceFields = [],
  /** When set with currentView, enables “Import from tab” on an exam page. */
  examId = null,
  currentView = null,
  /** Other field presets — enables “Import from preset” on Settings → Field presets. */
  presetSources = null,
  sourcesEmptyHint = '',
  /** Open the Import picker as soon as Bulk add opens (rail shortcut “+ Import from preset”). */
  autoOpenImport = false,
  /** Prefill Import’s source preset (from the rail preset dropdown). */
  initialImportPresetId = '',
  /** Current preset service — maps sharedFromView → source preset name for badges. */
  currentServiceValue = '',
  /** Existing unique-import config (features) so Import can re-edit it. */
  uniqueRowKeys = null,
  uniqueRowAggregates = null,
  /** Apply unique keys / count / sum as soon as Import finishes (don’t wait for Bulk Save). */
  onUniqueImportChange = null,
  /** Op List: Calling status → number column map (`features.callingStatusCounts`). */
  callingStatusCounts = null,
  onCallingStatusCountsChange = null,
  /** Apply a field delete to the parent draft immediately so reopen doesn’t bring it back. */
  onFieldRemoved = null,
  /** Date × shift column template stored on features.dateShifts. */
  dateShifts = null,
  /**
   * Date shifts are Center list only. Defaults from `currentView === center-list`.
   * Pass false to hide even on Center list.
   */
  enableDateShifts = null,
  /** Center-list–hidden shift ids — skip those families in Exam Day import checklist. */
  hiddenExamDayShiftIds = null,
  /**
   * Device Master presets: show API header column (TrustView response key).
   * Stable when Label changes later; seeds from Label when empty on save.
   */
  enableApiHeader = false,
}) => {
  const examFieldOptions = (examSourceFields || [])
    .filter((f) => f?.key)
    .map((f) => ({ value: f.key, label: f.label || f.key }));
  const viewBulkTypes = useMemo(() => bulkTypesForView(currentView), [currentView]);
  const sourceLabelOpts = {
    presets: Array.isArray(presetSources) ? presetSources : [],
    preferredService: currentServiceValue,
  };
  const initialRows = () => {
    let existing = fields
      .filter((f) => isBulkableField(f, viewBulkTypes))
      .map((f) => {
        const row = rowFromField(f);
        // Backfill preset name for older imports that only stored the view key.
        if (row.sharedFromView && !row.sharedFromLabel) {
          const resolved = importedSourceLabel(row, sourceLabelOpts);
          if (resolved && resolved !== examViewLabel(row.sharedFromView)) {
            row.sharedFromLabel = resolved;
          }
        }
        return row;
      });
    // Exam Day: counts → Max Day N → Reached → Status → Max Status → First/Last T.
    if (String(currentView || '') === EXAM_DAY_VIEW) {
      existing = orderExamDayImportFields(existing);
    }
    // A Linked value points at the row (field) it reads from.
    existing.forEach((r) => {
      if (r.linkedKey) r.linkedRid = existing.find((x) => x.key === r.linkedKey)?.rid || '';
    });
    return [...existing, ...Array.from({ length: INITIAL_ROWS }, () => newRow())];
  };
  const [rows, setRows] = useState(initialRows);
  const existingCount = rows.filter((r) => r.existingId).length;
  const maxRows = MAX_ROWS + existingCount;
  const bodyRef = useRef(null);
  const focusHandleRidRef = useRef(null);
  useEffect(() => {
    const rid = focusHandleRidRef.current;
    if (!rid) return;
    focusHandleRidRef.current = null;
    tableRef.current?.querySelector(`[data-grip="${rid}"]`)?.focus();
  });
  const tableRef = useRef(null);
  const focusRidRef = useRef(null);

  const [tab, setTab] = useState('fields'); // 'fields' | 'dateShifts'
  /** Filter Bulk fields table by label / key / type. */
  const [fieldSearch, setFieldSearch] = useState('');
  const showDateShifts =
    enableDateShifts == null
      ? String(currentView || '') === DEFAULT_EXAM_VIEW
      : Boolean(enableDateShifts);
  useEffect(() => {
    if (!showDateShifts && tab === 'dateShifts') setTab('fields');
  }, [showDateShifts, tab]);

  const {
    showExamDayImport,
    examDayOpenPref,
    setExamDayOpenPref,
    examDayImportPlan,
    addExamDayImportColumns,
  } = useBulkFieldsExamDayImport({
    currentView,
    presetSources,
    currentServiceValue,
    hiddenExamDayShiftIds,
    rows,
    setRows,
    maxRows,
    focusRidRef,
    setTab,
  });
  const initialDateShifts = useMemo(
    () => normalizeDateShiftsConfig(dateShifts || emptyDateShiftsConfig()),
    // Only seed from the prop when the modal mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [shiftDraft, setShiftDraft] = useState(() => {
    const cfg = normalizeDateShiftsConfig(dateShifts || emptyDateShiftsConfig());
    return {
      summaryColumn: { ...cfg.summaryColumn },
      allDayColumn: { ...cfg.allDayColumn },
      columnWidths: { ...cfg.columnWidths },
      // Keep one blank row so the user can type immediately.
      shifts: cfg.shifts.length ? cfg.shifts.map((s) => ({ ...s })) : [newShiftColumn()],
    };
  });
  const dateShiftsDirty = useMemo(() => {
    if (!showDateShifts) return false;
    const next = normalizeDateShiftsConfig({
      summaryColumn: shiftDraft.summaryColumn,
      allDayColumn: shiftDraft.allDayColumn,
      columnWidths: shiftDraft.columnWidths,
      shifts: shiftDraft.shifts,
      dates: initialDateShifts.dates,
    });
    return !dateShiftsConfigEqual(initialDateShifts, next);
  }, [shiftDraft, initialDateShifts, showDateShifts]);
  const columnWidths = normalizeDateShiftColumnWidths(shiftDraft.columnWidths);
  const filledShiftCount = shiftDraft.shifts.filter((s) => String(s.label || '').trim()).length;
  const shiftMaxCount = shiftDraft.shifts.filter(
    (s) => String(s.label || '').trim() && s.maxEnabled,
  ).length;
  const summaryOn = Boolean(shiftDraft.summaryColumn?.enabled);
  const allDayOn = Boolean(shiftDraft.allDayColumn?.enabled);
  const summaryHeader = summaryColumnLabel(shiftDraft.summaryColumn);
  const allDayHeader = allDayColumnLabel(shiftDraft.allDayColumn);
  const confirm = useConfirm();
  const [removedIds, setRemovedIds] = useState([]); // existing field ids to delete on save
  /** User deleted Date Total Center / Date Max All Day — don’t auto-reinsert them this session. */
  const [suppressedFocusKeys, setSuppressedFocusKeys] = useState(() => new Set());
  /** Ids already pushed to the parent draft via onFieldRemoved (don’t count as discardable). */
  const liveRemovedIdsRef = useRef(new Set());
  const [lookupSources, setLookupSources] = useState([]);
  const [assignableTags, setAssignableTags] = useState([]);
  const [importOpen, setImportOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryEditRid, setSummaryEditRid] = useState(null);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupEditRid, setLookupEditRid] = useState(null);
  const [combinedOpen, setCombinedOpen] = useState(false);
  const [combinedEditRid, setCombinedEditRid] = useState(null);
  /** Open Import modal scrolled to Unique import (edit existing unique key / count / sum). */
  const [importFocusUnique, setImportFocusUnique] = useState(false);
  /** Composite unique row keys / aggregates from “Unique import” — applied on Save via meta. */
  const [pendingUniqueRowKeys, setPendingUniqueRowKeys] = useState(null);
  const [pendingUniqueRowAggregates, setPendingUniqueRowAggregates] = useState(null);
  const [callingCountsOpen, setCallingCountsOpen] = useState(false);
  const hasUniqueImportConfig =
    (Array.isArray(uniqueRowKeys) && uniqueRowKeys.length > 0) ||
    (Array.isArray(pendingUniqueRowKeys) && pendingUniqueRowKeys.length > 0) ||
    (Array.isArray(uniqueRowAggregates) && uniqueRowAggregates.length > 0) ||
    (Array.isArray(pendingUniqueRowAggregates) && pendingUniqueRowAggregates.length > 0);
  const activeUniqueKeys = useMemo(
    () =>
      normalizeUniqueRowKeys(
        Array.isArray(pendingUniqueRowKeys) ? pendingUniqueRowKeys : uniqueRowKeys,
      ),
    [pendingUniqueRowKeys, uniqueRowKeys],
  );
  const activeUniqueAggregates = useMemo(
    () =>
      normalizeUniqueRowAggregates(
        Array.isArray(pendingUniqueRowAggregates)
          ? pendingUniqueRowAggregates
          : uniqueRowAggregates,
      ),
    [pendingUniqueRowAggregates, uniqueRowAggregates],
  );
  /** Per field key → roles in Unique import (unique key / count target / sum target or source). */
  const uniqueRoleByKey = useMemo(
    () => buildUniqueRoleByKey(activeUniqueKeys, activeUniqueAggregates),
    [activeUniqueKeys, activeUniqueAggregates],
  );

  // Presets / pages: show Date Total Center & Date Max All Day when Unique import needs them.
  // Skip keys the user deleted this session; always de-dupe by key (import + ensure can race).
  useEffect(() => {
    const { countTargetKey, sumTargetKey } = focusDateTargetsFromAggregates(activeUniqueAggregates);
    if (!countTargetKey && !sumTargetKey) return;
    setRows((prev) => {
      const filled = prev.filter((r) => String(r.key || '').trim());
      const blanks = prev.filter((r) => !String(r.key || '').trim());
      const stubFields = [];
      const stubSeen = new Set();
      for (const r of filled) {
        const k = String(r.key || '').trim();
        if (!k || stubSeen.has(k)) continue;
        stubSeen.add(k);
        stubFields.push({
          key: r.key,
          label: r.label,
          dataType: r.dataType || 'text',
          focusDateColumn: r.focusDateColumn,
          id: r.existingId || r.rid,
        });
      }
      const { fields: ensured, changed } = ensureFocusDateFields(stubFields, {
        countTargetKey: suppressedFocusKeys.has(FOCUS_TOTAL_CENTER_COLUMN_KEY)
          ? ''
          : countTargetKey,
        sumTargetKey: suppressedFocusKeys.has(FOCUS_MAX_ALL_DAY_COLUMN_KEY) ? '' : sumTargetKey,
      });
      const byKey = new Map(filled.map((r) => [String(r.key || '').trim(), r]));
      const parentByKey = new Map(
        (Array.isArray(fields) ? fields : [])
          .filter((f) => f?.key)
          .map((f) => [String(f.key).trim(), f]),
      );
      const nextFilled = [];
      const outSeen = new Set();
      for (const f of ensured) {
        const k = String(f.key || '').trim();
        if (!k || outSeen.has(k) || suppressedFocusKeys.has(k)) continue;
        outSeen.add(k);
        const existing = byKey.get(k);
        if (existing) {
          nextFilled.push({
            ...existing,
            focusDateColumn: f.focusDateColumn || existing.focusDateColumn,
            label: existing.label || f.label,
            dataType:
              k === FOCUS_TOTAL_CENTER_COLUMN_KEY || k === FOCUS_MAX_ALL_DAY_COLUMN_KEY
                ? 'number'
                : existing.dataType,
          });
        } else {
          // Prefer the parent field (may already exist from ExamFieldBuilder ensure).
          const parent = parentByKey.get(k);
          if (parent?.id) {
            nextFilled.push({
              ...rowFromField(parent),
              existingId: parent.id,
              orig: {
                label: parent.label || '',
                key: parent.key || '',
                dataType: parent.dataType || 'number',
              },
              keyTouched: true,
              focusDateColumn: f.focusDateColumn || parent.focusDateColumn,
            });
          } else {
            nextFilled.push({
              ...rowFromField({ ...f, id: undefined, dataType: 'number' }),
              existingId: null,
              orig: null,
              keyTouched: true,
              focusDateColumn: f.focusDateColumn,
            });
          }
        }
      }
      // Keep any non-focus filled rows that ensure dropped, still de-duped.
      for (const r of filled) {
        const k = String(r.key || '').trim();
        if (!k || outSeen.has(k)) continue;
        outSeen.add(k);
        nextFilled.push(r);
      }
      const next = [...nextFilled, ...blanks];
      if (!changed && next.length === prev.length) {
        const same = next.every((r, i) => r.rid === prev[i]?.rid && r.key === prev[i]?.key);
        if (same) return prev;
      }
      return next;
    });
  }, [activeUniqueAggregates, suppressedFocusKeys, fields]);
  const uniqueImportSummary = useMemo(
    () => buildUniqueImportSummary(rows, activeUniqueKeys, activeUniqueAggregates),
    [activeUniqueKeys, activeUniqueAggregates, rows],
  );

  const openImportModal = (focusUnique = false) => {
    setImportFocusUnique(Boolean(focusUnique));
    setImportOpen(true);
  };
  const canImportFromExam = Boolean(examId && currentView);
  // Explicit null = feature off; [] still shows the button (empty state inside the modal).
  const canImportFromPreset = !examId && Array.isArray(presetSources);
  const canImportShared = canImportFromExam || canImportFromPreset;
  useEffect(() => {
    if (autoOpenImport && canImportShared) openImportModal(false);
    // Only on open — the shortcut should not re-trigger after the picker closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    let cancelled = false;
    listLookupSources()
      .then((rows) => {
        if (!cancelled) setLookupSources(rows);
      })
      .catch(() => {});
    listAssignableTags()
      .then((rows) => {
        if (!cancelled) setAssignableTags(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const reservedSet = useMemo(() => new Set(reservedKeys), [reservedKeys]);
  const validation = useMemo(
    () => validateRows(rows, fields, reservedSet, removedIds),
    [rows, fields, reservedSet, removedIds],
  );
  const filled = validation.filter((v) => !v.blank);
  const errorCount = filled.filter((v) => Object.keys(v.errors).length).length;
  const validCount = filled.length - errorCount;
  // Linked rows point at their source by row id while editing; saving needs that field's key.
  const resolvedRows = useMemo(
    () =>
      rows.map((r) =>
        r.dataType === 'linked'
          ? { ...r, linkedFieldKey: rows.find((x) => x.rid === r.linkedRid)?.key.trim() || '' }
          : r,
      ),
    [rows],
  );
  const changedIds = useMemo(
    () => new Set(resolvedRows.filter((r) => r.existingId && changedField(r)).map((r) => r.rid)),
    [resolvedRows],
  );
  const newCount = rows.filter((r, i) => !r.existingId && !validation[i].blank).length;
  const updateCount = changedIds.size;
  const fieldPending = newCount + updateCount + removedIds.length;
  const uniqueKeysDirty = Array.isArray(pendingUniqueRowKeys) && pendingUniqueRowKeys.length > 0;
  const uniqueAggregatesDirty =
    Array.isArray(pendingUniqueRowAggregates) && pendingUniqueRowAggregates.length > 0;
  const uniqueImportDirty = uniqueKeysDirty || uniqueAggregatesDirty;
  // Drag reorder alone must unlock Save — content signatures do not change.
  const orderDirty = useMemo(() => {
    const original = (fields || []).filter((f) => isBulkableField(f, viewBulkTypes)).map((f) => `id:${f.id}`).join('\0');
    const current = rows
      .filter((r, i) => r.existingId || !validation[i].blank)
      .map((r) => (r.existingId ? `id:${r.existingId}` : `key:${String(r.key || '').trim()}`))
      .join('\0');
    return Boolean(original || current) && original !== current;
  }, [fields, rows, validation, viewBulkTypes]);
  const pending =
    fieldPending + (dateShiftsDirty ? 1 : 0) + (uniqueImportDirty ? 1 : 0) + (orderDirty ? 1 : 0);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        // An open dropdown menu takes the first Escape; the next one closes the modal.
        if (
          document.querySelector('.exams-search-select-portal') ||
          document.querySelector('.import-calc-pick-menu')
        ) {
          document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
          return;
        }
        requestClose();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
    // requestClose closes over latest pending counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirm, onClose, pending, removedIds, newCount, updateCount, dateShiftsDirty, uniqueImportDirty, orderDirty]);

  useEffect(() => {
    if (!focusRidRef.current) return;
    const el = bodyRef.current?.querySelector(`[data-rid="${focusRidRef.current}"] [data-col="label"]`);
    focusRidRef.current = null;
    el?.focus();
  }, [rows.length]);

  const update = (rid, patch) =>
    setRows((prev) => {
      const role = patch.scheduleRole;
      const exclusive = role === 'start' || role === 'end';
      return prev.map((r) => {
        if (r.rid === rid) return { ...r, ...patch };
        // Only one field can be Schedule start / Schedule end.
        if (exclusive && r.scheduleRole === role) return { ...r, scheduleRole: '' };
        return r;
      });
    });

  const setLabel = (rid, label) =>
    setRows((prev) =>
      prev.map((r) => {
        if (r.rid !== rid) return r;
        const next = { ...r, label };
        if (!r.keyTouched) next.key = label.trim() ? normalizeFieldKey(slugifyKey(label)) : '';
        return next;
      })
    );

  const addRow = (afterRid) => {
    setRows((prev) => {
      if (prev.length >= maxRows) return prev;
      const lastExisting = prev.reduce((n, r, i) => (r.existingId ? i : n), -1);
      const idx = Math.max(afterRid ? prev.findIndex((r) => r.rid === afterRid) : prev.length - 1, lastExisting);
      const source = prev[idx] || prev[prev.length - 1];
      const row = newRow(source?.dataType || 'text');
      focusRidRef.current = row.rid;
      const copy = [...prev];
      copy.splice(idx + 1, 0, row);
      return copy;
    });
  };

  const removeRow = (rid) => {
    const target = rows.find((r) => r.rid === rid);
    if (!target) return;
    const focusKey = String(target.key || '').trim();
    if (focusKey && isFocusDateField(target)) {
      setSuppressedFocusKeys((prev) => new Set([...prev, focusKey]));
    }
    if (target.existingId) {
      setRemovedIds((prev) => (prev.includes(target.existingId) ? prev : [...prev, target.existingId]));
      // Stick the delete on the parent draft immediately (preset / page form).
      if (typeof onFieldRemoved === 'function') {
        liveRemovedIdsRef.current.add(target.existingId);
        onFieldRemoved(target.existingId);
      }
    }
    setRows((prev) => {
      const next = prev.filter((r) => r.rid !== rid);
      return next.some((r) => !r.existingId) ? next : [...next, newRow()];
    });
  };

  const requestClose = async () => {
    const liveGone = liveRemovedIdsRef.current;
    const unsyncedRemoves = removedIds.filter((id) => !liveGone.has(id)).length;
    const discardable =
      newCount +
      updateCount +
      unsyncedRemoves +
      (dateShiftsDirty ? 1 : 0) +
      (uniqueImportDirty ? 1 : 0) +
      (orderDirty ? 1 : 0);
    if (discardable > 0) {
      const ok = await confirm({
        title: 'Discard unsaved changes?',
        message:
          'Edits in Bulk add are not kept unless you click Save. Deleted fields that were already removed from the list stay removed.',
        confirmLabel: 'Discard',
        destructive: true,
      });
      if (!ok) return;
    }
    onClose();
  };

  const { pinned, pinButton } = useBulkFieldsColumnPin(tableRef);
  // Config lists for the Options cell. Start from the local cache, then refresh from the server.
  const [configLists, setConfigLists] = useState(loadConfigDropdownLists);
  useEffect(() => {
    let cancelled = false;
    fetchConfigLists()
      .then((lists) => {
        if (!cancelled) setConfigLists(lists);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const configListChoices = useMemo(
    () => configLists.map((l) => ({ value: l.id, label: `${l.name} (${(l.options || []).length})` })),
    [configLists],
  );
  const [notice, setNotice] = useState('');
  // Type help tooltip: opens on hover/focus, or stays open after a click until dismissed.
  const [tip, setTip] = useState(null); // { top, left, maxHeight, pinned }

  useEffect(() => {
    if (!tip?.pinned) return undefined;
    const close = (e) => {
      if (!e.target.closest?.('.exams-bulk-tooltip, .exams-bulk-info-btn')) setTip(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [tip?.pinned]);

  useEffect(() => () => clearTimeout(tipTimer.current), []);

  const { handlePaste } = useBulkFieldsPaste({ rows, setRows, maxRows, fields, reservedKeys, setNotice });

  const fieldSearchQ = String(fieldSearch || '').trim().toLowerCase();
  const visibleFieldRows = useMemo(() => {
    const list = rows.map((row, i) => ({ row, i }));
    if (!fieldSearchQ) return list;
    return list.filter(({ row }) => {
      const label = String(row.label || '').toLowerCase();
      const key = String(row.key || '').toLowerCase();
      const apiHeader = String(row.apiHeader || '').toLowerCase();
      const type = String(row.dataType || '').toLowerCase();
      return (
        label.includes(fieldSearchQ) ||
        key.includes(fieldSearchQ) ||
        apiHeader.includes(fieldSearchQ) ||
        type.includes(fieldSearchQ)
      );
    });
  }, [rows, fieldSearchQ]);

  const {
    dragRid,
    setDragRid,
    dragOverRid,
    setDragOverRid,
    isFieldDraggingRef,
    stopFieldDragAutoScroll,
    noteFieldDragPointer,
  } = useBulkFieldsRowDrag(bodyRef);

  const moveRow = (fromRid, toRid) => {
    if (!fromRid || !toRid || fromRid === toRid) return;
    setRows((prev) => {
      const from = prev.findIndex((r) => r.rid === fromRid);
      const to = prev.findIndex((r) => r.rid === toRid);
      if (from < 0 || to < 0) return prev;
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const nudgeRow = (rid, delta) => {
    setRows((prev) => {
      const from = prev.findIndex((r) => r.rid === rid);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
    focusHandleRidRef.current = rid;
  };

  const duplicateRow = (rid) =>
    setRows((prev) => {
      if (prev.length >= maxRows) return prev;
      const idx = prev.findIndex((r) => r.rid === rid);
      const lastExisting = prev.reduce((n, r, i) => (r.existingId ? i : n), -1);
      const copy = { ...prev[idx], rid: newRow().rid, label: '', key: '', keyTouched: false, existingId: null, orig: null, lockOptions: false };
      focusRidRef.current = copy.rid;
      const next = [...prev];
      next.splice(Math.max(idx, lastExisting) + 1, 0, copy);
      return next;
    });

  const clearAll = () => {
    setRemovedIds([]);
    setRows(initialRows());
    setNotice('');
  };

  const insertBulkRows = (additions, notice) => {
    if (!additions.length) {
      setNotice('Those fields are already in this list.');
      return;
    }
    setRows((prev) => insertBulkRowsIntoGrid({ additions, prev, maxRows }));
    setNotice(notice);
    setTab('fields');
  };

  const {
    openSummaryModal,
    openLookupModal,
    openCombinedModal,
    handleLookupSave,
    handleSummarySave,
    handleCombinedSave,
  } = createBulkFieldsSummaryLookupHandlers({
      rows,
      summaryEditRid,
      lookupEditRid,
      combinedEditRid,
      setSummaryEditRid,
      setSummaryOpen,
      setLookupEditRid,
      setLookupOpen,
      setCombinedEditRid,
      setCombinedOpen,
      update,
      setNotice,
      insertBulkRows,
      setTab,
      maxRows,
    });

  const handleImportFromTab = (result) =>
    runBulkFieldsImportFromTab({
      result,
      rows,
      examId,
      setPendingUniqueRowKeys,
      setPendingUniqueRowAggregates,
      onUniqueImportChange,
      setNotice,
      insertBulkRows,
      setTab,
    });

  const handleKeyDown = (e, row, isLast) => handleBulkFieldsGridKeyDown(e, row, isLast, addRow);

  const {
    dragShiftId,
    setDragShiftId,
    dragOverShiftId,
    setDragOverShiftId,
    addShiftRow,
    updateShiftLabel,
    updateShiftWidth,
    updateShiftMaxEnabled,
    removeShiftRow,
    moveShift,
    nudgeShift,
    clearShifts,
    patchSummary,
    patchAllDay,
    patchColumnWidth,
  } = useBulkFieldsShiftDraft(setShiftDraft);

  const handleSubmit = (e) => {
    e.preventDefault();
    const built = buildBulkFieldsSubmitPayload({
      pending,
      removedIds,
      orderDirty,
      fieldPending,
      errorCount,
      resolvedRows,
      validation,
      allowUnique,
      enableApiHeader,
      fields,
      dateShiftsDirty,
      shiftDraft,
      initialDateShifts,
      uniqueKeysDirty,
      pendingUniqueRowKeys,
      uniqueImportDirty,
      pendingUniqueRowAggregates,
    });
    if (!built || built.errorBlocked) return;
    const { skipFieldPayload, newDefs, updated, order, meta } = built;
    onAdd(newDefs, updated, skipFieldPayload ? [] : removedIds, order, meta);
  };

  const {
    cellError,
    jumpToFirstError: jumpToFirstErrorBase,
    firstErrorSummary,
    summaryEditRow,
    summaryPageFields,
    summaryTakenKeys,
    lookupInitial,
    tipTimer,
    showTip: showTipBase,
    hideTip: hideTipBase,
  } = useBulkFieldsModalChrome({
    rows,
    validation,
    summaryEditRid,
    lookupEditRid,
    lookupSources,
  });

  const jumpToFirstError = () => {
    setTab('fields');
    jumpToFirstErrorBase();
  };

  const showTip = (btn, pinned = false) => showTipBase(btn, setTip, pinned);
  const hideTip = (force = false) => hideTipBase(setTip, force);

  const nestedModalOpen = importOpen || summaryOpen || lookupOpen || combinedOpen;
  // Combined parts are edited only in the preset editor; exam pages keep combined columns read-only.
  const combinedEditRow = rows.find((r) => r.rid === combinedEditRid) || null;
  const combinedInitial = combinedEditRow
    ? {
      rid: combinedEditRow.rid,
      label: combinedEditRow.label,
      combineKeys: combinedEditRow.combineKeys,
      combineSeparator: combinedEditRow.combineSeparator,
    }
    : null;
  const sharedCombineFields = useMemo(
    () =>
      sharedBagFieldsForCombine({
        presetSources,
        currentServiceValue,
        currentView,
      }),
    [presetSources, currentServiceValue, currentView],
  );
  const combinedParts = combinedPartChoices(rows, combinedEditRid, sharedCombineFields);
  const requireCombinedPartsOnPage = isOwnRowSetView(currentView);
  const canEditCombined = !examId;

  return createPortal(
    <div
      className="exams-bulk-overlay"
      onMouseDown={(e) => {
        if (nestedModalOpen) return;
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        requestClose();
      }}
    >
      <form
        className="exams-bulk-modal"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="exams-bulk-header">
          <div className="exams-bulk-heading">
            <h2 className="exams-bulk-title">
              <ListPlus size={16} /> {title}
            </h2>
            {workingContext ? (
              <p className="exams-bulk-sub" title={workingContext}>
                Working on: <strong>{workingContext}</strong>
              </p>
            ) : null}
          </div>
          <button type="button" className="exams-drawer-close compact" onClick={requestClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <BulkFieldsToolbar
          tab={tab}
          setTab={setTab}
          showDateShifts={showDateShifts}
          showExamDayImport={showExamDayImport}
          rows={rows}
          validation={validation}
          filledShiftCount={filledShiftCount}
          allowUnique={allowUnique}
          fieldSearch={fieldSearch}
          setFieldSearch={setFieldSearch}
          addRow={addRow}
          maxRows={maxRows}
          canImportShared={canImportShared}
          canImportFromPreset={canImportFromPreset}
          openImportModal={openImportModal}
          openSummaryModal={openSummaryModal}
          hasUniqueImportConfig={hasUniqueImportConfig}
          showCallingStatusCounts={
            isOpGuardListView(currentView) || typeof onCallingStatusCountsChange === 'function'
          }
          callingStatusCountsSummary={callingStatusCountsLabel(callingStatusCounts)}
          openCallingStatusCounts={() => setCallingCountsOpen(true)}
          downloadSample={downloadSample}
          clearAll={clearAll}
          uniqueImportSummary={uniqueImportSummary}
          examDayImportPlan={examDayImportPlan}
          examDayOpenPref={examDayOpenPref}
          setExamDayOpenPref={setExamDayOpenPref}
          addExamDayImportColumns={addExamDayImportColumns}
          addShiftRow={addShiftRow}
          clearShifts={clearShifts}
        />
        {notice && (
          <div className="exams-bulk-notice" role="status">
            {notice}
          </div>
        )}

        {tab === 'dateShifts' && (
          <BulkFieldsDateShiftsPanel
            shiftDraft={shiftDraft}
            filledShiftCount={filledShiftCount}
            shiftMaxCount={shiftMaxCount}
            summaryOn={summaryOn}
            allDayOn={allDayOn}
            summaryHeader={summaryHeader}
            allDayHeader={allDayHeader}
            columnWidths={columnWidths}
            patchSummary={patchSummary}
            patchAllDay={patchAllDay}
            patchColumnWidth={patchColumnWidth}
            addShiftRow={addShiftRow}
            updateShiftLabel={updateShiftLabel}
            updateShiftWidth={updateShiftWidth}
            updateShiftMaxEnabled={updateShiftMaxEnabled}
            removeShiftRow={removeShiftRow}
            dragShiftId={dragShiftId}
            setDragShiftId={setDragShiftId}
            dragOverShiftId={dragOverShiftId}
            setDragOverShiftId={setDragOverShiftId}
            moveShift={moveShift}
            nudgeShift={nudgeShift}
          />
        )}

        {tab === 'fields' && (
          <BulkFieldsGrid
            bodyRef={bodyRef}
            tableRef={tableRef}
            visibleFieldRows={visibleFieldRows}
            rows={rows}
            validation={validation}
            changedIds={changedIds}
            existingCount={existingCount}
            allowUnique={allowUnique}
            enableApiHeader={enableApiHeader}
            fieldSearch={fieldSearch}
            fieldSearchQ={fieldSearchQ}
            pinned={pinned}
            pinButton={pinButton}
            dragRid={dragRid}
            setDragRid={setDragRid}
            dragOverRid={dragOverRid}
            setDragOverRid={setDragOverRid}
            isFieldDraggingRef={isFieldDraggingRef}
            noteFieldDragPointer={noteFieldDragPointer}
            stopFieldDragAutoScroll={stopFieldDragAutoScroll}
            update={update}
            setLabel={setLabel}
            handlePaste={handlePaste}
            handleKeyDown={handleKeyDown}
            addRow={addRow}
            moveRow={moveRow}
            duplicateRow={duplicateRow}
            removeRow={removeRow}
            nudgeRow={nudgeRow}
            cellError={cellError}
            openSummaryModal={openSummaryModal}
            openLookupModal={openLookupModal}
            openCombinedModal={canEditCombined ? openCombinedModal : null}
            openImportModal={openImportModal}
            lookupSources={lookupSources}
            assignableTags={assignableTags}
            configListChoices={configListChoices}
            examFieldOptions={examFieldOptions}
            viewBulkTypes={viewBulkTypes}
            uniqueRoleByKey={uniqueRoleByKey}
            canImportShared={canImportShared}
            sourceLabelOpts={sourceLabelOpts}
            labelPlaceholder={labelPlaceholder}
            keyPlaceholder={keyPlaceholder}
            tip={tip}
            setTip={setTip}
            showTip={showTip}
            hideTip={hideTip}
            tipTimer={tipTimer}
          />
        )}

        <BulkFieldsFooter
          tab={tab}
          error={error}
          filledShiftCount={filledShiftCount}
          shiftMaxCount={shiftMaxCount}
          allDayOn={allDayOn}
          allDayHeader={allDayHeader}
          summaryOn={summaryOn}
          summaryHeader={summaryHeader}
          dateShiftsDirty={dateShiftsDirty}
          errorCount={errorCount}
          firstErrorSummary={firstErrorSummary}
          fieldPending={fieldPending}
          orderDirty={orderDirty}
          newCount={newCount}
          updateCount={updateCount}
          removedIdsCount={removedIds.length}
          uniqueImportDirty={uniqueImportDirty}
          fieldSearchQ={fieldSearchQ}
          visibleRowCount={visibleFieldRows.length}
          totalRowCount={rows.length}
          pending={pending}
          saving={saving}
          jumpToFirstError={jumpToFirstError}
          onCancel={requestClose}
        />
      </form>
      <BulkFieldsNestedModals
        canImportShared={canImportShared}
        canImportFromExam={canImportFromExam}
        examId={examId}
        currentView={currentView}
        canImportFromPreset={canImportFromPreset}
        presetSources={presetSources}
        sourcesEmptyHint={sourcesEmptyHint}
        importOpen={importOpen}
        initialImportPresetId={initialImportPresetId}
        pendingUniqueRowKeys={pendingUniqueRowKeys}
        uniqueRowKeys={uniqueRowKeys}
        pendingUniqueRowAggregates={pendingUniqueRowAggregates}
        uniqueRowAggregates={uniqueRowAggregates}
        importFocusUnique={importFocusUnique}
        fields={fields}
        rows={rows}
        onCloseImport={() => {
          setImportOpen(false);
          setImportFocusUnique(false);
        }}
        onImportFromTab={handleImportFromTab}
        summaryOpen={summaryOpen}
        summaryPageFields={summaryPageFields}
        summaryTakenKeys={summaryTakenKeys}
        summaryEditRow={summaryEditRow}
        onCloseSummary={() => {
          setSummaryOpen(false);
          setSummaryEditRid(null);
        }}
        onSummarySave={handleSummarySave}
        lookupOpen={lookupOpen}
        lookupInitial={lookupInitial}
        combinedOpen={combinedOpen}
        combinedInitial={combinedInitial}
        combinedPartChoices={combinedParts}
        requireCombinedPartsOnPage={requireCombinedPartsOnPage}
        onCloseCombined={() => {
          setCombinedOpen(false);
          setCombinedEditRid(null);
        }}
        onCombinedSave={handleCombinedSave}
        onCloseLookup={() => {
          setLookupOpen(false);
          setLookupEditRid(null);
        }}
        onLookupSave={handleLookupSave}
      />
      <CallingStatusCountsModal
        open={callingCountsOpen}
        pageFields={rows
          .filter((r) => String(r.key || '').trim())
          .map((r) => ({ key: r.key, label: r.label, dataType: r.dataType }))}
        initialCounts={callingStatusCounts}
        onClose={() => setCallingCountsOpen(false)}
        onSave={(rules) => {
          const next = normalizeCallingStatusCounts(rules) || [];
          onCallingStatusCountsChange?.(next);
          setCallingCountsOpen(false);
        }}
      />
    </div>,
    document.body
  );
};
