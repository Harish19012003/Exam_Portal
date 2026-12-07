import { useMemo, useState } from 'react';
import { DEFAULT_EXAM_VIEW, EXAM_DAY_VIEW } from '@exam-view/shared';
import {
  buildMissingExamDayImportFields,
  getExamDayImportFieldPlan,
  isExamDayTimestampField,
  orderExamDayImportFields,
} from './examDayExpand';
import { newRow } from './bulkFieldsFormModel';

/**
 * Center list → Exam Day import plan and “add missing columns” for BulkFieldsModal.
 */
export function useBulkFieldsExamDayImport({
  currentView,
  presetSources,
  currentServiceValue,
  hiddenExamDayShiftIds,
  rows,
  setRows,
  maxRows,
  focusRidRef,
  setTab,
}) {
  const showExamDayImport = String(currentView || '') === EXAM_DAY_VIEW;
  const [examDayOpenPref, setExamDayOpenPref] = useState(null);

  const centerListDateShiftsForExamDay = useMemo(() => {
    if (!showExamDayImport) return null;
    const list = Array.isArray(presetSources) ? presetSources : [];
    const svc = String(currentServiceValue || '').trim().toLowerCase();
    const centerPresets = list.filter(
      (p) => String(p?.view || DEFAULT_EXAM_VIEW) === DEFAULT_EXAM_VIEW,
    );
    const sameService = svc
      ? centerPresets.filter((p) => String(p?.serviceValue || '').trim().toLowerCase() === svc)
      : [];
    const pick = sameService[0] || centerPresets[0] || null;
    return pick?.features?.dateShifts || null;
  }, [showExamDayImport, presetSources, currentServiceValue]);

  const examDayImportPlan = useMemo(() => {
    if (!showExamDayImport) return null;
    const fieldLike = rows
      .filter((r) => String(r.key || '').trim() || String(r.label || '').trim())
      .map((r) => ({
        key: String(r.key || '').trim(),
        label: String(r.label || '').trim(),
        dataType: r.dataType,
        examDayShiftId: r.examDayShiftId,
        examDayImportRole: r.examDayImportRole,
        formula: r.formula,
      }));
    return getExamDayImportFieldPlan({
      fields: fieldLike,
      centerListDateShifts: centerListDateShiftsForExamDay,
      hiddenShiftIds: hiddenExamDayShiftIds,
    });
  }, [showExamDayImport, rows, centerListDateShiftsForExamDay, hiddenExamDayShiftIds]);

  const addExamDayImportColumns = () => {
    if (!examDayImportPlan) return;
    const fieldLike = rows
      .filter((r) => String(r.key || '').trim())
      .map((r) => ({
        key: String(r.key || '').trim(),
        label: String(r.label || '').trim(),
        dataType: r.dataType,
        examDayShiftId: r.examDayShiftId,
        examDayImportRole: r.examDayImportRole,
        formula: r.formula,
      }));
    const missing = buildMissingExamDayImportFields({
      fields: fieldLike,
      centerListDateShifts: centerListDateShiftsForExamDay,
      hiddenShiftIds: hiddenExamDayShiftIds,
    });
    setRows((prev) => {
      const used = new Set(prev.map((r) => String(r.key || '').trim()).filter(Boolean));
      const additions = [];
      let next = prev.map((r) => ({ ...r }));

      const applyDefToRow = (row, def) => {
        row.label = def.label;
        row.key = def.key;
        row.keyTouched = true;
        row.dataType = def.dataType;
        row.examDayShiftId = def.examDayShiftId || '';
        row.examDayImportRole = def.examDayImportRole || '';
        if (def.optionsText || (Array.isArray(def.options) && def.options.length)) {
          row.optionsSource = 'manual';
          row.optionsText = def.optionsText || def.options.join(', ');
        }
        if (def.formula != null) row.formula = String(def.formula || '');
        return row;
      };

      missing.forEach((def) => {
        if (def.updateExisting) {
          const idx = next.findIndex((r) => String(r.key || '').trim() === def.key);
          if (idx >= 0) {
            next[idx] = applyDefToRow({ ...next[idx] }, def);
          }
          return;
        }
        if (used.has(def.key)) return;
        used.add(def.key);
        const row = applyDefToRow(newRow(def.dataType), def);
        additions.push(row);
      });

      const blanks = [];
      const filled = [];
      [...next, ...additions].forEach((r) => {
        const empty =
          !r.existingId && !String(r.label || '').trim() && !String(r.key || '').trim();
        if (empty) blanks.push(r);
        else filled.push(r);
      });
      const seenRid = new Set();
      const seenKey = new Set();
      const uniqueFilled = [];
      filled.forEach((r) => {
        const key = String(r.key || '').trim();
        if (seenRid.has(r.rid)) return;
        if (key && seenKey.has(key)) return;
        seenRid.add(r.rid);
        if (key) seenKey.add(key);
        uniqueFilled.push(r);
      });
      next = [
        ...orderExamDayImportFields(uniqueFilled),
        ...(blanks.length ? blanks : [newRow()]),
      ];
      const focusAdd = additions.find((a) => !isExamDayTimestampField(a)) || additions[0];
      focusRidRef.current = focusAdd?.rid || null;
      return next.slice(0, maxRows);
    });
    setTab('fields');
  };

  return {
    showExamDayImport,
    examDayOpenPref,
    setExamDayOpenPref,
    examDayImportPlan,
    addExamDayImportColumns,
  };
}