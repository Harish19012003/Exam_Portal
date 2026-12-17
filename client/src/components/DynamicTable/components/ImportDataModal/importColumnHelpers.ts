import type { ColumnConfig } from '../../types';
import { isFieldColumn } from '../../types';
import type { ImportColumn } from './importTypes';

const SKIP_KEYS = new Set([
  'id',
  'created_at',
  'updated_at',
  '__created_by',
  '__updated_by',
]);

function isImportableColumn(c: ColumnConfig): boolean {
  if (!isFieldColumn(c)) return false;
  if (c.dataType === 'formula' || c.dataType === 'composite') return false;
  if (SKIP_KEYS.has(c.key) || c.key.startsWith('__')) return false;
  if (c.editable === false) return false;
  return true;
}

export function getImportableColumns(columns: ColumnConfig[]): ImportColumn[] {
  return (columns || [])
    .filter(isImportableColumn)
    .map((c) => ({
      key: c.key,
      label: c.label || c.key,
      required: Boolean(c.required),
      dataType: c.dataType,
    }));
}

/**
 * Paste-grid columns: importable columns plus, in table order, the visible columns that can't be
 * imported (formula / read-only / system). Those stay as greyed placeholders so a block copied from
 * the table pastes column-for-column.
 */
export function getGridColumns(columns: ColumnConfig[], visibleKeys?: string[]): ImportColumn[] {
  const visible = visibleKeys ? new Set(visibleKeys) : null;
  const out: ImportColumn[] = [];
  (columns || []).forEach((c) => {
    if (isImportableColumn(c)) {
      out.push({ key: c.key, label: c.label || c.key, required: Boolean(c.required), dataType: c.dataType });
    } else if (visible?.has(c.key)) {
      out.push({ key: c.key, label: c.label || c.key, skip: true });
    }
  });
  return out;
}
