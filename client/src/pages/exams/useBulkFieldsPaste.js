import { useCallback } from 'react';
import { EXAM_FIELD_TYPES } from './examFieldTypes';
import { parseBulkFields } from './examBulkFields';
import {
  COLUMNS,
  HEADER_WORDS,
  newRow,
  parseGrid,
  suggestKey,
  cellPatch,
  isBlank,
} from './bulkFieldsFormModel';

/**
 * Spreadsheet-style paste into the bulk fields grid.
 */
export function useBulkFieldsPaste({ rows, setRows, maxRows, fields, reservedKeys, setNotice }) {
  const handlePaste = useCallback(
    (e, rid, colName) => {
      const text = e.clipboardData?.getData('text') || '';
      if (!/[\n\t]/.test(text.trim()) && !(colName === 'label' && text.includes('|'))) return;
      e.preventDefault();

      let grid;
      let startColName = colName;
      if (!text.includes('\t') && text.includes('|')) {
        const { items } = parseBulkFields(text, [], { types: EXAM_FIELD_TYPES });
        grid = items
          .filter((i) => i.label)
          .map((i) => [
            `${i.label}${i.required ? '*' : ''}`,
            '',
            i.error ? '' : i.dataType,
            i.options.join(', '),
          ]);
        startColName = 'label';
      } else {
        grid = parseGrid(text);
      }
      if (!grid.length) return;

      const startCol = Math.max(COLUMNS.indexOf(startColName), 0);
      if (startCol === 0 && grid.length > 1 && HEADER_WORDS.has(grid[0][0].trim().toLowerCase())) grid.shift();

      const problems = new Set();
      let added = 0;
      let updated = 0;
      const startIdx = Math.max(rows.findIndex((r) => r.rid === rid), 0);
      const matchMode = Boolean(rows[startIdx]?.existingId);
      const norm = (v) => String(v ?? '').replace(/\*$/, '').trim().toLowerCase();
      const next = [...rows];
      const touched = new Set();
      grid.forEach((cols, ri) => {
        let idx = startIdx + ri;
        if (matchMode) {
          const at = (name) => {
            const ci = COLUMNS.indexOf(name) - startCol;
            return ci >= 0 ? cols[ci] : undefined;
          };
          const k = norm(at('key'));
          const l = norm(at('label'));
          idx = next.findIndex(
            (r, i) => r.existingId && !touched.has(i) && (k ? r.key === k : l && norm(r.label) === l),
          );
          if (idx < 0) idx = next.findIndex((r, i) => !r.existingId && !touched.has(i) && isBlank(r));
          if (idx < 0) idx = next.length;
        }
        if (idx >= maxRows) return;
        if (!next[idx]) {
          next[idx] = newRow(next[next.length - 1]?.dataType);
          added += 1;
        } else if (next[idx].existingId) updated += 1;
        touched.add(idx);
        let row = next[idx];
        cols.forEach((raw, ci) => {
          const col = COLUMNS[startCol + ci];
          if (!col) return;
          if (col === 'key' && (!String(raw).trim() || row.existingId)) return;
          const [patch, problem] = cellPatch(col, raw);
          if (problem) problems.add(problem);
          row = { ...row, ...patch };
        });
        next[idx] = row;
      });

      const taken = new Set([...fields.map((f) => f.key), ...reservedKeys]);
      next.forEach((r, i) => {
        if (r.key && (r.keyTouched || !touched.has(i))) taken.add(r.key);
      });
      touched.forEach((i) => {
        const r = next[i];
        if (!r || r.keyTouched || !r.label.trim()) return;
        const key = suggestKey(r.label, taken);
        taken.add(key);
        next[i] = { ...r, key };
      });
      setRows(next.slice(0, maxRows));
      setNotice(
        `Pasted ${grid.length} row${grid.length === 1 ? '' : 's'}` +
          (added ? ` (${added} new)` : '') +
          (updated ? ` · ${updated} existing updated` : '') +
          (problems.size ? ` · ignored unknown ${[...problems].slice(0, 3).join(', ')}` : ''),
      );
    },
    [rows, maxRows, fields, reservedKeys, setRows, setNotice],
  );

  return { handlePaste };
}