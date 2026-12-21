import { isFieldColumn } from '../types';
import type { ColumnConfig, DataRow } from '../types';
import { isAuditColumnKey } from '../utils/prefsStorage';

export type TableCellPos = { rowId: string; colKey: string };

export type TableCellRange = {
  r1: number;
  r2: number;
  c1: number;
  c2: number;
};

export const cellDisplayText = (value: unknown): string => {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map((v) => String(v ?? '')).filter(Boolean).join(', ');
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
};

export const isTableCellWritable = (
  column: ColumnConfig | undefined,
  canEdit: boolean,
  enableCellEditing: boolean,
): boolean => {
  if (!canEdit || !enableCellEditing || !column) return false;
  if (!isFieldColumn(column) || column.editable === false) return false;
  if (isAuditColumnKey(column.key)) return false;
  return true;
};

export const parseClipboardGrid = (text: string): string[][] => {
  const raw = String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!raw) return [];
  const lines = raw.split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.map((line) => line.split('\t'));
};

export const clipboardLooksLikeHeader = (grid: string[][], columns: ColumnConfig[]): boolean => {
  if (!grid.length || !columns.length) return false;
  const first = grid[0].map((v) => String(v ?? '').trim().toLowerCase()).filter(Boolean);
  if (!first.length) return false;
  const labels = new Set(
    columns.flatMap((c) => [String(c.label || '').trim().toLowerCase(), String(c.key || '').trim().toLowerCase()]),
  );
  const hits = first.filter((cell) => labels.has(cell)).length;
  return hits >= Math.min(2, first.length) || (first.length === 1 && labels.has(first[0]));
};

export const resolveCellRange = (
  rows: DataRow[],
  columns: ColumnConfig[],
  anchor: TableCellPos | null,
  focus: TableCellPos | null,
): TableCellRange | null => {
  if (!anchor || !focus || !rows.length || !columns.length) return null;
  const rA = rows.findIndex((r) => r.rowId === anchor.rowId);
  const rF = rows.findIndex((r) => r.rowId === focus.rowId);
  const cA = columns.findIndex((c) => c.key === anchor.colKey);
  const cF = columns.findIndex((c) => c.key === focus.colKey);
  if (rA < 0 || rF < 0 || cA < 0 || cF < 0) return null;
  return {
    r1: Math.min(rA, rF),
    r2: Math.max(rA, rF),
    c1: Math.min(cA, cF),
    c2: Math.max(cA, cF),
  };
};

export const paintTableSelection = (
  root: HTMLElement | null,
  rows: DataRow[],
  columns: ColumnConfig[],
  anchor: TableCellPos | null,
  focus: TableCellPos | null,
) => {
  if (!root) return;
  root.querySelectorAll('td.dt-cell-range, td.dt-cell-focus').forEach((td) => {
    td.classList.remove('dt-cell-range', 'dt-cell-focus');
  });
  const range = resolveCellRange(rows, columns, anchor, focus);
  if (!range || !focus) return;
  for (let r = range.r1; r <= range.r2; r += 1) {
    const row = rows[r];
    if (!row) continue;
    for (let c = range.c1; c <= range.c2; c += 1) {
      const col = columns[c];
      if (!col) continue;
      const td = root.querySelector(`#${CSS.escape(`cell-${row.rowId}-${col.key}`)}`);
      td?.classList.add('dt-cell-range');
    }
  }
  const focusTd = root.querySelector(`#${CSS.escape(`cell-${focus.rowId}-${focus.colKey}`)}`);
  focusTd?.classList.add('dt-cell-focus');
};

export const rangeContainsCell = (
  range: TableCellRange | null,
  rows: DataRow[],
  columns: ColumnConfig[],
  rowId: string,
  colKey: string,
): boolean => {
  if (!range) return false;
  const r = rows.findIndex((row) => row.rowId === rowId);
  const c = columns.findIndex((col) => col.key === colKey);
  return r >= range.r1 && r <= range.r2 && c >= range.c1 && c <= range.c2;
};

export const selectionToTsv = (
  rows: DataRow[],
  columns: ColumnConfig[],
  range: TableCellRange | null,
): string => {
  if (!range) return '';
  const lines: string[] = [];
  for (let r = range.r1; r <= range.r2; r += 1) {
    const row = rows[r];
    const cells: string[] = [];
    for (let c = range.c1; c <= range.c2; c += 1) {
      cells.push(cellDisplayText(row?.values?.[columns[c]?.key]));
    }
    lines.push(cells.join('\t'));
  }
  return lines.join('\n');
};

export const jumpTableEdge = (
  rows: DataRow[],
  columns: ColumnConfig[],
  focus: TableCellPos,
  dr: number,
  dc: number,
): TableCellPos => {
  const rowIndex = rows.findIndex((r) => r.rowId === focus.rowId);
  const colIndex = columns.findIndex((c) => c.key === focus.colKey);
  if (rowIndex < 0 || colIndex < 0) return focus;
  const filled = (r: number, c: number) => cellDisplayText(rows[r]?.values?.[columns[c]?.key]).trim() !== '';

  if (dc) {
    const step = dc > 0 ? 1 : -1;
    let next = colIndex + step;
    if (next < 0 || next >= columns.length) return focus;
    if (!filled(rowIndex, next)) {
      while (next >= 0 && next < columns.length && !filled(rowIndex, next)) next += step;
      if (next < 0 || next >= columns.length) {
        return { rowId: focus.rowId, colKey: columns[step > 0 ? columns.length - 1 : 0].key };
      }
      return { rowId: focus.rowId, colKey: columns[next].key };
    }
    while (next + step >= 0 && next + step < columns.length && filled(rowIndex, next + step)) next += step;
    return { rowId: focus.rowId, colKey: columns[next].key };
  }

  const step = dr > 0 ? 1 : -1;
  let next = rowIndex + step;
  if (next < 0 || next >= rows.length) return focus;
  if (!filled(next, colIndex)) {
    while (next >= 0 && next < rows.length && !filled(next, colIndex)) next += step;
    if (next < 0 || next >= rows.length) {
      return { rowId: rows[step > 0 ? rows.length - 1 : 0].rowId, colKey: focus.colKey };
    }
    return { rowId: rows[next].rowId, colKey: focus.colKey };
  }
  while (next + step >= 0 && next + step < rows.length && filled(next + step, colIndex)) next += step;
  return { rowId: rows[next].rowId, colKey: focus.colKey };
};
