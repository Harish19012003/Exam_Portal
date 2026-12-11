import type { ImportColumn } from './importTypes';
import { type ImportFileKind } from '../../export/parseImportFile';

export const PREVIEW_PAGE_SIZE = 100;

export const normalizeMatchValue = (raw: unknown) => String(raw ?? '').trim().toLowerCase();

// Browser storage holds only the unsaved paste draft; the import itself goes through the API.
const draftStorageKey = (draftKey: string) => `table_import_draft_v1:${draftKey}`;

export function readDraft(draftKey: string | undefined, cols: ImportColumn[]): Record<string, string>[] | null {
  if (!draftKey) return null;
  try {
    const raw = localStorage.getItem(draftStorageKey(draftKey));
    const parsed = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed) || !parsed.length) return null;
    // Re-key onto the current columns so a changed field list can't break the grid.
    const rows = parsed
      .filter((r) => r && typeof r === 'object')
      .map((r) => {
        const row = emptyRow(cols);
        cols.forEach((c) => {
          row[c.key] = String(r[c.key] ?? '');
        });
        return row;
      })
      .filter(rowHasData);
    return rows.length ? rows : null;
  } catch {
    return null;
  }
}

export function writeDraft(draftKey: string | undefined, rows: Record<string, string>[]) {
  if (!draftKey) return;
  try {
    const filled = rows.filter(rowHasData);
    if (filled.length) localStorage.setItem(draftStorageKey(draftKey), JSON.stringify(filled));
    else localStorage.removeItem(draftStorageKey(draftKey));
  } catch {
    /* storage unavailable — the draft just won't persist */
  }
}

export function emptyRow(cols: ImportColumn[]): Record<string, string> {
  const row: Record<string, string> = {};
  cols.forEach((c) => {
    row[c.key] = '';
  });
  return row;
}

const BLANK_PASTE_ROWS = 10;

export function blankPasteGrid(cols: ImportColumn[], count = BLANK_PASTE_ROWS): Record<string, string>[] {
  return Array.from({ length: count }, () => emptyRow(cols));
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function sampleRow(cols: ImportColumn[]): Record<string, string> {
  const row: Record<string, string> = {};
  cols.forEach((c) => {
    row[c.label] = c.required ? `sample_${c.key}` : '';
  });
  return row;
}

export async function downloadTemplate(cols: ImportColumn[], kind: ImportFileKind) {
  const headers = cols.map((c) => c.label);
  const sample = sampleRow(cols);

  if (kind === 'csv') {
    const escape = (v: string) => {
      if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
      return v;
    };
    const line = headers.map((h) => escape(sample[h] ?? '')).join(',');
    const csv = `${headers.map(escape).join(',')}\n${line}\n`;
    triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), 'import_template.csv');
    return;
  }

  if (kind === 'json') {
    const json = JSON.stringify([sample], null, 2);
    triggerDownload(
      new Blob([json], { type: 'application/json;charset=utf-8;' }),
      'import_template.json',
    );
    return;
  }

  const XLSX = await import('xlsx');
  const sheet = XLSX.utils.json_to_sheet([sample], { header: headers });
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Import');
  const buffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' });
  triggerDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'import_template.xlsx',
  );
}

/** Map a pasted/uploaded object (label or key headers) onto column keys */
export function normalizeRow(
  raw: Record<string, string>,
  cols: ImportColumn[],
): Record<string, string> {
  const byLabel = new Map(cols.map((c) => [c.label.trim().toLowerCase(), c.key]));
  const byKey = new Map(cols.map((c) => [c.key.trim().toLowerCase(), c.key]));
  const out = emptyRow(cols);
  Object.entries(raw || {}).forEach(([header, value]) => {
    const h = String(header || '').trim().toLowerCase();
    if (!h) return;
    const key = byKey.get(h) || byLabel.get(h);
    if (!key) return;
    out[key] = value == null ? '' : String(value);
  });
  return out;
}

export function rowHasData(row: Record<string, string>): boolean {
  return Object.values(row).some((v) => String(v || '').trim() !== '');
}
