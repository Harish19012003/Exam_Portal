import { useCallback, type MutableRefObject } from 'react';
import type { ColumnConfig, DataRow, FilterValue, PendingDelete, PendingEdit, SortConfig } from '../../types';
import { setLookupPick } from '../../editors/lookupPicks';
import { seedLookupRow } from '../../editors/lookupSeeds';
import { setLookupDisplayOverrides } from '../../editors/lookupDisplayOverrides';
import type { BulkLookupPickMeta } from '../../components/BulkLookupPicker';
import type { BulkAssigneePickMeta } from '../../components/BulkAssigneePicker';
import { seedAssigneeLabels } from '../../editors/assigneeLabels';
import { genRowId } from '../../utils';
import { applyAssigneePaint } from './layoutSeed';

export type RowInteractionDeps = {
  rows: DataRow[];
  columns: ColumnConfig[];
  selectedRows: Set<string>;
  setRows: React.Dispatch<React.SetStateAction<DataRow[]>>;
  setSort: React.Dispatch<React.SetStateAction<SortConfig[]>>;
  setFilters: React.Dispatch<React.SetStateAction<Record<string, FilterValue>>>;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  setSelectedRows: React.Dispatch<React.SetStateAction<Set<string>>>;
  setEditingCell: React.Dispatch<React.SetStateAction<{ rowId: string; colKey: string } | null>>;
  setEditingRowIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setRowDrafts: React.Dispatch<React.SetStateAction<Record<string, Record<string, unknown>>>>;
  rowDraftsRef: MutableRefObject<Record<string, Record<string, unknown>>>;
  setContextMenu: React.Dispatch<React.SetStateAction<{ x: number; y: number; rowId: string } | null>>;
  setPendingDelete: React.Dispatch<React.SetStateAction<PendingDelete | null>>;
  setPendingEdit: React.Dispatch<React.SetStateAction<PendingEdit | null>>;
  pendingDelete: PendingDelete | null;
  pendingEdit: PendingEdit | null;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  setShowBulkConfirm: React.Dispatch<React.SetStateAction<boolean>>;
  setShowBulkUpdate: React.Dispatch<React.SetStateAction<boolean>>;
  deleteTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  editTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  onRowUpdate?: (rowId: string, updatedValues: Record<string, unknown>, row: DataRow) => Promise<void> | void;
  onRowDelete?: (rowIds: string[]) => Promise<void> | void;
  onDeleteRowRequest?: (row: DataRow) => void;
  onBulkUpdate?: (items: { rowId: string; values: Record<string, unknown>; row: DataRow }[]) => Promise<void> | void;
  queueSave: (rowId: string, draft: Record<string, unknown>, row: DataRow) => void;
  flushRow: (rowId: string) => void;
  flushAll: () => void;
  cancelRow: (rowId: string) => void;
  /** Adds a finished cell edit to the row's batch; the batch is saved as one request later. */
  queueCellEdit: (rowId: string, values: Record<string, unknown>, row: DataRow) => void;
};

export function useRowInteractionHandlers(deps: RowInteractionDeps) {
  const {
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
    onRowUpdate,
    onRowDelete,
    onDeleteRowRequest,
    onBulkUpdate,
    queueSave,
    flushRow,
    flushAll,
    cancelRow,
    queueCellEdit,
  } = deps;

  const resetPage = useCallback(() => setPage(1), [setPage]);

  // ── Sort ───────────────────────────────────────────────────────────────────
  const handleSort = useCallback((key: string, shiftKey = false) => {
    setSort(prev => {
      if (!shiftKey) {
        const existing = prev.find(s => s.key === key);
        if (!existing) return [{ key, direction: 'asc' }];
        if (existing.direction === 'asc') return [{ key, direction: 'desc' }];
        return [];
      }
      const existing = prev.find(s => s.key === key);
      if (!existing) return [...prev, { key, direction: 'asc' }];
      if (existing.direction === 'asc') return prev.map(s => s.key === key ? { ...s, direction: 'desc' as const } : s);
      return prev.filter(s => s.key !== key);
    });
    resetPage();
  }, [resetPage]);

  /** Set or clear sort for a column (header ⋯ menu). */
  const handleSetSortDirection = useCallback(
    (key: string, direction: 'asc' | 'desc' | null) => {
      setSort((prev) => {
        if (!direction) return prev.filter((s) => s.key !== key);
        const rest = prev.filter((s) => s.key !== key);
        return [{ key, direction }, ...rest];
      });
      resetPage();
    },
    [resetPage],
  );

  // ── Filter ─────────────────────────────────────────────────────────────────
  const handleFilterChange = useCallback((colKey: string, filter: FilterValue | null) => {
    setFilters(prev => {
      const next = { ...prev };
      if (filter === null) delete next[colKey];
      else next[colKey] = filter;
      return next;
    });
    resetPage();
  }, [resetPage]);

  // ── Search ─────────────────────────────────────────────────────────────────
  const handleSearch = useCallback((s: string) => {
    setSearch(s);
    resetPage();
  }, [resetPage]);

  // ── Clear all ──────────────────────────────────────────────────────────────
  const handleClearAll = useCallback(() => {
    setFilters({});
    setSort([]);
    setSearch('');
    resetPage();
  }, [resetPage]);

  // ── Row selection ──────────────────────────────────────────────────────────
  const handleToggleRowSelect = useCallback((rowId: string) => {
    setSelectedRows(prev => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  }, []);

  const handleSelectAll = useCallback((allRowIds: string[]) => {
    setSelectedRows(prev =>
      prev.size === allRowIds.length ? new Set() : new Set(allRowIds)
    );
  }, []);

  const handleClearSelection = useCallback(() => setSelectedRows(new Set()), []);

  // queueSave / flushRow / flushAll / cancelRow come from useDebouncedRowSave in useTableState.

  // ── Inline edit ────────────────────────────────────────────────────────────
  // Double-click cell edits PATCH immediately — people move cell-to-cell fast;
  // debounce was dropping clears/picks before the request left the browser.
  // The updated row is computed here, not inside the setRows callback: React may run that
  // callback later, which left `updated` empty and silently dropped the save.
  const handleCellSave = useCallback((rowId: string, colKey: string, newValue: unknown) => {
    const base = rows.find((r) => r.rowId === rowId);
    const updated = base ? applyAssigneePaint(base, colKey, newValue, columns) : undefined;
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? applyAssigneePaint(r, colKey, newValue, columns) : r)),
    );
    setEditingCell(null);
    if (!updated || !onRowUpdate) return;
    cancelRow(rowId);
    // Batched: this edit is saved together with the other cells of the row (see useTableState).
    queueCellEdit(rowId, { [colKey]: newValue }, updated);
  }, [rows, cancelRow, columns, onRowUpdate, queueCellEdit]);

  /** One local paint + one immediate onRowUpdate for multi-cell patches (lookup group fill). */
  const handleCellsSave = useCallback((rowId: string, updates: Record<string, unknown>) => {
    if (!updates || Object.keys(updates).length === 0) return;
    const paint = (r: DataRow) =>
      Object.entries(updates).reduce((acc, [key, val]) => applyAssigneePaint(acc, key, val, columns), r);
    const base = rows.find((r) => r.rowId === rowId);
    const updated = base ? paint(base) : undefined;
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? paint(r) : r)));
    setEditingCell(null);
    if (!updated || !onRowUpdate) return;
    cancelRow(rowId);
    void onRowUpdate(rowId, updates, updated);
  }, [rows, cancelRow, columns, onRowUpdate]);

  const handleRowDraftChange = useCallback((rowId: string, colKey: string, newValue: unknown) => {
    setRowDrafts(prev => ({
      ...prev,
      [rowId]: { ...(prev[rowId] || {}), [colKey]: newValue }
    }));
  }, []);

  const commitRowDraft = useCallback((rowId: string) => {
    const draft = rowDraftsRef.current[rowId];
    if (draft) {
      let updated: DataRow | undefined;
      setRows(rPrev => {
        const originalRow = rPrev.find(r => r.rowId === rowId);
        if (originalRow) {
          setPendingEdit(pe => {
            const prevRows = pe?.originalRows || [];
            const newRows = [...prevRows.filter(r => r.rowId !== rowId), originalRow];

            if (editTimerRef.current) clearTimeout(editTimerRef.current);
            editTimerRef.current = setTimeout(() => setPendingEdit(null), 15000);

            return { id: String(Date.now()), originalRows: newRows, timerId: editTimerRef.current! };
          });
        }

        const nextRows = rPrev.map(r =>
          r.rowId === rowId ? { ...r, values: { ...r.values, ...draft } } : r
        );
        updated = nextRows.find(r => r.rowId === rowId);
        return nextRows;
      });
      // Explicit row commit — merge into queue then flush immediately.
      if (updated) {
        queueSave(rowId, draft, updated);
        flushRow(rowId);
      }
    }
    setRowDrafts(prev => {
      if (!(rowId in prev)) return prev;
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
    setEditingRowIds(prev => {
      const next = new Set(prev);
      next.delete(rowId);
      return next;
    });
  }, [queueSave, flushRow]);

  const cancelRowDraft = useCallback((rowId: string) => {
    setRowDrafts(prev => {
      const next = { ...prev };
      delete next[rowId];
      return next;
    });
    setEditingRowIds(prev => {
      const next = new Set(prev);
      next.delete(rowId);
      return next;
    });
  }, []);

  const handleEditSelectedRows = useCallback(() => {
    setEditingRowIds(prev => {
      const next = new Set(prev);
      selectedRows.forEach(id => next.add(id));
      return next;
    });
    // Drop single-cell edit so lookup autoFocus cannot open on every row for that column.
    setEditingCell(null);
    setSelectedRows(new Set());
  }, [selectedRows]);

  // ── Delete (soft, with undo toast) ─────────────────────────────────────────
  const handleDeleteRow = useCallback((rowId: string) => {
    const index = rows.findIndex(r => r.rowId === rowId);
    if (index === -1) return;
    const row = rows[index];
    if (onDeleteRowRequest) {
      setContextMenu(null);
      onDeleteRowRequest(row);
      return;
    }
    if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);

    cancelRow(rowId);
    setRows(prev => prev.filter(r => r.rowId !== rowId));
    setSelectedRows(prev => { const s = new Set(prev); s.delete(rowId); return s; });
    setContextMenu(null);

    const timerId = setTimeout(() => {
      setPendingDelete(null);
      if (onRowDelete) void onRowDelete([rowId]);
    }, 15000);
    deleteTimerRef.current = timerId;
    setPendingDelete({ rowId, row, timerId, index });
  }, [rows, onRowDelete, onDeleteRowRequest, cancelRow]);

  const handleUndoDelete = useCallback(() => {
    if (!pendingDelete) return;
    if (pendingDelete.timerId) clearTimeout(pendingDelete.timerId);
    setRows(prev => {
      const newRows = [...prev];
      newRows.splice(pendingDelete.index, 0, pendingDelete.row);
      return newRows;
    });
    setPendingDelete(null);
  }, [pendingDelete]);

  const handleUndoEdit = useCallback(() => {
    if (!pendingEdit) return;
    if (pendingEdit.timerId) clearTimeout(pendingEdit.timerId);
    
    setRows(prev => {
      const originalMap = new Map(pendingEdit.originalRows.map(r => [r.rowId, r]));
      return prev.map(r => originalMap.has(r.rowId) ? originalMap.get(r.rowId)! : r);
    });
    setPendingEdit(null);
  }, [pendingEdit]);

  const handleDeleteSelected = useCallback(
    (explicitIds?: string[]) => {
      const ids = (Array.isArray(explicitIds) ? explicitIds : Array.from(selectedRows))
        .map(String)
        .filter(Boolean);
      if (!ids.length) {
        setShowBulkConfirm(false);
        return;
      }
      const idSet = new Set(ids);
      ids.forEach((id) => cancelRow(id));
      setRows((prev) => prev.filter((r) => !idSet.has(r.rowId)));
      setSelectedRows(new Set());
      setShowBulkConfirm(false);
      if (onRowDelete) void onRowDelete(ids);
    },
    [selectedRows, onRowDelete, cancelRow],
  );

  const handleBulkUpdate = useCallback((
    updates: Record<string, unknown>,
    lookupPicks: BulkLookupPickMeta[] = [],
    targetRows?: DataRow[],
    assigneePicks: BulkAssigneePickMeta[] = [],
  ) => {
    if (Object.keys(updates).length === 0) return;

    // Flush any pending cell saves first so bulk does not race them.
    flushAll();

    const targets =
      targetRows ??
      (selectedRows.size > 0 ? rows.filter((r) => selectedRows.has(r.rowId)) : []);
    if (targets.length === 0) return;
    const targetIds = new Set(targets.map((r) => r.rowId));

    // Mass Edit lookup picks must register source-row ids for every target — otherwise
    // restoreLookupIds keeps the old (often empty) value and cells clear after save.
    lookupPicks.forEach((pick) => {
      if (pick.table && pick.id) seedLookupRow(pick.table, pick.id, pick.seedValues || {});
      targets.forEach((r) => {
        setLookupPick(r.rowId, pick.columnKey, pick.id);
        const displayPatch: Record<string, string> = {};
        Object.entries(updates).forEach(([k, v]) => {
          if (v == null) return;
          displayPatch[k] = String(v);
        });
        if (Object.keys(displayPatch).length) setLookupDisplayOverrides(r.rowId, displayPatch);
      });
    });

    // Seed assignee names so chips don't flash “…” after Mass Edit.
    const displayUpdates: Record<string, unknown> = { ...updates };
    assigneePicks.forEach((pick) => {
      seedAssigneeLabels(
        Object.entries(pick.labels || {}).map(([id, name]) => ({ id, name: String(name) })),
      );
      const labelList = pick.ids.map((id) => pick.labels[id] || id);
      displayUpdates[pick.columnKey] =
        labelList.length > 1 || Array.isArray(updates[pick.columnKey])
          ? labelList
          : labelList[0] || '';
    });

    const payload = targets.map((r) => ({
      rowId: r.rowId,
      values: updates,
      row: { ...r, values: { ...r.values, ...updates } },
    }));
    if (onBulkUpdate) {
      void onBulkUpdate(payload);
    } else if (onRowUpdate) {
      payload.forEach((t) => void onRowUpdate(t.rowId, t.values, t.row));
    }

    setRows((prev) => {
      const originalRows = prev.filter((r) => targetIds.has(r.rowId));

      setPendingEdit((pe) => {
        const prevRows = pe?.originalRows || [];
        const prevRowIds = new Set(prevRows.map((r) => r.rowId));
        const newOriginals = originalRows.filter((r) => !prevRowIds.has(r.rowId));
        const newRows = [...prevRows, ...newOriginals];

        if (editTimerRef.current) clearTimeout(editTimerRef.current);
        editTimerRef.current = setTimeout(() => setPendingEdit(null), 15000);

        return { id: String(Date.now()), originalRows: newRows, timerId: editTimerRef.current! };
      });

      return prev.map((r) =>
        targetIds.has(r.rowId) ? { ...r, values: { ...r.values, ...displayUpdates } } : r,
      );
    });

    setSelectedRows(new Set());
    setShowBulkUpdate(false);
  }, [selectedRows, rows, onRowUpdate, onBulkUpdate, flushAll]);

  const handleAddRow = useCallback(() => {
    const newRow: DataRow = { rowId: genRowId(), version: 1, values: {} };
    setRows(prev => [newRow, ...prev]);
    setPage(1);
  }, []);


  return {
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
  };
}
