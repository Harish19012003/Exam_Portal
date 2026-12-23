/**
 * useExamExploreRowMutations
 * ──────────────────────────
 * Extracted from useExamExploreRowOps.
 *
 * Owns CRUD row mutations: persistRowValues, handleRowUpdate, handleBulkUpdate,
 * handleBulkUpdateByScope, handleRowDelete, handleRowDeleteByScope, handleDuplicateRow.
 * Also owns massEditJob progress state and the internal Exam Day refs that mirror
 * render-time props for use inside async callbacks.
 *
 * No business logic was changed — this is a pure move from useExamExploreRowOps.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_EXAM_VIEW,
  EXAM_DAY_META_KEY,
  EXAM_DAY_VIEW,
  aadhaarEntriesError,
  applyAadhaarStatusToPatch,
  callingPhoneFieldKeys,
  sanitizeAadhaarEntries,
  findCallingPhoneCenterConflict,
  formatCallingPhoneConflictMessage,
  isExamDayView,
  isOperatorGuardCallingView,
  isOwnRowSetView,
  isSharedImportedField,
} from '@exam-view/shared';
import {
  apiErrorMessage,
  bulkUpdateExamRows,
  createExamRow,
  deleteExamRows,
  listExamRows,
} from './examTableApi';
import {
  expandCenterRowsToExamDay,
  isExamDayDerivedRole,
  isExamDayLiveCountRole,
  parseExamDayRowId,
  splitExamDayPersistPatch,
} from './examDayExpand';
import { restoreAssigneeIds } from './useAssigneeLabels';
import { restoreFromExamValues } from './useExamValueDisplayRows';
import { restoreLookupIds } from './useLookupLabels';
import { groupSyncPatch, isFromExamField, isLinkedField } from './tableLookupApi';
import { isCombinedField } from './examCombinedFields';
import { isSummaryField } from './examSummaryFields';
import { siblingIdsForUniqueRow } from './examUniqueRows';
import { clearLookupDisplayOverrides } from '../../components/DynamicTable/editors/lookupDisplayOverrides';
import { clearLookupPicksForRow } from '../../components/DynamicTable/editors/lookupPicks';
import { defaultValueForType } from './examFieldTypes';
import { SKIP_DUPLICATE_KEYS } from './examExploreFeatures';
import { createExamRowPatchBatcher } from './examRowPatchBatcher';

/**
 * @param {object} deps
 * @param {string}   deps.examId
 * @param {string}   deps.view
 * @param {object[]} deps.rows
 * @param {object[]} deps.fields
 * @param {object}   deps.fieldsRef
 * @param {boolean}  deps.uniqueImportActive
 * @param {string[]} deps.uniqueRowKeys
 * @param {boolean}  deps.examDayLive
 * @param {object[]} deps.examDayPageRows
 * @param {string}   deps.examDayDateFilterId
 * @param {object}   deps.centerListDateShifts
 * @param {object}   deps.rowsPageKey
 * @param {string}   deps.rowsSearch
 * @param {object}   deps.rowsFilters
 * @param {Function} deps.setMessage
 * @param {Function} deps.setRowsCache
 * @param {Function} deps.invalidateRows
 */
export function useExamExploreRowMutations({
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
}) {
  /* ── job / progress state ─────────────────────────────────────────── */
  /** Floating Mass Edit job chip (top-right) while DB update runs after the modal closes. */
  const [massEditJob, setMassEditJob] = useState(null);
  // { status: 'running'|'success'|'error', label, detail?, progress? 0–100 }

  /* ── internal refs ────────────────────────────────────────────────── */
  const examDayPersistRef = useRef(null);
  const patchBatcherRef = useRef(null);
  if (!patchBatcherRef.current) patchBatcherRef.current = createExamRowPatchBatcher();
  const patchRow = (rowId, values, rowView) =>
    patchBatcherRef.current.update(examId, rowId, values, rowView);
  const examDayTargetsRef = useRef({ page: [] });
  const examDayExpandRef = useRef({ dateShifts: null, dateFilterId: '', fields: [] });

  /* ── keep refs in sync every render (mirrors page render-time assignments) ── */
  examDayTargetsRef.current = { page: examDayPageRows };
  examDayExpandRef.current = {
    dateShifts: centerListDateShifts,
    dateFilterId: examDayDateFilterId,
    fields,
  };

  /* ══════════════════════════════════════════════════════════════════
   * persistRowValues
   * ═══════════════════════════════════════════════════════════════ */
  const persistRowValues = async (rowId, values) => {
    // —— Exam Day live view: center×date row → patch Center list source ——
    if (examDayLive) {
      const parsed = parseExamDayRowId(rowId);
      if (!parsed) throw new Error('Invalid Exam Day row');
      const source = rows.find((r) => String(r.id) === String(parsed.sourceRowId));
      if (!source) throw new Error('Center row not found');
      const restored = restoreFromExamValues(
        restoreAssigneeIds(
          restoreLookupIds(values, source.values, fields, parsed.sourceRowId),
          source.values,
          fields,
          parsed.sourceRowId,
        ),
        source.values,
        fields,
      );
      const fieldByKey = new Map((fields || []).map((f) => [f.key, f]));
      const rawPatch = {};
      Object.entries(restored).forEach(([key, val]) => {
        const f = fieldByKey.get(key);
        if (!f || isCombinedField(f) || isSummaryField(f) || isFromExamField(f)) return;
        rawPatch[key] = val;
      });
      const { rootPatch, nextMeta } = splitExamDayPersistPatch({
        fields,
        dateId: parsed.dateId,
        previousCenterValues: source.values || {},
        patch: rawPatch,
        dateShiftsConfig: centerListDateShifts,
      });
      const centerPatch = { ...rootPatch };
      if (nextMeta) centerPatch[EXAM_DAY_META_KEY] = nextMeta;
      if (!Object.keys(centerPatch).length) return source;

      const touchedAt = new Date().toISOString();
      setRowsCache(
        examId,
        (prev) =>
          prev.map((r) =>
            String(r.id) === String(parsed.sourceRowId)
              ? {
                  ...r,
                  updatedAt: touchedAt,
                  values: {
                    ...(r.values || {}),
                    ...centerPatch,
                    updated_at: touchedAt,
                  },
                }
              : r,
          ),
        rowsPageKey,
      );
      const next = await patchRow(parsed.sourceRowId, centerPatch, DEFAULT_EXAM_VIEW);
      setRowsCache(
        examId,
        (prev) =>
          prev.map((r) =>
            String(r.id) === String(parsed.sourceRowId)
              ? {
                  ...(next || r),
                  values: {
                    ...((next || r).values || {}),
                    ...centerPatch,
                  },
                }
              : r,
          ),
        rowsPageKey,
      );
      return next;
    }

    const original = rows.find((r) => r.id === rowId);
    const restored = restoreFromExamValues(
      restoreAssigneeIds(
        restoreLookupIds(values, original?.values, fields, rowId),
        original?.values,
        fields,
        rowId,
      ),
      original?.values,
      fields,
    );
    const aadhaarError = aadhaarEntriesError(fields, restored);
    if (aadhaarError) throw new Error(aadhaarError);
    const restoredWithAadhaar = applyAadhaarStatusToPatch(
      fields,
      original?.values,
      sanitizeAadhaarEntries(fields, restored),
    );

    const localPatch = {};
    const sharedByView = new Map();
    const fieldByKey = new Map((fields || []).map((f) => [f.key, f]));
    // Calling rows live in a separate collection — never PATCH exam_rows with a Calling id.
    const ownRowSet = isOwnRowSetView(view);
    Object.entries(restoredWithAadhaar).forEach(([key, val]) => {
      const f = fieldByKey.get(key);
      if (!f || isCombinedField(f) || isSummaryField(f) || isFromExamField(f)) return;
      if (isSharedImportedField(f)) {
        const home = String(f.sharedFromView || '').trim();
        // Same tab, or Calling/own-row: keep the value on this row (phone sync, linked fills, …).
        if (!home || home === view || ownRowSet) {
          localPatch[key] = val;
          return;
        }
        if (!sharedByView.has(home)) sharedByView.set(home, {});
        sharedByView.get(home)[key] = val;
        return;
      }
      localPatch[key] = val;
    });

    // Unique-key rollup shows one row per group — write the patch to every sibling
    // so refresh still shows the value no matter which member becomes the representative.
    const targetIds = uniqueImportActive
      ? siblingIdsForUniqueRow(rows, rowId, uniqueRowKeys)
      : [String(rowId)];
    const idSet = new Set(targetIds.map(String));
    const mergedPatch = { ...localPatch };
    for (const patch of sharedByView.values()) Object.assign(mergedPatch, patch);

    // Calling: same phone cannot appear on two centers for the same exam date (best-effort vs loaded rows).
    if (isOperatorGuardCallingView(view) || isOwnRowSetView(view)) {
      const phoneKeys = callingPhoneFieldKeys(fields).filter((k) =>
        Object.prototype.hasOwnProperty.call(mergedPatch, k),
      );
      if (phoneKeys.length) {
        const nextBag = { ...(original?.values || {}), ...mergedPatch };
        const conflict = findCallingPhoneCenterConflict(rows, nextBag, {
          fields,
          excludeIds: [String(rowId)],
          phoneKeys,
          checkAllPhones: true,
          dateId: original?.dateId || original?.date_id,
        });
        if (conflict) {
          throw new Error(formatCallingPhoneConflictMessage(conflict, fields));
        }
      }
    }

    // Optimistic paint on every sibling (and every cached page size) before API returns.
    const touchedAt = new Date().toISOString();
    const optimisticValues = { ...restored, ...mergedPatch };
    setRowsCache(
      examId,
      (prev) =>
        prev.map((r) =>
          idSet.has(String(r.id))
            ? {
                ...r,
                updatedAt: touchedAt,
                values: {
                  ...(r.values || {}),
                  ...optimisticValues,
                  updated_at: touchedAt,
                },
              }
            : r,
        ),
      rowsPageKey,
    );

    let next = original;
    // One round-trip: single row PATCH, or one bulk for the whole unique group.
    if (Object.keys(localPatch).length) {
      if (targetIds.length > 1) {
        await bulkUpdateExamRows(examId, { ids: targetIds, values: localPatch, view });
        next = { ...original, values: { ...(original?.values || {}), ...localPatch } };
      } else {
        next =
          (await patchRow(rowId, localPatch, view)) ||
          { ...original, values: { ...(original?.values || {}), ...localPatch } };
      }
    }
    for (const [homeView, patch] of sharedByView) {
      // Home-tab write uses this page's row ids (same spreadsheet). Never replace `next` with
      // another view's row document — that wiped Calling cells after a secondary PATCH.
      if (targetIds.length > 1) {
        await bulkUpdateExamRows(examId, { ids: targetIds, values: patch, view: homeView });
      } else {
        await patchRow(rowId, patch, homeView);
      }
      next = {
        ...(next || original),
        values: { ...((next || original)?.values || {}), ...patch },
      };
    }
    clearLookupPicksForRow(String(rowId));
    clearLookupDisplayOverrides(String(rowId));
    if (Object.keys(mergedPatch).length) {
      // Merge the patch onto every sibling in cache (not only the edited id).
      setRowsCache(
        examId,
        (prev) =>
          prev.map((r) => {
            if (!idSet.has(String(r.id))) return r;
            if (String(r.id) === String(rowId) && next) {
              // Keep the cached values (other cells may still be saving). The server snapshot
              // can predate a neighbouring cell's write, so it only supplies the row's metadata.
              return { ...next, values: { ...(r.values || {}), ...mergedPatch } };
            }
            return { ...r, values: { ...(r.values || {}), ...mergedPatch } };
          }),
        rowsPageKey,
      );
    }
    return next;
  };
  examDayPersistRef.current = persistRowValues;

  /* ══════════════════════════════════════════════════════════════════
   * handleRowUpdate
   * ═══════════════════════════════════════════════════════════════ */
  const handleRowUpdate = async (rowId, values, row) => {
    const examDayParsed = examDayLive ? parseExamDayRowId(rowId) : null;
    const original = examDayParsed
      ? rows.find((r) => String(r.id) === String(examDayParsed.sourceRowId))
      : rows.find((r) => r.id === rowId);
    try {
      // Cell saves often send only the changed key — merge full Exam Day row so
      // Requested counts are available when deriving Status from Reached.
      const payload =
        examDayLive && row?.values && typeof row.values === 'object'
          ? { ...row.values, ...(values || {}) }
          : values;
      await persistRowValues(rowId, payload);
    } catch (err) {
      if (original) {
        const matchId = String(original.id);
        setRowsCache(
          examId,
          (prev) => prev.map((r) => (String(r.id) === matchId ? original : r)),
          rowsPageKey,
        );
      }
      clearLookupPicksForRow(String(rowId));
      clearLookupDisplayOverrides(String(rowId));
      setMessage(
        apiErrorMessage(
          err,
          isOperatorGuardCallingView(view) || isOwnRowSetView(view)
            ? 'Could not update this Calling row'
            : 'Could not update the center',
        ),
      );
      // DynamicTable rolls back its locally painted cells only when the save rejects.
      throw err;
    }
  };

  /* ══════════════════════════════════════════════════════════════════
   * handleBulkUpdate  (legacy path — one pass per selected row)
   * ═══════════════════════════════════════════════════════════════ */
  /** Mass Edit (legacy path): one pass per selected/loaded row. */
  const handleBulkUpdate = async (items) => {
    if (!Array.isArray(items) || !items.length) return;
    const results = await Promise.allSettled(
      items.map((item) => persistRowValues(item.rowId, item.values || {})),
    );
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed) {
      setMessage(
        failed === items.length
          ? 'Could not update the selected rows'
          : `${failed} of ${items.length} rows could not be updated`,
      );
    }
  };

  /* ══════════════════════════════════════════════════════════════════
   * handleBulkUpdateByScope
   * ═══════════════════════════════════════════════════════════════ */
  const handleBulkUpdateByScope = useCallback(
    async ({
      updates,
      scope,
      selectedRowIds,
      filters,
      search,
      columns,
      columnVisibility,
      lookupPicks,
      assigneePicks,
    }) => {
      const scopeLabel =
        scope === 'selected' ? 'selected rows' : scope === 'filtered' ? 'filtered rows' : 'all rows';
      setMassEditJob({
        status: 'running',
        label: 'Mass edit',
        detail: `Preparing ${scopeLabel}…`,
        progress: 8,
      });

      try {
        // Persist lookup source ids + assignee id[] (not display labels).
        let values = { ...(updates || {}) };
        (lookupPicks || []).forEach((pick) => {
          if (!pick?.columnKey) return;
          values[pick.columnKey] = pick.id ?? '';
          Object.assign(values, groupSyncPatch(fieldsRef.current, pick.columnKey, pick.id ?? ''));
        });
        (assigneePicks || []).forEach((pick) => {
          if (!pick?.columnKey) return;
          values[pick.columnKey] =
            Array.isArray(pick.ids) && pick.ids.length > 1
              ? pick.ids
              : pick.ids?.[0] || (Array.isArray(values[pick.columnKey]) ? [] : '');
        });
        values = restoreAssigneeIds(values, {}, fieldsRef.current);
        const massAadhaarError = aadhaarEntriesError(fieldsRef.current, values);
        if (massAadhaarError) {
          setMassEditJob({
            status: 'error',
            label: 'Mass edit',
            detail: massAadhaarError,
            progress: 100,
          });
          return;
        }
        values = applyAadhaarStatusToPatch(
          fieldsRef.current,
          {},
          sanitizeAadhaarEntries(fieldsRef.current, values),
        );

        const fieldByKey = new Map((fieldsRef.current || []).map((f) => [f.key, f]));
        const localPatch = {};
        Object.entries(values).forEach(([key, val]) => {
          const f = fieldByKey.get(key);
          if (!f || isCombinedField(f) || isSummaryField(f) || isFromExamField(f) || isLinkedField(f)) return;
          if (isSharedImportedField(f)) return; // home-tab only — skip in bulk for now
          // Exam Day live counts + auto status/timestamps — never mass-write them.
          if (
            isExamDayLiveCountRole(f.examDayImportRole) ||
            isExamDayDerivedRole(f.examDayImportRole)
          ) {
            return;
          }
          localPatch[key] = val;
        });
        if (!Object.keys(localPatch).length) {
          setMassEditJob({
            status: 'error',
            label: 'Mass edit',
            detail: 'Nothing to update on this tab',
            progress: 100,
          });
          return;
        }

        // Exam Day: virtual center×date rows → persist onto Center list (+ per-date meta).
        if (isExamDayView(view)) {
          const expandCtx = examDayExpandRef.current;
          const dateIds = expandCtx.dateFilterId
            ? [expandCtx.dateFilterId]
            : null;
          let targets = [];
          if (scope === 'selected') {
            const idSet = new Set((selectedRowIds || []).map(String));
            targets = (examDayTargetsRef.current.page || []).filter((r) =>
              idSet.has(String(r.id)),
            );
          } else {
            // Page through Center list (server search/filters) and expand — never all=1.
            const limit = 500;
            let page = 1;
            let total = Infinity;
            const collected = [];
            while (collected.length < total) {
              setMassEditJob({
                status: 'running',
                label: 'Mass edit',
                detail: `Loading Exam Day targets… ${collected.length.toLocaleString()}`,
                progress: Math.min(40, 8 + Math.round((collected.length / Math.max(total, 1)) * 30)),
              });
              const res = await listExamRows(examId, {
                page,
                limit,
                view: DEFAULT_EXAM_VIEW,
                slimForView: EXAM_DAY_VIEW,
                ...(scope === 'filtered'
                  ? {
                      search: search || rowsSearch || undefined,
                      filters: filters && Object.keys(filters).length ? filters : rowsFilters,
                    }
                  : {}),
              });
              const batch = Array.isArray(res?.rows) ? res.rows : [];
              total = Number(res?.total) || collected.length + batch.length;
              const { rows: expanded } = expandCenterRowsToExamDay({
                centerRows: batch,
                dateShiftsConfig: expandCtx.dateShifts,
                targetFields: expandCtx.fields?.length
                  ? expandCtx.fields
                  : fieldsRef.current,
                dateIds,
              });
              collected.push(...expanded);
              if (!batch.length || batch.length < limit) break;
              page += 1;
              if (page > 10000) break;
            }
            targets = collected;
          }
          if (!targets.length) {
            setMassEditJob({
              status: 'error',
              label: 'Mass edit',
              detail: 'No Exam Day rows to update',
              progress: 100,
            });
            return;
          }
          setMassEditJob({
            status: 'running',
            label: 'Mass edit',
            detail: `Updating ${targets.length.toLocaleString()} Exam Day row${targets.length === 1 ? '' : 's'}…`,
            progress: 45,
          });
          const persist = examDayPersistRef.current;
          const results = await Promise.allSettled(
            targets.map((row) =>
              persist?.(String(row.id), { ...(row.values || {}), ...localPatch }),
            ),
          );
          const failed = results.filter((r) => r.status === 'rejected').length;
          await invalidateRows(examId);
          if (failed) {
            setMassEditJob({
              status: 'error',
              label: 'Mass edit failed',
              detail:
                failed === targets.length
                  ? 'Could not update Exam Day rows'
                  : `${failed} of ${targets.length} rows could not be updated`,
              progress: 100,
            });
            return;
          }
          setMassEditJob({
            status: 'success',
            label: 'Mass edit complete',
            detail:
              targets.length === 1
                ? 'Updated 1 Exam Day row'
                : `Updated ${targets.length.toLocaleString()} Exam Day rows`,
            progress: 100,
          });
          return;
        }

        let result;
        if (scope === 'all') {
          setMassEditJob({
            status: 'running',
            label: 'Mass edit',
            detail: 'Updating all rows in the database…',
            progress: 45,
          });
          result = await bulkUpdateExamRows(examId, { values: localPatch, all: true, view });
        } else if (scope === 'selected') {
          const ids = (selectedRowIds || []).map(String).filter(Boolean);
          if (!ids.length) {
            setMassEditJob({
              status: 'error',
              label: 'Mass edit',
              detail: 'No rows selected',
              progress: 100,
            });
            return;
          }
          setMassEditJob({
            status: 'running',
            label: 'Mass edit',
            detail: `Updating ${ids.length.toLocaleString()} selected row${ids.length === 1 ? '' : 's'}…`,
            progress: 45,
          });
          result = await bulkUpdateExamRows(examId, { values: localPatch, ids, view });
        } else {
          // Filtered: server applies the same search/filters (no full-table download).
          const hasFilter =
            Boolean(String(search || '').trim()) ||
            Object.values(filters || {}).some((f) => f != null && f !== '');
          if (!hasFilter) {
            setMassEditJob({
              status: 'running',
              label: 'Mass edit',
              detail: 'Updating all rows in the database…',
              progress: 45,
            });
            result = await bulkUpdateExamRows(examId, { values: localPatch, all: true, view });
          } else {
            const searchKeys = [];
            (columns || []).forEach((col) => {
              if (!col?.key || columnVisibility?.[col.key] === false) return;
              if (Array.isArray(col.composedOf) && col.composedOf.length) {
                col.composedOf.forEach((part) => {
                  if (part?.field) searchKeys.push(String(part.field));
                });
              } else {
                searchKeys.push(String(col.key));
              }
            });
            setMassEditJob({
              status: 'running',
              label: 'Mass edit',
              detail: 'Matching filters on the server…',
              progress: 40,
            });
            result = await bulkUpdateExamRows(examId, {
              values: localPatch,
              filters: filters || {},
              search: search || '',
              searchKeys,
              view,
            });
            if (!Number(result?.updated)) {
              setMassEditJob({
                status: 'error',
                label: 'Mass edit',
                detail: 'No rows match the current filters',
                progress: 100,
              });
              return;
            }
          }
        }

        setMassEditJob({
          status: 'running',
          label: 'Mass edit',
          detail: 'Refreshing table…',
          progress: 90,
        });
        await invalidateRows(examId);
        const n = Number(result?.updated) || 0;
        setMassEditJob({
          status: 'success',
          label: 'Mass edit complete',
          detail: n === 1 ? 'Updated 1 row' : `Updated ${n.toLocaleString()} rows`,
          progress: 100,
        });
      } catch (err) {
        setMassEditJob({
          status: 'error',
          label: 'Mass edit failed',
          detail: apiErrorMessage(err, 'Could not update rows'),
          progress: 100,
        });
        await invalidateRows(examId);
      }
    },
    [examId, view, invalidateRows, rowsSearch, rowsFilters], // eslint-disable-line react-hooks/exhaustive-deps
  );

  /* ══════════════════════════════════════════════════════════════════
   * pushDeleteJob  (helper shared by handleRowDelete + handleRowDeleteByScope)
   * ═══════════════════════════════════════════════════════════════ */
  const pushDeleteJob = useCallback((job) => {
    setMassEditJob(job);
  }, []);

  /* ══════════════════════════════════════════════════════════════════
   * handleRowDelete
   * ═══════════════════════════════════════════════════════════════ */
  const handleRowDelete = async (rowIds) => {
    if (examDayLive) {
      setMessage('Delete centers on Center list — Exam Day is a live view of those rows.');
      return;
    }
    const requested = (Array.isArray(rowIds) ? rowIds : [rowIds]).map(String).filter(Boolean);
    // Unique rollup shows one row per State·City·Vendor — delete every sibling center in the group.
    const ids = uniqueImportActive
      ? [
          ...new Set(
            requested.flatMap((id) => siblingIdsForUniqueRow(rows, id, uniqueRowKeys).map(String)),
          ),
        ]
      : requested;
    pushDeleteJob({
      status: 'running',
      label: 'Deleting rows',
      detail:
        ids.length === 1
          ? 'Deleting 1 row…'
          : `Deleting ${ids.length.toLocaleString()} center${ids.length === 1 ? '' : 's'}…`,
      progress: 40,
      kind: 'delete',
    });
    try {
      await deleteExamRows(examId, { ids, view });
      setRowsCache(examId, (prev) => prev.filter((r) => !ids.includes(String(r.id))), rowsPageKey);
      // Remesh Unique rollup so a deleted representative cannot resurrect from leftover siblings.
      if (uniqueImportActive) await invalidateRows(examId);
      pushDeleteJob({
        status: 'success',
        label: 'Delete complete',
        detail: ids.length === 1 ? 'Deleted 1 row' : `Deleted ${ids.length.toLocaleString()} rows`,
        progress: 100,
        kind: 'delete',
      });
    } catch (err) {
      pushDeleteJob({
        status: 'error',
        label: 'Delete failed',
        detail: apiErrorMessage(err, 'Could not delete the center'),
        progress: 100,
        kind: 'delete',
      });
    }
  };

  /* ══════════════════════════════════════════════════════════════════
   * handleRowDeleteByScope
   * ═══════════════════════════════════════════════════════════════ */
  /** Bulk delete Selected / Filtered / All against the database (same scopes as Mass Edit). */
  const handleRowDeleteByScope = useCallback(
    async ({ scope, selectedRowIds, filters, search, columns, columnVisibility }) => {
      if (examDayLive) {
        setMessage('Delete centers on Center list — Exam Day is a live view of those rows.');
        await invalidateRows(examId);
        return;
      }

      const scopeLabel =
        scope === 'selected' ? 'selected rows' : scope === 'filtered' ? 'filtered rows' : 'all rows';
      // Paint progress (modal "Deleting…" + top-right bar) before any network work.
      pushDeleteJob({
        status: 'running',
        label: 'Deleting rows',
        detail: `Preparing ${scopeLabel}…`,
        progress: 8,
        kind: 'delete',
      });
      await new Promise((r) => {
        requestAnimationFrame(() => requestAnimationFrame(r));
      });

      try {
        const hasFilter =
          Boolean(String(search || '').trim()) ||
          Object.values(filters || {}).some((f) => f != null && f !== '');
        const wipeAll = scope === 'all' || (scope === 'filtered' && !hasFilter);

        // Full table: one Mongo wipe — no download of 15k ids.
        if (wipeAll) {
          pushDeleteJob({
            status: 'running',
            label: 'Deleting rows',
            detail: 'Deleting all rows in the database…',
            progress: 45,
            kind: 'delete',
          });
          const result = await deleteExamRows(examId, { all: true, view });
          const deleted = Number(result?.deleted) || 0;
          pushDeleteJob({
            status: 'running',
            label: 'Deleting rows',
            detail: 'Refreshing table…',
            progress: 90,
            kind: 'delete',
          });
          setRowsCache(examId, () => [], rowsPageKey);
          await invalidateRows(examId);
          pushDeleteJob({
            status: 'success',
            label: 'Delete complete',
            detail: deleted === 1 ? 'Deleted 1 row' : `Deleted ${deleted.toLocaleString()} rows`,
            progress: 100,
            kind: 'delete',
          });
          return;
        }

        const searchKeys = [];
        (columns || []).forEach((col) => {
          if (!col?.key || columnVisibility?.[col.key] === false) return;
          if (Array.isArray(col.composedOf) && col.composedOf.length) {
            col.composedOf.forEach((part) => {
              if (part?.field) searchKeys.push(String(part.field));
            });
          } else {
            searchKeys.push(String(col.key));
          }
        });

        let ids = [];
        if (scope === 'selected') {
          ids = (selectedRowIds || []).map(String).filter(Boolean);
        } else {
          pushDeleteJob({
            status: 'running',
            label: 'Deleting rows',
            detail: 'Matching filters on the server…',
            progress: 25,
            kind: 'delete',
          });
          const collected = [];
          let page = 1;
          const limit = 500;
          for (;;) {
            const res = await listExamRows(examId, {
              page,
              limit,
              view,
              search: search || '',
              searchKeys,
              filters: filters || {},
            });
            const batch = Array.isArray(res?.rows) ? res.rows : [];
            batch.forEach((r) => {
              const id = String(r?.id || '').trim();
              if (id) collected.push(id);
            });
            const total = Number(res?.total) || collected.length;
            pushDeleteJob({
              status: 'running',
              label: 'Deleting rows',
              detail: `Matched ${collected.length.toLocaleString()} of ${total.toLocaleString()}…`,
              progress: 25 + Math.min(30, Math.round((collected.length / Math.max(total, 1)) * 30)),
              kind: 'delete',
            });
            if (batch.length < limit || collected.length >= total) break;
            page += 1;
            if (page > 200) break;
          }
          ids = collected;
        }

        if (!ids.length) {
          pushDeleteJob({
            status: 'error',
            label: 'Delete failed',
            detail: 'No rows to delete',
            progress: 100,
            kind: 'delete',
          });
          await invalidateRows(examId);
          return;
        }

        pushDeleteJob({
          status: 'running',
          label: 'Deleting rows',
          detail: `Deleting ${ids.length.toLocaleString()} row${ids.length === 1 ? '' : 's'}…`,
          progress: 55,
          kind: 'delete',
        });

        const DELETE_CHUNK = 500;
        let deleted = 0;
        for (let i = 0; i < ids.length; i += DELETE_CHUNK) {
          const chunk = ids.slice(i, i + DELETE_CHUNK);
          await deleteExamRows(examId, { ids: chunk, view });
          deleted += chunk.length;
          pushDeleteJob({
            status: 'running',
            label: 'Deleting rows',
            detail: `Deleted ${deleted.toLocaleString()} of ${ids.length.toLocaleString()}…`,
            progress: 55 + Math.round((deleted / ids.length) * 35),
            kind: 'delete',
          });
        }

        setRowsCache(
          examId,
          (prev) => prev.filter((r) => !ids.includes(String(r.id))),
          rowsPageKey,
        );
        await invalidateRows(examId);
        pushDeleteJob({
          status: 'success',
          label: 'Delete complete',
          detail: deleted === 1 ? 'Deleted 1 row' : `Deleted ${deleted.toLocaleString()} rows`,
          progress: 100,
          kind: 'delete',
        });
      } catch (err) {
        pushDeleteJob({
          status: 'error',
          label: 'Delete failed',
          detail: apiErrorMessage(err, 'Could not delete rows'),
          progress: 100,
          kind: 'delete',
        });
        await invalidateRows(examId);
      }
    },
    [examDayLive, examId, view, invalidateRows, rowsPageKey, setRowsCache, pushDeleteJob, setMessage],
  );

  /* ══════════════════════════════════════════════════════════════════
   * handleDuplicateRow
   * ═══════════════════════════════════════════════════════════════ */
  const handleDuplicateRow = async (row) => {
    const source = row?.rawValues || row?.values || {};
    const values = {};
    fieldsRef.current.forEach((f) => {
      if (SKIP_DUPLICATE_KEYS.has(String(f.key).toLowerCase())) return;
      if (f.dataType === 'formula' || f.dataType === 'composite') return;
      if (isFromExamField(f) || isLinkedField(f)) return;
      if (f.autoFill && f.autoFill !== 'none') {
        values[f.key] = defaultValueForType(f.dataType, f.autoFill, f.allowMultiple);
      } else if (source[f.key] !== undefined) {
        values[f.key] = Array.isArray(source[f.key]) ? [...source[f.key]] : source[f.key];
      }
    });
    try {
      const created = await createExamRow(examId, values, view);
      setRowsCache(examId, (prev) => [created, ...prev], rowsPageKey);
      setMessage('Center duplicated');
    } catch (err) {
      setMessage(apiErrorMessage(err, 'Could not duplicate the center'));
    }
  };

  /* ══════════════════════════════════════════════════════════════════
   * Auto-dismiss effects
   * ═══════════════════════════════════════════════════════════════ */
  // Auto-dismiss success / error chip after a few seconds.
  useEffect(() => {
    if (!massEditJob || massEditJob.status === 'running') return undefined;
    const t = window.setTimeout(() => setMassEditJob(null), massEditJob.status === 'success' ? 4200 : 6500);
    return () => window.clearTimeout(t);
  }, [massEditJob]);

  /* ══════════════════════════════════════════════════════════════════
   * Return
   * ═══════════════════════════════════════════════════════════════ */
  return {
    persistRowValues,
    handleRowUpdate,
    handleBulkUpdate,
    handleBulkUpdateByScope,
    handleRowDelete,
    handleRowDeleteByScope,
    handleDuplicateRow,
    massEditJob,
    setMassEditJob,
  };
}
