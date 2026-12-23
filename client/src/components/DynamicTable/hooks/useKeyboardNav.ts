import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnConfig, DataRow } from '../types';
import { peekLookupPick, setLookupPick } from '../editors/lookupPicks';

/**
 * Stored row id behind a lookup cell: the id picked this session, else the id saved on the row.
 * The grid shows labels in `values`; the id is what the save path needs (see restoreLookupIds).
 */
const storedLookupId = (row: DataRow, colKey: string): string => {
  const picked = peekLookupPick(String(row.rowId), colKey);
  if (picked) return picked;
  const raw = row.rawValues?.[colKey];
  if (Array.isArray(raw)) return String(raw[0] ?? '');
  return raw == null ? '' : String(raw);
};
import {
  clipboardLooksLikeHeader,
  isTableCellWritable,
  jumpTableEdge,
  paintTableSelection,
  parseClipboardGrid,
  resolveCellRange,
  selectionToTsv,
  type TableCellPos,
  type TableCellRange,
} from './tableSpreadsheet';

interface UseKeyboardNavOptions {
  tableRootRef: React.RefObject<HTMLElement | null>;
  scrollWrapperRef: React.RefObject<HTMLDivElement | null>;
  focusedCell: TableCellPos | null;
  cellAnchor: TableCellPos | null;
  editingCell: TableCellPos | null;
  editingRowIds: Set<string>;
  selectedRows: Set<string>;
  paginatedRows: DataRow[];
  visibleColumns: ColumnConfig[];
  canEdit: boolean;
  canInsert: boolean;
  canDelete: boolean;
  enableCellEditing: boolean;
  setFocusedCell: (cell: TableCellPos | null) => void;
  setCellAnchor: (cell: TableCellPos | null) => void;
  setEditingCell: (cell: TableCellPos | null) => void;
  setEditSeed: (seed: string | null) => void;
  handleCellsSave: (rowId: string, updates: Record<string, unknown>) => void;
  onInsertRow?: () => void | Promise<void>;
  onDeleteRows?: (ids: string[]) => void;
}

type HistoryEntry = { rowId: string; previous: Record<string, unknown>; next: Record<string, unknown> }[];

const isTypingTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    return target.type !== 'checkbox' && target.type !== 'radio' && target.type !== 'button';
  }
  return target.isContentEditable;
};

export function useKeyboardNav({
  tableRootRef,
  scrollWrapperRef,
  focusedCell,
  cellAnchor,
  editingCell,
  editingRowIds,
  selectedRows,
  paginatedRows,
  visibleColumns,
  canEdit,
  canInsert,
  canDelete,
  enableCellEditing,
  setFocusedCell,
  setCellAnchor,
  setEditingCell,
  setEditSeed,
  handleCellsSave,
  onInsertRow,
  onDeleteRows,
}: UseKeyboardNavOptions) {
  const [clipMark, setClipMark] = useState<{ mode: 'copy' | 'cut'; range: TableCellRange } | null>(null);
  const clipMarkRef = useRef(clipMark);
  clipMarkRef.current = clipMark;
  /** Lookup row ids captured on Ctrl+C/Ctrl+X so Ctrl+V can carry them into target rows. */
  const copiedLookupRef = useRef<{
    grid: string[][];
    ids: string[][];
    tables: string[];
    columns: string[];
    colKeys: string[];
  } | null>(null);
  const dragRef = useRef(false);
  const undoRef = useRef<HistoryEntry[]>([]);
  const redoRef = useRef<HistoryEntry[]>([]);
  const applyingHistoryRef = useRef(false);
  const pendingMoveRef = useRef<{ dr: number; dc: number } | null>(null);
  const rowsRef = useRef(paginatedRows);
  const colsRef = useRef(visibleColumns);
  const anchorRef = useRef(cellAnchor);
  const focusRef = useRef(focusedCell);
  const editingCellRef = useRef(editingCell);
  const dragRafRef = useRef(0);
  const pendingFocusRef = useRef<TableCellPos | null>(null);
  rowsRef.current = paginatedRows;
  colsRef.current = visibleColumns;
  editingCellRef.current = editingCell;
  if (!dragRef.current) {
    anchorRef.current = cellAnchor;
    focusRef.current = focusedCell;
  }

  const range = useMemo(
    () => resolveCellRange(paginatedRows, visibleColumns, cellAnchor, focusedCell),
    [paginatedRows, visibleColumns, cellAnchor, focusedCell],
  );

  const focusGrid = useCallback(() => {
    scrollWrapperRef.current?.focus();
  }, [scrollWrapperRef]);

  const paintSelection = useCallback((anchor: TableCellPos | null, focus: TableCellPos | null) => {
    paintTableSelection(scrollWrapperRef.current, rowsRef.current, colsRef.current, anchor, focus);
  }, [scrollWrapperRef]);

  const selectCell = useCallback((cell: TableCellPos, extend = false) => {
    const nextAnchor = !extend || !anchorRef.current ? cell : anchorRef.current;
    anchorRef.current = nextAnchor;
    focusRef.current = cell;
    paintSelection(nextAnchor, cell);
    setFocusedCell(cell);
    if (!extend || !cellAnchor) setCellAnchor(nextAnchor);
    if (editingCellRef.current) setEditingCell(null);
    setEditSeed(null);
    focusGrid();
  }, [cellAnchor, focusGrid, paintSelection, setCellAnchor, setEditSeed, setEditingCell, setFocusedCell]);

  const onCellMouseEnter = useCallback((cell: TableCellPos) => {
    if (!dragRef.current) return;
    const prev = focusRef.current;
    if (prev?.rowId === cell.rowId && prev?.colKey === cell.colKey) return;
    focusRef.current = cell;
    paintSelection(anchorRef.current, cell);
    pendingFocusRef.current = cell;
    if (dragRafRef.current) return;
    dragRafRef.current = requestAnimationFrame(() => {
      dragRafRef.current = 0;
      if (pendingFocusRef.current) setFocusedCell(pendingFocusRef.current);
    });
  }, [paintSelection, setFocusedCell]);

  useEffect(() => {
    const stop = () => {
      if (!dragRef.current) return;
      dragRef.current = false;
      if (dragRafRef.current) {
        cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = 0;
      }
      if (pendingFocusRef.current) {
        setFocusedCell(pendingFocusRef.current);
        pendingFocusRef.current = null;
      }
    };
    window.addEventListener('mouseup', stop);
    return () => window.removeEventListener('mouseup', stop);
  }, [setFocusedCell]);

  const startDrag = useCallback(() => {
    dragRef.current = true;
  }, []);

  const persistPatches = useCallback((patches: Map<string, Record<string, unknown>>, recordHistory = true) => {
    const history: HistoryEntry = [];
    patches.forEach((next, rowId) => {
      if (!next || !Object.keys(next).length) return;
      const row = paginatedRows.find((r) => r.rowId === rowId);
      if (recordHistory && row && !applyingHistoryRef.current) {
        const previous: Record<string, unknown> = {};
        Object.keys(next).forEach((key) => {
          previous[key] = row.values?.[key] ?? '';
        });
        history.push({ rowId, previous, next });
      }
      handleCellsSave(rowId, next);
    });
    if (recordHistory && history.length && !applyingHistoryRef.current) {
      undoRef.current = [...undoRef.current.slice(-49), history];
      redoRef.current = [];
    }
  }, [handleCellsSave, paginatedRows]);

  const applyHistory = useCallback((direction: 'undo' | 'redo') => {
    const from = direction === 'undo' ? undoRef : redoRef;
    const to = direction === 'undo' ? redoRef : undoRef;
    const entry = from.current.pop();
    if (!entry) return;
    to.current.push(entry);
    applyingHistoryRef.current = true;
    try {
      entry.forEach((item) => {
        handleCellsSave(item.rowId, direction === 'undo' ? item.previous : item.next);
      });
    } finally {
      applyingHistoryRef.current = false;
    }
  }, [handleCellsSave]);

  const copySelection = useCallback(async () => {
    const text = selectionToTsv(paginatedRows, visibleColumns, range);
    if (!text) return '';
    if (range) {
      setClipMark({ mode: 'copy', range: { ...range } });
      const ids: string[][] = [];
      const tables: string[] = [];
      const columns: string[] = [];
      const colKeys: string[] = [];
      for (let c = range.c1; c <= range.c2; c += 1) {
        tables.push(visibleColumns[c]?.lookup?.table || '');
        columns.push(visibleColumns[c]?.lookup?.column || '');
        colKeys.push(visibleColumns[c]?.key || '');
      }
      for (let r = range.r1; r <= range.r2; r += 1) {
        const row = paginatedRows[r];
        const line: string[] = [];
        for (let c = range.c1; c <= range.c2; c += 1) {
          const col = visibleColumns[c];
          line.push(col?.lookup && row ? storedLookupId(row, col.key) : '');
        }
        ids.push(line);
      }
      copiedLookupRef.current = { grid: parseClipboardGrid(text), ids, tables, columns, colKeys };
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* clipboard may be blocked */
    }
    return text;
  }, [paginatedRows, range, visibleColumns]);

  const clearSelection = useCallback(() => {
    if (!canEdit || !range) return;
    const patches = new Map<string, Record<string, unknown>>();
    for (let r = range.r1; r <= range.r2; r += 1) {
      const row = paginatedRows[r];
      if (!row) continue;
      for (let c = range.c1; c <= range.c2; c += 1) {
        const col = visibleColumns[c];
        if (!isTableCellWritable(col, canEdit, enableCellEditing)) continue;
        if (col.lookup) setLookupPick(String(row.rowId), col.key, '');
        const prev = patches.get(row.rowId) || {};
        prev[col.key] = '';
        patches.set(row.rowId, prev);
      }
    }
    persistPatches(patches);
  }, [canEdit, enableCellEditing, paginatedRows, persistPatches, range, visibleColumns]);

  const cutSelection = useCallback(async () => {
    void copySelection();
    if (range) setClipMark({ mode: 'cut', range: { ...range } });
  }, [copySelection, range]);

  const fillFromEdge = useCallback((axis: 'down' | 'right') => {
    if (!canEdit || !range) return;
    const patches = new Map<string, Record<string, unknown>>();
    if (axis === 'down') {
      for (let c = range.c1; c <= range.c2; c += 1) {
        const col = visibleColumns[c];
        if (!isTableCellWritable(col, canEdit, enableCellEditing)) continue;
        const sourceRow = paginatedRows[range.r1];
        const source = sourceRow?.values?.[col.key] ?? '';
        // Lookup cells save the row id, not the label: carry the source's id to every target row.
        const isLookup = Boolean(col.lookup) && Boolean(sourceRow);
        const sourceId = isLookup && sourceRow ? storedLookupId(sourceRow, col.key) : '';
        const canPickFill = isLookup && (sourceId !== '' || source === '');
        for (let r = range.r1 + 1; r <= range.r2; r += 1) {
          const row = paginatedRows[r];
          if (!row) continue;
          if (canPickFill) setLookupPick(String(row.rowId), col.key, sourceId);
          const prev = patches.get(row.rowId) || {};
          prev[col.key] = source;
          patches.set(row.rowId, prev);
        }
      }
    } else {
      for (let r = range.r1; r <= range.r2; r += 1) {
        const row = paginatedRows[r];
        if (!row) continue;
        const sourceCol = visibleColumns[range.c1];
        const source = row.values?.[sourceCol?.key] ?? '';
        for (let c = range.c1 + 1; c <= range.c2; c += 1) {
          const col = visibleColumns[c];
          if (!isTableCellWritable(col, canEdit, enableCellEditing)) continue;
          const prev = patches.get(row.rowId) || {};
          prev[col.key] = source;
          patches.set(row.rowId, prev);
        }
      }
    }
    persistPatches(patches);
  }, [canEdit, enableCellEditing, paginatedRows, persistPatches, range, visibleColumns]);

  const pasteGrid = useCallback((grid: string[][]) => {
    if (!canEdit || !grid.length) return;
    if (!range && !focusedCell) return;
    let nextGrid = grid;
    if (clipboardLooksLikeHeader(nextGrid, visibleColumns)) nextGrid = nextGrid.slice(1);
    if (!nextGrid.length) return;
    const startR = range ? range.r1 : paginatedRows.findIndex((r) => r.rowId === focusedCell?.rowId);
    const startC = range ? range.c1 : visibleColumns.findIndex((c) => c.key === focusedCell?.colKey);
    if (startR < 0 || startC < 0) return;

    // Match pasted text against the last in-table Ctrl+C so lookup row ids travel with the paste.
    const copied = copiedLookupRef.current;
    const copiedMatches =
      Boolean(copied) &&
      copied!.grid.length === nextGrid.length &&
      copied!.grid.every(
        (line, ri) =>
          line.length === nextGrid[ri].length &&
          line.every((cell, ci) => cell === nextGrid[ri][ci]),
      );

    // Single copied cell pasted onto a multi-cell selection repeats across the selection (Excel-style).
    const isSingleCell = nextGrid.length === 1 && nextGrid[0].length === 1;
    const repeatAcrossRange =
      isSingleCell && Boolean(range) && (range!.r2 > range!.r1 || range!.c2 > range!.c1);
    const destRows = repeatAcrossRange ? range!.r2 - range!.r1 + 1 : nextGrid.length;
    const destCols = repeatAcrossRange ? range!.c2 - range!.c1 + 1 : Math.max(1, nextGrid[0]?.length || 1);

    const patches = new Map<string, Record<string, unknown>>();
    for (let ri = 0; ri < destRows; ri += 1) {
      const row = paginatedRows[startR + ri];
      if (!row) continue;
      const srcRi = repeatAcrossRange ? 0 : ri;
      const line = nextGrid[srcRi] || [];
      for (let ci = 0; ci < (repeatAcrossRange ? destCols : line.length); ci += 1) {
        const col = visibleColumns[startC + ci];
        if (!isTableCellWritable(col, canEdit, enableCellEditing)) continue;
        const srcCi = repeatAcrossRange ? 0 : ci;
        const raw = line[srcCi] ?? '';
        const trimmed = String(raw).trim();

        // Constrained columns: reject invalid paste values (do nothing for that cell).
        if (col.lookup) {
          const sameLookupCol =
            copiedMatches &&
            copied!.tables[srcCi] === col.lookup.table &&
            copied!.columns[srcCi] === col.lookup.column;
          const copiedId = sameLookupCol ? copied!.ids[srcRi]?.[srcCi] || '' : '';
          if (trimmed === '') {
            setLookupPick(String(row.rowId), col.key, '');
          } else if (copiedId) {
            setLookupPick(String(row.rowId), col.key, copiedId);
          } else {
            continue;
          }
        } else if (col.userTags) {
          // Assignee columns store user ids — only allow clearing or pasting from the same column.
          if (trimmed !== '' && !(copiedMatches && copied!.colKeys[srcCi] === col.key)) {
            continue;
          }
        } else {
          const dt = col.dataType;
          const opts = (col.options || col.selectOptions || []).map((o) => String(o));
          if (
            (dt === 'dropdown' || dt === 'status' || dt === 'multiselect') &&
            opts.length > 0 &&
            !col.allowCustom &&
            trimmed !== ''
          ) {
            const byLower = new Map(opts.map((o) => [o.toLowerCase(), o]));
            if (dt === 'multiselect') {
              const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
              if (!parts.length || parts.some((p) => !byLower.has(p.toLowerCase()))) continue;
            } else if (!byLower.has(trimmed.toLowerCase())) {
              continue;
            }
          } else if ((dt === 'number' || dt === 'currency' || dt === 'percentage') && trimmed !== '') {
            if (Number.isNaN(Number(trimmed.replace(/,/g, '')))) continue;
          } else if (dt === 'boolean' && trimmed !== '') {
            if (!['true', 'false', 'yes', 'no', '1', '0'].includes(trimmed.toLowerCase())) continue;
          }
        }

        const prev = patches.get(row.rowId) || {};
        prev[col.key] = raw;
        patches.set(row.rowId, prev);
      }
    }
    const lastR = Math.min(paginatedRows.length - 1, startR + destRows - 1);
    const lastC = Math.min(visibleColumns.length - 1, startC + Math.max(0, destCols - 1));
    const mark = clipMarkRef.current;
    if (mark?.mode === 'cut') {
      for (let r = mark.range.r1; r <= mark.range.r2; r += 1) {
        const row = paginatedRows[r];
        if (!row) continue;
        for (let c = mark.range.c1; c <= mark.range.c2; c += 1) {
          const inDest = r >= startR && r <= lastR && c >= startC && c <= lastC;
          if (inDest) continue;
          const col = visibleColumns[c];
          if (!isTableCellWritable(col, canEdit, enableCellEditing)) continue;
          const prev = patches.get(row.rowId) || {};
          prev[col.key] = '';
          patches.set(row.rowId, prev);
        }
      }
    }
    persistPatches(patches);
    setClipMark(null);
    const endCell = { rowId: paginatedRows[lastR].rowId, colKey: visibleColumns[lastC].key };
    setCellAnchor(endCell);
    setFocusedCell(endCell);
  }, [canEdit, enableCellEditing, focusedCell, paginatedRows, persistPatches, range, setCellAnchor, setFocusedCell, visibleColumns]);

  const pasteText = useCallback((text: string) => {
    pasteGrid(parseClipboardGrid(text));
  }, [pasteGrid]);

  const moveFocus = useCallback((dr: number, dc: number, extend: boolean) => {
    if (!focusedCell || !paginatedRows.length || !visibleColumns.length) return;
    const rowIndex = paginatedRows.findIndex((r) => r.rowId === focusedCell.rowId);
    const colIndex = visibleColumns.findIndex((c) => c.key === focusedCell.colKey);
    if (rowIndex < 0 || colIndex < 0) return;
    const next = {
      rowId: paginatedRows[Math.max(0, Math.min(paginatedRows.length - 1, rowIndex + dr))].rowId,
      colKey: visibleColumns[Math.max(0, Math.min(visibleColumns.length - 1, colIndex + dc))].key,
    };
    setFocusedCell(next);
    if (!extend) setCellAnchor(next);
    setEditingCell(null);
    setEditSeed(null);
  }, [focusedCell, paginatedRows, setCellAnchor, setEditSeed, setEditingCell, setFocusedCell, visibleColumns]);

  const selectedRowIdsForDelete = useCallback(() => {
    if (selectedRows.size) return Array.from(selectedRows);
    if (!range) return [];
    const ids: string[] = [];
    for (let r = range.r1; r <= range.r2; r += 1) {
      const id = paginatedRows[r]?.rowId;
      if (id) ids.push(id);
    }
    return ids;
  }, [paginatedRows, range, selectedRows]);

  const startEdit = useCallback((seed: string | null = null) => {
    if (!focusedCell || !canEdit || !enableCellEditing) return;
    const col = visibleColumns.find((c) => c.key === focusedCell.colKey);
    if (!isTableCellWritable(col, canEdit, enableCellEditing)) return;
    setEditSeed(seed);
    setEditingCell(focusedCell);
  }, [canEdit, enableCellEditing, focusedCell, setEditSeed, setEditingCell, visibleColumns]);

  const handleKeyDown = useCallback((e: KeyboardEvent | React.KeyboardEvent) => {
    const meta = e.metaKey || e.ctrlKey;
    const target = e.target;
    const typing = isTypingTarget(target);
    const inEditor = Boolean(editingCell) && typing;

    if (meta && e.key.toLowerCase() === 'f') {
      const input = tableRootRef.current?.querySelector('input[aria-label="Global search"]') as HTMLInputElement | null;
      // Focus the table search box on first Ctrl/Cmd+F; if already focused there (or missing), let native browser Find open.
      if (input && document.activeElement !== input) {
        e.preventDefault();
        input.focus();
        input.select();
        return;
      }
      return;
    }

    // Never hijack native shortcuts (Ctrl/Cmd+A/C/X/V/Z, etc.) when typing in a normal input like Search or filters.
    if (typing && !inEditor) {
      return;
    }

    if (inEditor) {
      if (meta && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        applyHistory(e.shiftKey ? 'redo' : 'undo');
      } else if (e.key === 'Escape') {
        pendingMoveRef.current = null;
      } else if (e.key === 'Enter') {
        pendingMoveRef.current = { dr: 1, dc: 0 };
      } else if (e.key === 'Tab') {
        e.preventDefault();
        pendingMoveRef.current = { dr: 0, dc: e.shiftKey ? -1 : 1 };
        if (target instanceof HTMLElement) target.blur();
      }
      return;
    }

    if (!focusedCell && !(meta && e.key.toLowerCase() === 'f')) {
      if (meta && e.key.toLowerCase() === 'a') {
        /* allow select-all to focus first cell below */
      } else if (!(e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        return;
      } else if (paginatedRows[0] && visibleColumns[0]) {
        e.preventDefault();
        selectCell({ rowId: paginatedRows[0].rowId, colKey: visibleColumns[0].key });
        return;
      } else {
        return;
      }
    }

    if (meta && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      if (!paginatedRows.length || !visibleColumns.length) return;
      setCellAnchor({ rowId: paginatedRows[0].rowId, colKey: visibleColumns[0].key });
      setFocusedCell({
        rowId: paginatedRows[paginatedRows.length - 1].rowId,
        colKey: visibleColumns[visibleColumns.length - 1].key,
      });
      return;
    }
    if (meta && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      void copySelection();
      return;
    }
    if (meta && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      void cutSelection();
      return;
    }
    if (meta && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      applyHistory(e.shiftKey ? 'redo' : 'undo');
      return;
    }
    if (meta && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      applyHistory('redo');
      return;
    }
    if (meta && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      fillFromEdge('down');
      return;
    }
    if (meta && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      fillFromEdge('right');
      return;
    }
    if (meta && e.shiftKey && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      if (canInsert) void onInsertRow?.();
      return;
    }
    if (meta && (e.key === '-' || e.key === '_')) {
      e.preventDefault();
      if (!canDelete) return;
      const ids = selectedRowIdsForDelete();
      if (!ids.length) return;
      const ok = window.confirm(ids.length === 1 ? 'Delete this row?' : `Delete ${ids.length} selected rows?`);
      if (ok) onDeleteRows?.(ids);
      return;
    }
    if (meta && e.key.toLowerCase() === 'v') {
      return;
    }

    if (!focusedCell) return;

    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      clearSelection();
      return;
    }
    if (e.key === 'F2' || e.key === 'Enter') {
      e.preventDefault();
      startEdit();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setClipMark(null);
      setCellAnchor(focusedCell);
      setEditingCell(null);
      setEditSeed(null);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (meta) {
        const next = jumpTableEdge(paginatedRows, visibleColumns, focusedCell, 1, 0);
        setFocusedCell(next);
        if (!e.shiftKey) setCellAnchor(next);
      } else moveFocus(1, 0, e.shiftKey);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (meta) {
        const next = jumpTableEdge(paginatedRows, visibleColumns, focusedCell, -1, 0);
        setFocusedCell(next);
        if (!e.shiftKey) setCellAnchor(next);
      } else moveFocus(-1, 0, e.shiftKey);
      return;
    }
    if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) {
      e.preventDefault();
      if (meta && e.key === 'ArrowRight') {
        const next = jumpTableEdge(paginatedRows, visibleColumns, focusedCell, 0, 1);
        setFocusedCell(next);
        if (!e.shiftKey) setCellAnchor(next);
      } else moveFocus(0, 1, e.shiftKey && e.key !== 'Tab');
      return;
    }
    if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) {
      e.preventDefault();
      if (meta && e.key === 'ArrowLeft') {
        const next = jumpTableEdge(paginatedRows, visibleColumns, focusedCell, 0, -1);
        setFocusedCell(next);
        if (!e.shiftKey) setCellAnchor(next);
      } else moveFocus(0, -1, e.shiftKey && e.key !== 'Tab');
      return;
    }
    if (!meta && !e.altKey && e.key.length === 1) {
      e.preventDefault();
      startEdit(e.key);
    }
  }, [
    applyHistory,
    canDelete,
    canInsert,
    clearSelection,
    copySelection,
    cutSelection,
    editingCell,
    fillFromEdge,
    focusedCell,
    moveFocus,
    onDeleteRows,
    onInsertRow,
    paginatedRows,
    scrollWrapperRef,
    selectCell,
    selectedRowIdsForDelete,
    setCellAnchor,
    setEditSeed,
    setEditingCell,
    setFocusedCell,
    startEdit,
    tableRootRef,
    visibleColumns,
  ]);

  const handlePaste = useCallback((e: React.ClipboardEvent | ClipboardEvent) => {
    if (editingCell || e.defaultPrevented) return;
    const text = e.clipboardData?.getData('text/plain') || '';
    if (!text) return;
    e.preventDefault();
    pasteText(text);
  }, [editingCell, pasteText]);

  useEffect(() => {
    if (editingCell || !pendingMoveRef.current) return;
    const move = pendingMoveRef.current;
    pendingMoveRef.current = null;
    moveFocus(move.dr, move.dc, false);
    focusGrid();
  }, [editingCell, focusGrid, moveFocus]);

  useEffect(() => {
    const inTableScope = (target: EventTarget | null) => {
      const root = tableRootRef.current;
      if (!root) return false;
      const node = target as Node | null;
      const inTable = Boolean(node && root.contains(node));
      const bodyFocused = document.activeElement === document.body;
      if (inTable) return true;
      return bodyFocused && Boolean(focusedCell);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!inTableScope(e.target)) return;
      handleKeyDown(e);
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!inTableScope(e.target)) return;
      if (isTypingTarget(e.target)) return;
      handlePaste(e);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, [editingCell, focusedCell, handleKeyDown, handlePaste, tableRootRef]);

  return {
    handleKeyDown,
    handlePaste,
    selectCell,
    onCellMouseEnter,
    startDrag,
    range,
    dragRef,
    clipRange: clipMark?.range ?? null,
    clipMode: clipMark?.mode ?? null,
  };
}
