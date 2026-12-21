/**
 * useExamExploreRowOps
 * ────────────────────
 * Thin composer — delegates to two focused sub-hooks and merges their APIs:
 *
 *   • useExamExploreRowMutations  — persist / update / bulk / delete / duplicate
 *   • useExamExploreImportOps     — CSV import, Exam Day refresh, Calling sync / expand-mode
 *
 * The public return shape is identical to the original single-hook API so that
 * ExamExplorePage.jsx requires zero changes.
 *
 * @param {object} deps  — same full parameter set as before (see sub-hook JSDoc).
 */

import { useExamExploreRowMutations } from './useExamExploreRowMutations';
import { useExamExploreImportOps } from './useExamExploreImportOps';

export function useExamExploreRowOps({
  examId,
  view,
  viewTitle, // kept in signature for API stability; not forwarded (unused in sub-hooks)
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
}) {
  /* ── CRUD / bulk / delete / duplicate ──────────────────────────── */
  const mutations = useExamExploreRowMutations({
    examId,
    view,
    rows,
    fields,
    fieldsRef,
    uniqueImportActive,
    uniqueRowKeys,
    examDayLive,
    examDayPageRows,
    examDayDateFilterId,
    centerListDateShifts,
    rowsPageKey,
    rowsSearch,
    rowsFilters,
    setMessage,
    setRowsCache,
    invalidateRows,
  });

  /* ── import + calling sync + exam day refresh ───────────────────── */
  const importOps = useExamExploreImportOps({
    examId,
    view,
    fields,
    createFields,
    uniqueImportActive,
    uniqueRowKeys,
    callingLive,
    callingExpand,
    callingLabel,
    examDayLive,
    centerListDateShifts,
    features,
    rowsSearch,
    rowsFilters,
    setMessage,
    setFeatures,
    setFeaturesDirty,
    lastSavedFeaturesRef,
    invalidateRows,
    loadRows,
    queryClient,
  });

  /* ── combined API (identical shape to original return) ─────────── */
  return {
    // Handlers — mutations
    persistRowValues: mutations.persistRowValues,
    handleRowUpdate: mutations.handleRowUpdate,
    handleBulkUpdate: mutations.handleBulkUpdate,
    handleBulkUpdateByScope: mutations.handleBulkUpdateByScope,
    handleRowDelete: mutations.handleRowDelete,
    handleRowDeleteByScope: mutations.handleRowDeleteByScope,
    handleDuplicateRow: mutations.handleDuplicateRow,
    // Handlers — import ops
    handleImportRows: importOps.handleImportRows,
    handleRefreshExamDayView: importOps.handleRefreshExamDayView,
    handleSyncCalling: importOps.handleSyncCalling,
    handleCallingExpandModeChange: importOps.handleCallingExpandModeChange,
    // Job / progress state — mutations
    massEditJob: mutations.massEditJob,
    setMassEditJob: mutations.setMassEditJob,
    // Job / progress state — import ops
    callingSyncJob: importOps.callingSyncJob,
    setCallingSyncJob: importOps.setCallingSyncJob,
    syncingCalling: importOps.syncingCalling,
    setSyncingCalling: importOps.setSyncingCalling,
    importingExamDay: importOps.importingExamDay,
    setImportingExamDay: importOps.setImportingExamDay,
  };
}
