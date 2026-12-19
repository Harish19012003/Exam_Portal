import type { ReactNode } from 'react';
import type { ColumnConfig } from '../../types';

export type ImportColumn = {
  key: string;
  label: string;
  required?: boolean;
  dataType?: string;
  /** Shown in the paste grid to keep positions aligned with the table, but never imported. */
  skip?: boolean;
  /**
   * Read-only / shared column that still accepts paste for Update/Upsert matching
   * (e.g. State · City · Vendor on Op/Guard List). Values are used to match only.
   */
  matchCapture?: boolean;
};

/** Rows shown per preview page (paste grid + upload preview). All rows still import. */
const PREVIEW_PAGE_SIZE = 100;

type TabId = 'upload' | 'paste';

export type ImportMode = 'add' | 'update' | 'upsert' | 'replace';

export type ImportProgressHandlers = {
  onProgress?: (done: number, total: number) => void;
  mode?: ImportMode;
  matchKey?: string;
};

export type ImportMatchKeyOption = { key: string; label: string };

export type ImportExistingRow = {
  id: string;
  values?: Record<string, unknown> | null;
};

export interface ImportDataModalProps {
  columns: ColumnConfig[];
  /** Keys of columns currently visible in the table. Non-importable ones among them stay in the paste grid as greyed placeholders. */
  visibleKeys?: string[];
  isDarkMode: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onImport: (
    rows: Record<string, string>[],
    handlers?: ImportProgressHandlers,
  ) => Promise<void> | void;
  /** Stable id (the table id). When set, pasted rows survive closing the dialog as a local draft. */
  draftKey?: string;
  /**
   * When set, show Add / Update / Upsert and match-key picker.
   * Update & Upsert match pasted rows to these existing records by the chosen key.
   */
  matchKeyOptions?: ImportMatchKeyOption[];
  existingRows?: ImportExistingRow[];
  /** Preferred match column (e.g. unique-row key / center code). */
  defaultMatchKey?: string;
  /**
   * When Match on is the Unique-import composite (`__unique_keys__`), join these
   * columns (e.g. state + city_name + vendor_name) for preview + paste capture.
   */
  matchCompositeKeys?: string[];
  /**
   * Show “Replace all” — remove every existing record, then import the incoming rows.
   * Off by default (destructive); enable for tables that support a full wipe + re-import.
   */
  allowReplaceAll?: boolean;
  /**
   * Active list / group / tag the import applies to (e.g. “AM”, “All users”).
   * Shown so Add / Update / Upsert / Replace all are clearly scoped.
   */
  scopeLabel?: string;
  /** Short hint under the scope chip (e.g. “Tag filter”). */
  scopeHint?: string;
  /** Extra copy for the info tip (page-specific notes). */
  scopeHelp?: ReactNode;
  /**
   * While an import is running, user can minimize: modal closes but the request continues.
   * Parent should show a floating progress chip and toast when the import promise settles.
   */
  onMinimize?: (job: { done: number; total: number; mode: ImportMode }) => void;
  /** Progress while import runs (also after minimize). */
  onImportProgress?: (done: number, total: number) => void;
}
