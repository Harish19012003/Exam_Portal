import { useCallback, useState } from 'react';
import {
  emptyAllDayColumn,
  emptyDateShiftColumnWidths,
  emptySummaryColumn,
  newShiftColumn,
  resolveDateShiftColumnWidth,
} from './dateShiftsConfig';

/** Date×shift template row editors for BulkFieldsModal. */
export function useBulkFieldsShiftDraft(setShiftDraft) {
  const [dragShiftId, setDragShiftId] = useState(null);
  const [dragOverShiftId, setDragOverShiftId] = useState(null);

  const addShiftRow = useCallback(
    (afterId) => {
      setShiftDraft((prev) => {
        const row = newShiftColumn();
        const idx = afterId ? prev.shifts.findIndex((s) => s.id === afterId) : prev.shifts.length - 1;
        const next = [...prev.shifts];
        next.splice(Math.max(idx, -1) + 1, 0, row);
        return { ...prev, shifts: next };
      });
    },
    [setShiftDraft],
  );

  const updateShiftLabel = useCallback(
    (id, label) =>
      setShiftDraft((prev) => ({
        ...prev,
        shifts: prev.shifts.map((s) => (s.id === id ? { ...s, label } : s)),
      })),
    [setShiftDraft],
  );

  const updateShiftWidth = useCallback(
    (id, px) =>
      setShiftDraft((prev) => ({
        ...prev,
        shifts: prev.shifts.map((s) => (s.id === id ? { ...s, width: resolveDateShiftColumnWidth(px) } : s)),
      })),
    [setShiftDraft],
  );

  const updateShiftMaxEnabled = useCallback(
    (id, maxEnabled) =>
      setShiftDraft((prev) => ({
        ...prev,
        shifts: prev.shifts.map((s) => (s.id === id ? { ...s, maxEnabled: Boolean(maxEnabled) } : s)),
      })),
    [setShiftDraft],
  );

  const removeShiftRow = useCallback(
    (id) =>
      setShiftDraft((prev) => {
        const next = prev.shifts.filter((s) => s.id !== id);
        return { ...prev, shifts: next.length ? next : [newShiftColumn()] };
      }),
    [setShiftDraft],
  );

  const moveShift = useCallback(
    (fromId, toId) => {
      if (!fromId || !toId || fromId === toId) return;
      setShiftDraft((prev) => {
        const from = prev.shifts.findIndex((s) => s.id === fromId);
        const to = prev.shifts.findIndex((s) => s.id === toId);
        if (from < 0 || to < 0) return prev;
        const next = [...prev.shifts];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        return { ...prev, shifts: next };
      });
    },
    [setShiftDraft],
  );

  const nudgeShift = useCallback(
    (id, delta) =>
      setShiftDraft((prev) => {
        const from = prev.shifts.findIndex((s) => s.id === id);
        const to = from + delta;
        if (from < 0 || to < 0 || to >= prev.shifts.length) return prev;
        const next = [...prev.shifts];
        [next[from], next[to]] = [next[to], next[from]];
        return { ...prev, shifts: next };
      }),
    [setShiftDraft],
  );

  const clearShifts = useCallback(
    () =>
      setShiftDraft({
        summaryColumn: emptySummaryColumn(),
        allDayColumn: emptyAllDayColumn(),
        columnWidths: emptyDateShiftColumnWidths(),
        shifts: [newShiftColumn()],
      }),
    [setShiftDraft],
  );

  const patchSummary = useCallback(
    (patch) =>
      setShiftDraft((prev) => ({
        ...prev,
        summaryColumn: { ...emptySummaryColumn(), ...prev.summaryColumn, ...patch },
      })),
    [setShiftDraft],
  );

  const patchAllDay = useCallback(
    (patch) =>
      setShiftDraft((prev) => ({
        ...prev,
        allDayColumn: { ...emptyAllDayColumn(), ...prev.allDayColumn, ...patch },
      })),
    [setShiftDraft],
  );

  const patchColumnWidth = useCallback(
    (kind, px) =>
      setShiftDraft((prev) => ({
        ...prev,
        columnWidths: {
          ...emptyDateShiftColumnWidths(),
          ...prev.columnWidths,
          [kind]: resolveDateShiftColumnWidth(px),
        },
      })),
    [setShiftDraft],
  );

  return {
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
  };
}