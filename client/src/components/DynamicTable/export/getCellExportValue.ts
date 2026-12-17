import { isCompositeColumn, isFieldColumn } from '../types';
import type { ColumnConfig, DataRow } from '../types';
import { getAssigneeLabel } from '../editors/assigneeLabels';

const looksLikeUserId = (value: unknown) => {
  const s = String(value || '').trim();
  if (!s) return false;
  return (
    /^[a-f0-9]{24}$/i.test(s) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
  );
};

/** Resolve a display/export value for one cell (composites → primary field). */
export function getCellExportValue(col: ColumnConfig, row: DataRow): unknown {
  if (isCompositeColumn(col)) {
    const primary = col.composedOf.find(p => p.role === 'primary');
    return primary ? (row.values[primary.field] ?? '') : '';
  }
  if (isFieldColumn(col)) {
    const raw = row.values[col.key] ?? '';
    // User-tag columns store ids; prefer seeded display names when still raw.
    if (col.userTags) {
      const ids = (Array.isArray(raw) ? raw : raw != null && raw !== '' ? [raw] : [])
        .map(String)
        .filter(Boolean);
      if (ids.length && ids.every(looksLikeUserId)) {
        const labels = ids.map((id) => getAssigneeLabel(id) || id);
        return col.userTags.multiple === true || Array.isArray(raw) ? labels : labels[0] || '';
      }
    }
    return raw;
  }
  return '';
}

export function getCellExportString(col: ColumnConfig, row: DataRow): string {
  const val = getCellExportValue(col, row);
  if (col.dataType === 'progress') return `${Number(val) || 0}%`;
  if (col.dataType === 'rating') return `${Number(val) || 0} Stars`;
  if (col.dataType === 'tags' || col.dataType === 'multiselect') {
    return Array.isArray(val) ? val.join(', ') : String(val);
  }
  if (col.dataType === 'attachment') {
    if (Array.isArray(val)) return val.map((v: any) => v.name || v.url || String(v)).join(', ');
    if (typeof val === 'string') return val.split('/').pop() || val;
  }
  return String(val);
}

/** Excel-friendly: numbers/currency/progress/rating as number, otherwise string. */
export function getCellExportExcelValue(col: ColumnConfig, row: DataRow): string | number {
  const val = getCellExportValue(col, row);
  if (col.dataType === 'number' || col.dataType === 'currency' || col.dataType === 'progress' || col.dataType === 'rating') {
    return Number(val) || 0;
  }
  if (col.dataType === 'tags' || col.dataType === 'multiselect') {
    return Array.isArray(val) ? val.join(', ') : String(val);
  }
  if (col.dataType === 'attachment') {
    if (Array.isArray(val)) return val.map((v: any) => v.name || v.url || String(v)).join(', ');
    if (typeof val === 'string') return val.split('/').pop() || val;
  }
  return String(val);
}
