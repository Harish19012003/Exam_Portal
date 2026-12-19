/**
 * useExamExploreDisplayModel.js
 * ─────────────────────────────
 * Derives all display-only data for ExamExplorePage:
 *   tableColumns · tablePerms · createFields · examSourceFields
 *   savedTableRows → (lookup / assignee / exam-value) → tableRows
 *   uniqueAllRows · examDayPageRows · summaryLiveRows
 *   rowsWithSummary · derivedFilteredRows · displayTableRows
 *   examDayDateCount · displayTotal
 *
 * No mutations, no network calls beyond the existing config query.
 */
import { useMemo } from 'react';
import { DEFAULT_EXAM_VIEW, EXAM_DAY_VIEW, examViewTableId } from '@exam-view/shared';
import { isCombinedField } from './examCombinedFields';
import { isSummaryField } from './examSummaryFields';
import { useExamTableConfig } from '../../hooks/useExamsQuery';
import { applyColumnAccess, creatableFields, tablePermissions } from '../../hooks/useAccess';
import { applyFilters, applySearch } from '../../components/DynamicData/dataProcessing';
import { buildExamTableColumns, buildExamTableRows } from './examTableAdapter';
import {
  buildMaxStatusFormula,
  examDayFieldKeysForHiddenShifts,
  examDayVisibleStatusRollups,
  expandCenterRowsToExamDay,
  isExamDayDerivedRole,
  isExamDayLiveCountRole,
} from './examDayExpand';
import {
  FOCUS_MAX_ALL_DAY_COLUMN_KEY,
  FOCUS_TOTAL_CENTER_COLUMN_KEY,
  orderFocusDateColumns,
} from './dateShiftsConfig';
import { rollupRowsByUniqueKeys } from './examUniqueRows';
import { callingStatusCountTargetKeys } from './callingStatusCounts';
import { useCallingStatusCountRows } from './useCallingStatusCountRows';
import { useAssigneeDisplayRows } from './useAssigneeLabels';
import { useExamValueDisplayRows } from './useExamValueDisplayRows';
import { useLookupDisplayRows } from './useLookupLabels';
import { useSummaryDisplayRows } from './useSummaryDisplayRows';
import { loadExamFields } from './examFieldTypes';

/**
 * @param {object} params
 * @param {string}   params.examId
 * @param {string}   params.view
 * @param {object[]} params.fields
 * @param {object}   params.effectiveDateShifts
 * @param {object}   params.access
 * @param {number}   params.configVersion           — bump to refresh column derivation
 * @param {Set}      params.aggregateTargetKeys
 * @param {object|null} params.focusLabels
 * @param {string}   params.focusCountTargetKey
 * @param {string}   params.focusSumTargetKey
 * @param {boolean}  params.examDayLive
 * @param {Set}      params.hiddenExamDayShiftIds
 * @param {object|null} params.centerListDateShifts
 * @param {string}   params.examDayDateFilterId
 * @param {boolean}  params.uniqueImportActive
 * @param {string[]} params.uniqueRowKeys
 * @param {object[]} params.uniqueRowAggregates
 * @param {boolean}  params.canFocusExamDate
 * @param {string}   params.focusDateId
 * @param {string}   [params.focusDateTitle]        — exam date title for Calling status counts
 * @param {object[]|null|undefined} [params.callingStatusCounts] — features.callingStatusCounts
 * @param {object[]} params.rows                    — raw server rows
 * @param {object|null} params.exam                 — parent exam (for values mirror)
 * @param {string}   params.rowsSearch
 * @param {object}   params.rowsFilters
 * @param {number}   params.rowsPage
 * @param {number}   params.rowsPageSize
 * @param {number}   params.rowsTotal               — server total row count
 * @param {boolean}  [params.serverUniqueRollup]    — server already rolled up (Op/Guard List, Bio Address)
 */
export function useExamExploreDisplayModel({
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
  focusDateTitle = '',
  callingStatusCounts = undefined,
  centerInfoPopupActive = false,
  rows,
  exam,
  rowsSearch,
  rowsFilters,
  rowsPage,
  rowsPageSize,
  rowsTotal,
  serverUniqueRollup = false,
}) {
  // ── Column derivation ──────────────────────────────────────────────
  const tableColumns = useMemo(() => {
    const cols = applyColumnAccess(
      buildExamTableColumns(fields, {
        dateShifts: effectiveDateShifts,
        centerInfoPopupActive: Boolean(centerInfoPopupActive),
      }),
      examViewTableId(view),
      access,
    );
    const fieldByKey = new Map((fields || []).map((f) => [f.key, f]));
    const callingCountKeys = callingStatusCountTargetKeys(fields, callingStatusCounts);
    const hiddenKeys =
      examDayLive && hiddenExamDayShiftIds.size
        ? examDayFieldKeysForHiddenShifts({
            fields,
            centerListDateShifts,
            hiddenShiftIds: hiddenExamDayShiftIds,
          })
        : null;
    const statusRollups = examDayLive
      ? examDayVisibleStatusRollups({
          fields,
          centerListDateShifts,
          hiddenShiftIds: hiddenExamDayShiftIds,
        })
      : null;
    const maxStatusFormula =
      statusRollups && statusRollups.length ? buildMaxStatusFormula(statusRollups) : null;
    const mapped = cols
      .filter((c) => !hiddenKeys || !hiddenKeys.has(c.key))
      .map((c) => {
        let next = c;
        if (aggregateTargetKeys.has(c.key) || callingCountKeys.has(c.key)) {
          next = { ...next, editable: false };
        }
        // Exam Day live counts / derived status+timestamps / max come from Center list or Reached.
        if (examDayLive) {
          const field = fieldByKey.get(c.key);
          const role = String(field?.examDayImportRole || '');
          if (isExamDayLiveCountRole(role) || isExamDayDerivedRole(role)) {
            next = { ...next, editable: false };
          }
          // Max Status only rolls up shifts still visible on Center list.
          if (maxStatusFormula && (role === 'maxStatus' || c.key === 'max_status')) {
            next = { ...next, formula: maxStatusFormula, editable: false };
          }
        }
        // Real fields Date Total Center / Date Max All Day → `{date} …` headers.
        if (focusLabels && c.key === FOCUS_TOTAL_CENTER_COLUMN_KEY) {
          next = { ...next, label: focusLabels.totalCenter, editable: false };
        } else if (focusLabels && c.key === FOCUS_MAX_ALL_DAY_COLUMN_KEY) {
          next = { ...next, label: focusLabels.maxAllDay, editable: false };
        }
        return next;
      });
    // Always: Days Total Center → All Day Max → date Total Center → date Max All Day.
    return orderFocusDateColumns(mapped, {
      countTargetKey: focusCountTargetKey,
      sumTargetKey: focusSumTargetKey,
    });
  },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [
    fields,
    view,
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
    callingStatusCounts,
    centerInfoPopupActive,
  ]);

  // Exam Day is a live Center-list view — do not offer row delete.
  const tablePerms = useMemo(() => {
    const base = tablePermissions(access, examViewTableId(view));
    if (!examDayLive) return base;
    return { ...base, delete: false };
  }, [access, examDayLive, view]);

  const createFields = useMemo(
    () => creatableFields(fields, examViewTableId(view), access).filter((f) => !isCombinedField(f) && !isSummaryField(f)),
    [fields, access, view],
  );

  // ── Exam source fields (for exam-value mirror) ─────────────────────
  const examConfigQuery = useExamTableConfig();
  const examSourceFields = useMemo(() => {
    const fromQuery = examConfigQuery.data?.fields;
    if (Array.isArray(fromQuery) && fromQuery.length) return fromQuery;
    return loadExamFields();
  }, [examConfigQuery.data]);

  // ── Row display pipeline ───────────────────────────────────────────
  const savedTableRows = useMemo(() => buildExamTableRows(rows), [rows]);
  // Table-column fields store a row id; the table shows that row's current label.
  const lookupDisplayRows = useLookupDisplayRows(savedTableRows, fields);
  // User-tag assignee fields store user ids; show names.
  const assigneeDisplayRows = useAssigneeDisplayRows(lookupDisplayRows, fields);
  // From-exam fields mirror parent exam.values onto every center row.
  const tableRows = useExamValueDisplayRows(assigneeDisplayRows, fields, exam?.values, examSourceFields);

  const uniqueAllRows = useMemo(() => {
    if (!uniqueImportActive) return tableRows;
    // Server Unique rollup: API already returned one page of rolled-up groups.
    if (serverUniqueRollup) return tableRows;
    return rollupRowsByUniqueKeys(tableRows, uniqueRowKeys, uniqueRowAggregates, {
      // Prefer Center list dateShifts so focus-date columns use real shift cells.
      dateShifts: centerListDateShifts,
      fields,
      // Full table columns so Where can evaluate formula cells the same way the grid does.
      columns: tableColumns,
      focusDateId: canFocusExamDate ? focusDateId : '',
    });
  }, [
    tableRows,
    uniqueImportActive,
    serverUniqueRollup,
    uniqueRowKeys,
    uniqueRowAggregates,
    centerListDateShifts,
    fields,
    tableColumns,
    canFocusExamDate,
    focusDateId,
  ]);

  // Exam Day: expand only the current Center list page (optional single date).
  const examDayExpandMeta = useMemo(() => {
    if (!examDayLive) return { rows: tableRows, skipped: 0, datesUsed: 0 };
    return expandCenterRowsToExamDay({
      centerRows: tableRows,
      dateShiftsConfig: centerListDateShifts,
      targetFields: fields,
      dateIds: examDayDateFilterId ? [examDayDateFilterId] : null,
    });
  }, [examDayLive, tableRows, centerListDateShifts, fields, examDayDateFilterId]);

  const examDayPageRows = examDayLive ? examDayExpandMeta.rows : tableRows;
  const examDayExpandSkipped = examDayLive ? Number(examDayExpandMeta.skipped) || 0 : 0;

  // Base rows before summary paint (Exam Day = this Center page × dates).
  const summaryBaseRows = examDayLive
    ? examDayPageRows
    : uniqueImportActive
      ? uniqueAllRows
      : tableRows;

  // Unique import (Mock Day etc.): filter/search the full set first, then paint
  // summary only on the visible page so Calling fetch stays scoped to those centers.
  const derivedFilteredRows = useMemo(() => {
    if (examDayLive) return summaryBaseRows;
    if (!uniqueImportActive) return summaryBaseRows;
    if (serverUniqueRollup) return summaryBaseRows;
    let next = summaryBaseRows;
    if (rowsSearch) next = applySearch(next, rowsSearch, tableColumns, {});
    if (rowsFilters && Object.keys(rowsFilters).length) {
      next = applyFilters(next, rowsFilters, tableColumns);
    }
    return next;
  }, [
    uniqueImportActive,
    serverUniqueRollup,
    examDayLive,
    summaryBaseRows,
    rowsSearch,
    rowsFilters,
    tableColumns,
  ]);

  const summaryPageRows = useMemo(() => {
    if (examDayLive) return summaryBaseRows;
    if (!uniqueImportActive) return summaryBaseRows;
    if (serverUniqueRollup) return summaryBaseRows;
    const start = (rowsPage - 1) * rowsPageSize;
    return derivedFilteredRows.slice(start, start + rowsPageSize);
  }, [
    examDayLive,
    uniqueImportActive,
    serverUniqueRollup,
    summaryBaseRows,
    derivedFilteredRows,
    rowsPage,
    rowsPageSize,
  ]);

  const summaryLiveRows = useMemo(() => {
    const map = {};
    if (examDayLive) {
      map[EXAM_DAY_VIEW] = examDayPageRows;
      map[DEFAULT_EXAM_VIEW] = tableRows;
    } else if (uniqueImportActive) {
      // Page-scoped only — never hand the full Unique set to summary as “live”
      // Calling source (that blocked a scoped fetch and blew the row cap).
      map[view] = summaryPageRows;
    }
    return map;
  }, [examDayLive, examDayPageRows, tableRows, uniqueImportActive, summaryPageRows, view]);

  const rowsWithSummary = useSummaryDisplayRows(summaryPageRows, fields, {
    examId,
    liveRowsByView: summaryLiveRows,
  });

  // Op/Guard List: tallies from Calling (biometric_calling_status), scoped by Exam date.
  const opListCallingCounts =
    String(view || '') === 'op-guard-list' && uniqueImportActive && uniqueRowKeys.length > 0;
  const displayTableRows = useCallingStatusCountRows(rowsWithSummary, {
    examId,
    enabled: opListCallingCounts,
    uniqueRowKeys,
    fields,
    focusDateTitle: canFocusExamDate ? focusDateTitle : '',
    callingStatusCounts,
  });

  const examDayDateCount = useMemo(() => {
    const dates = centerListDateShifts?.dates;
    return Array.isArray(dates) ? dates.length : 0;
  }, [centerListDateShifts]);

  // Exam Day pager tracks Center list totals (1 date ≈ 1 row/center; Show All ≈ × dates).
  const displayTotal = serverUniqueRollup
    ? rowsTotal
    : uniqueImportActive
    ? derivedFilteredRows.length
    : examDayLive
      ? examDayDateFilterId
        ? rowsTotal
        : rowsTotal * Math.max(1, examDayDateCount)
      : rowsTotal;

  return {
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
  };
}
