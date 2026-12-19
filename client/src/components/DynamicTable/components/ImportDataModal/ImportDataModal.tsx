import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  UploadCloud,
  ClipboardPaste,
  Download,
  Plus,
  Trash2,
  FileSpreadsheet,
  Loader2,
  Eraser,
  Check,
  Minimize2,
} from 'lucide-react';
import { type ColumnConfig } from '../../types';
import { type ImportFileKind } from '../../export/parseImportFile';
import {
  parseClipboardGridInWorker,
  parseImportFileInWorker,
} from '../../export/parseImportInWorker';
import { SearchableSelect } from '../../../../pages/exams/SearchableSelect';
import { InfoTip } from '../../../PageHeading';
import type {
  ImportMode,
  ImportProgressHandlers,
  ImportMatchKeyOption,
  ImportExistingRow,
} from './importTypes';
import type { ImportDataModalProps } from './importTypes';
import { getImportableColumns, getGridColumns } from './importColumnHelpers';
import {
  PREVIEW_PAGE_SIZE,
  blankPasteGrid,
  downloadTemplate,
  normalizeRow,
  clipboardRowLooksLikeHeader,
  matchImportColumnKey,
  normalizeMatchValue,
  readDraft,
  rowHasData,
  writeDraft,
  emptyRow,
  writablePasteColumnsFrom,
} from './importUtils';
import { ImportDataUploadPanel } from './ImportDataUploadPanel';
import { ImportDataPastePanel } from './ImportDataPastePanel';

export type {
  ImportColumn,
  ImportMode,
  ImportProgressHandlers,
  ImportMatchKeyOption,
  ImportExistingRow,
} from './importTypes';
export { getImportableColumns, getGridColumns } from './importColumnHelpers';

type TabId = 'upload' | 'paste';

export function ImportDataModal({
  columns,
  visibleKeys,
  isDarkMode,
  title = 'Bulk Import',
  subtitle = 'Upload CSV, Excel, or JSON — or paste table data to add multiple rows.',
  onClose,
  onImport,
  draftKey,
  matchKeyOptions,
  existingRows,
  defaultMatchKey,
  matchCompositeKeys,
  allowReplaceAll = false,
  scopeLabel,
  scopeHint,
  scopeHelp,
  onMinimize,
  onImportProgress,
}: ImportDataModalProps) {
  const importCols = useMemo(() => getImportableColumns(columns), [columns]);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  /** Match options stay available even when the key column is shared/auto (Op/Guard Unique keys). */
  const matchKeys = useMemo(() => {
    if (!Array.isArray(matchKeyOptions) || !matchKeyOptions.length) return [];
    return matchKeyOptions.filter((m) => m?.key);
  }, [matchKeyOptions]);
  /** Mode bar when Update/Upsert (match keys) and/or Replace all is available. */
  const replaceEnabled = matchKeys.length > 0 || allowReplaceAll;
  const showImportHelp = Boolean(scopeLabel) || replaceEnabled || matchKeys.length > 0;
  const [tab, setTab] = useState<TabId>('paste');
  const [importMode, setImportMode] = useState<ImportMode>('upsert');
  const [matchKey, setMatchKey] = useState(() => {
    if (defaultMatchKey && matchKeys.some((m) => m.key === defaultMatchKey)) return defaultMatchKey;
    return matchKeys[0]?.key || '';
  });
  /** Only Unique-import join columns (State · City · Vendor) — not every shared field. */
  const matchCaptureKeyList = useMemo(() => {
    const importable = new Set(importCols.map((c) => c.key));
    const fromComposite = (Array.isArray(matchCompositeKeys) ? matchCompositeKeys : [])
      .map(String)
      .filter((k) => k && !importable.has(k));
    if (fromComposite.length) return fromComposite;
    // Single Match-on key that is shared/auto (rare).
    if (matchKey && !String(matchKey).startsWith('__') && !importable.has(matchKey)) {
      return [matchKey];
    }
    return [];
  }, [importCols, matchCompositeKeys, matchKey]);
  const gridCols = useMemo(
    () => getGridColumns(columns, visibleKeys, matchCaptureKeyList),
    [columns, visibleKeys, matchCaptureKeyList],
  );
  const [draftRestored, setDraftRestored] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState('');
  const [fileKind, setFileKind] = useState<ImportFileKind | null>(null);
  const [parsing, setParsing] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [previewRows, setPreviewRows] = useState<Record<string, string>[]>([]);
  const [pasteRows, setPasteRows] = useState<Record<string, string>[]>(
    () =>
      readDraft(draftKey, importCols) ?? blankPasteGrid(importCols),
  );
  const [pastePage, setPastePage] = useState(1);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  /** Hide overlay but stay mounted so the in-flight import is not torn down. */
  const [minimized, setMinimized] = useState(false);
  const submittingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pasteTableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    submittingRef.current = submitting;
  }, [submitting]);

  useEffect(() => {
    if (!replaceEnabled) {
      setImportMode('add');
      return;
    }
    setImportMode((prev) => {
      if (prev === 'replace' && !allowReplaceAll) return matchKeys.length ? 'upsert' : 'add';
      if ((prev === 'update' || prev === 'upsert') && !matchKeys.length) {
        return allowReplaceAll ? 'replace' : 'add';
      }
      return prev;
    });
    setMatchKey((prev) => {
      if (prev && matchKeys.some((m) => m.key === prev)) return prev;
      if (defaultMatchKey && matchKeys.some((m) => m.key === defaultMatchKey)) return defaultMatchKey;
      return matchKeys[0]?.key || '';
    });
  }, [replaceEnabled, matchKeys, defaultMatchKey, allowReplaceAll]);

  useEffect(() => {
    const draft = readDraft(draftKey, importCols);
    setDraftRestored(Boolean(draft));
    setPasteRows(draft ?? blankPasteGrid(importCols));
    setPastePage(1);
    setPreviewRows([]);
    setFileName('');
    setFileKind(null);
    setError('');
  }, [importCols, draftKey]);

  // Keep the paste grid as a draft so closing the dialog doesn't lose it.
  useEffect(() => {
    const t = window.setTimeout(() => writeDraft(draftKey, pasteRows), 300);
    return () => window.clearTimeout(t);
  }, [draftKey, pasteRows]);

  const clearPasteRows = () => {
    setPasteRows(blankPasteGrid(importCols));
    setPastePage(1);
    setDraftRestored(false);
    setError('');
    writeDraft(draftKey, []);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Never dismiss mid-import (same rule as backdrop / Cancel).
      if (e.key === 'Escape' && !submittingRef.current) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const applyFile = useCallback(
    async (file: File) => {
      setError('');
      setParsing(true);
      try {
        const { kind, rows } = await parseImportFileInWorker(
          file,
          importCols.map((c) => ({ key: c.key, label: c.label })),
        );
        if (!rows.length) {
          setError(
            `No data rows matched importable columns in the ${kind.toUpperCase()} file.`,
          );
          setPreviewRows([]);
          setFileName('');
          setFileKind(null);
          return;
        }
        setFileName(file.name);
        setFileKind(kind);
        setPreviewRows(rows);
      } catch (err) {
        setPreviewRows([]);
        setFileName('');
        setFileKind(null);
        setError(err instanceof Error ? err.message : 'Could not read file');
      } finally {
        setParsing(false);
      }
    },
    [importCols],
  );

  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await applyFile(file);
  };

  /**
   * Paste Table Data (not Upload File):
   * - Data-only: map clipboard cells onto writable columns only (skip Max All Day /
   *   formula placeholders) so TAB/FPS/shifts stay aligned with Excel sheets that
   *   omit those calculated columns.
   * - If the first clipboard row is clearly headers, map by column name instead.
   */
  const handlePasteOnGrid = (
    e: ClipboardEvent,
    startRow = 0,
    startColKey?: string,
  ) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text || (!text.includes('\t') && !text.includes('\n'))) return;
    e.preventDefault();
    e.stopPropagation();
    setError('');
    setPasting(true);

    const startRowIdx = Math.max(0, startRow);
    const colsSnapshot = gridCols;
    const writableFromStart = writablePasteColumnsFrom(colsSnapshot, startColKey);

    void (async () => {
      try {
        const grid = await parseClipboardGridInWorker(text);
        if (!grid.length) {
          setError('Nothing to paste — copy cells from Excel/Sheets and try again.');
          return;
        }

        const first = grid[0].map((c) => String(c ?? '').trim());
        const looksLikeHeader = clipboardRowLooksLikeHeader(first, colsSnapshot);
        let dataLines = grid;
        let headerMap: (string | null)[] | null = null;

        if (looksLikeHeader) {
          dataLines = grid.slice(1);
          headerMap = first.map((h) => matchImportColumnKey(h, colsSnapshot));
        }

        dataLines = dataLines.filter((cells) =>
          (cells || []).some((c) => String(c ?? '').trim() !== ''),
        );
        if (!dataLines.length) {
          setError('Nothing to paste — copy data rows and try again.');
          return;
        }

        const startColIdx = Math.max(
          0,
          startColKey ? colsSnapshot.findIndex((c) => c.key === startColKey) : 0,
        );
        const slotFromStart = colsSnapshot.slice(startColIdx);
        const sampleWidth = dataLines.reduce(
          (max, cells) => Math.max(max, (cells || []).length),
          0,
        );
        // Full-table copies (including Max All Day) match grid width → keep slot alignment.
        // Sheets that omit formula columns match writable width → skip those placeholders.
        const slotDelta = Math.abs(sampleWidth - slotFromStart.length);
        const writableDelta = Math.abs(sampleWidth - writableFromStart.length);
        const alignWritableOnly =
          !headerMap &&
          writableFromStart.length > 0 &&
          writableDelta <= slotDelta;

        const pasteableFromStart = slotFromStart.filter((c) => c && (!c.skip || c.matchCapture));
        const canWrite = headerMap
          ? headerMap.some(Boolean)
          : alignWritableOnly
            ? pasteableFromStart.length > 0
            : pasteableFromStart.length > 0;
        if (!canWrite) {
          setError('Nothing to paste — click a writable starting cell (e.g. Center Code).');
          return;
        }

        setPasteRows((prev) => {
          const next = prev.map((r) => ({ ...r }));

          dataLines.forEach((cells, ri) => {
            const rowIdx = startRowIdx + ri;
            while (next.length <= rowIdx) next.push(emptyRow(colsSnapshot));
            const row = { ...next[rowIdx] };

            if (headerMap) {
              headerMap.forEach((key, i) => {
                if (!key) return;
                row[key] = cells[i] ?? '';
              });
            } else if (alignWritableOnly) {
              // Editable + match-capture (shared Unique keys) — skip pure formula placeholders.
              pasteableFromStart.forEach((col, ci) => {
                if (ci >= cells.length) return;
                row[col.key] = cells[ci] ?? '';
              });
            } else {
              // Full grid slots: formula placeholders consume a column; match-capture still stores.
              cells.forEach((val, ci) => {
                const col = slotFromStart[ci];
                if (!col) return;
                if (col.skip && !col.matchCapture) return;
                row[col.key] = val ?? '';
              });
            }

            next[rowIdx] = row;
          });

          return next;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not parse pasted data');
      } finally {
        setPasting(false);
      }
    })();
  };

  const updatePasteCell = (rowIndex: number, key: string, value: string) => {
    setPasteRows((prev) =>
      prev.map((row, i) => (i === rowIndex ? { ...row, [key]: value } : row)),
    );
  };

  const addPasteRow = () => {
    setPasteRows((prev) => [...prev, emptyRow(importCols)]);
    setPastePage(Math.max(1, Math.ceil((pasteRows.length + 1) / PREVIEW_PAGE_SIZE)));
  };

  const removePasteRow = (index: number) => {
    setPasteRows((prev) => {
      if (prev.length <= 1) return [emptyRow(importCols)];
      return prev.filter((_, i) => i !== index);
    });
  };

  const activeRows = tab === 'upload' ? previewRows : pasteRows.filter(rowHasData);
  const pastePageCount = Math.max(1, Math.ceil(pasteRows.length / PREVIEW_PAGE_SIZE));
  const safePastePage = Math.min(pastePage, pastePageCount);
  const pastePageOffset = (safePastePage - 1) * PREVIEW_PAGE_SIZE;
  const visiblePasteRows = useMemo(
    () => pasteRows.slice(pastePageOffset, pastePageOffset + PREVIEW_PAGE_SIZE),
    [pasteRows, pastePageOffset],
  );

  useEffect(() => {
    if (pastePage !== safePastePage) setPastePage(safePastePage);
  }, [pastePage, safePastePage]);
  const requiredMissing = useMemo(() => {
    const req = importCols.filter((c) => c.required);
    if (!req.length || !activeRows.length) return 0;
    return activeRows.filter((row) =>
      req.some((c) => !String(row[c.key] || '').trim()),
    ).length;
  }, [activeRows, importCols]);

  const compositeKeys = useMemo(
    () =>
      (Array.isArray(matchCompositeKeys) ? matchCompositeKeys : []).map(String).filter(Boolean),
    [matchCompositeKeys],
  );
  const isCompositeMatch = Boolean(matchKey) && String(matchKey).startsWith('__');

  const rowMatchToken = (row: Record<string, unknown> | null | undefined) => {
    if (!row) return '';
    if (isCompositeMatch && compositeKeys.length) {
      const parts = compositeKeys.map((k) => normalizeMatchValue(row[k]));
      // Empty Vendor (etc.) is still a valid Unique part — only reject all-blank.
      if (!parts.some(Boolean)) return '';
      return parts.join('\0');
    }
    return normalizeMatchValue(row[matchKey]);
  };

  const existingLookup = useMemo(() => {
    const map = new Map<string, string>();
    if (!matchKey || !Array.isArray(existingRows)) return map;
    existingRows.forEach((r) => {
      const bag = r?.values && typeof r.values === 'object' ? r.values : {};
      let v = '';
      if (isCompositeMatch && compositeKeys.length) {
        const parts = compositeKeys.map((k) => normalizeMatchValue(bag[k]));
        if (!parts.some(Boolean)) return;
        v = parts.join('\0');
      } else {
        v = normalizeMatchValue(bag[matchKey]);
      }
      if (!v || map.has(v)) return;
      map.set(v, String(r.id));
    });
    return map;
  }, [existingRows, matchKey, isCompositeMatch, compositeKeys]);

  const matchPreview = useMemo(() => {
    if (!replaceEnabled || importMode === 'add' || importMode === 'replace' || !matchKey) {
      return { update: 0, create: 0, unmatched: 0, blankKey: 0 };
    }
    let update = 0;
    let create = 0;
    let unmatched = 0;
    let blankKey = 0;
    activeRows.forEach((row) => {
      const v = rowMatchToken(row);
      // Composite: blank Vendor is OK if State/City (or any Unique part) is filled.
      if (!v) {
        blankKey += 1;
        return;
      }
      if (existingLookup.has(v)) update += 1;
      else if (importMode === 'upsert') create += 1;
      else unmatched += 1;
    });
    return { update, create, unmatched, blankKey };
  }, [
    replaceEnabled,
    importMode,
    matchKey,
    activeRows,
    existingLookup,
    isCompositeMatch,
    compositeKeys,
  ]);

  const needsMatchKey = importMode === 'update' || importMode === 'upsert';

  const handleSubmit = async () => {
    setError('');
    setImportProgress(null);
    if (!importCols.length) {
      setError('No importable columns configured.');
      return;
    }
    if (!activeRows.length) {
      setError(
        tab === 'upload'
          ? 'Upload a CSV, Excel, or JSON file before importing.'
          : 'Paste or type at least one row before importing.',
      );
      return;
    }
    if (requiredMissing > 0) {
      setError(
        `${requiredMissing} row${requiredMissing === 1 ? '' : 's'} missing required fields.`,
      );
      return;
    }
    if (replaceEnabled && needsMatchKey) {
      if (!matchKey) {
        setError('Choose a column to match existing records.');
        return;
      }
      if (importMode === 'update' && matchPreview.update === 0) {
        const matchLabel = matchKeys.find((m) => m.key === matchKey)?.label || matchKey;
        setError(
          matchPreview.blankKey
            ? `No matching rows. ${matchPreview.blankKey} pasted row${matchPreview.blankKey === 1 ? '' : 's'} have no “${matchLabel}” values to match on.`
            : matchPreview.unmatched
              ? `No pasted rows match existing records on “${matchLabel}”. Blank Vendor only matches groups that also have blank Vendor.`
              : 'No pasted rows match existing records for the selected key.',
        );
        return;
      }
    }
    if (replaceEnabled && importMode === 'replace' && !activeRows.length) {
      setError('Add incoming rows before replacing existing records.');
      return;
    }

    // Emit rows keyed by label so ExamsPage mapping (label/key) still works.
    // Include match-capture columns (shared Unique keys) so Upsert can join on them.
    const payload = activeRows.map((row) => {
      const out: Record<string, string> = {};
      importCols.forEach((c) => {
        out[c.label] = row[c.key] ?? '';
        out[c.key] = row[c.key] ?? '';
      });
      matchCaptureKeyList.forEach((key) => {
        const col = gridCols.find((c) => c.key === key);
        const label = col?.label || key;
        out[label] = row[key] ?? '';
        out[key] = row[key] ?? '';
      });
      return out;
    });

    setSubmitting(true);
    setImportProgress({ done: 0, total: payload.length });
    onImportProgress?.(0, payload.length);
    const mode = replaceEnabled ? importMode : 'add';
    try {
      await onImport(payload, {
        onProgress: (done, total) => {
          const t = total || payload.length;
          if (mountedRef.current) setImportProgress({ done, total: t });
          onImportProgress?.(done, t);
        },
        mode,
        matchKey: replaceEnabled && needsMatchKey ? matchKey : undefined,
      });
      if (tab === 'paste') writeDraft(draftKey, []);
      if (mountedRef.current) onClose();
    } catch (err) {
      // Parent onImport / toast should also report failures when minimized.
      if (mountedRef.current) {
        setMinimized(false); // bring the dialog back so the error is visible
        setError(err instanceof Error ? err.message : 'Import failed');
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
        setImportProgress(null);
      }
    }
  };

  const requestClose = () => {
    if (submitting) return; // never abort an in-flight import by dismissing
    onClose();
  };

  const handleMinimize = () => {
    if (!submitting || !onMinimize) return;
    setMinimized(true);
    onMinimize({
      done: importProgress?.done || 0,
      total: importProgress?.total || activeRows.length,
      mode: replaceEnabled ? importMode : 'add',
    });
  };

  const bg = isDarkMode ? 'bg-[#0f1c18] text-gray-100' : 'bg-white text-gray-900';
  const border = isDarkMode ? 'border-gray-700' : 'border-gray-200';
  const muted = isDarkMode ? 'text-gray-400' : 'text-gray-500';
  const surface = isDarkMode ? 'bg-[#152622]' : 'bg-gray-50';

  if (!importCols.length) {
    return createPortal(
      <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/40">
        <div className={`w-full max-w-md rounded-2xl border shadow-2xl p-6 ${bg} ${border}`}>
          <p className="text-sm font-semibold mb-2">Nothing to import</p>
          <p className={`text-sm ${muted} mb-4`}>
            Configure editable fields first, then try again.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-xl bg-[#13C296] text-white font-semibold"
          >
            Close
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  // Stay mounted while minimized so await onImport keeps running; parent shows the chip.
  if (minimized) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-6 bg-black/45"
      onClick={requestClose}
      role="presentation"
    >
      <div
        className={`w-full max-w-[920px] max-h-[90vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden ${bg} ${border}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-busy={submitting || undefined}
      >
        {/* Header */}
        <div className={`flex flex-wrap items-start gap-x-3 gap-y-3 px-5 py-4 border-b sm:flex-nowrap sm:items-center ${border}`}>
          <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
            <div className="w-10 h-10 rounded-xl bg-[#13C296]/15 text-[#13C296] flex items-center justify-center flex-shrink-0">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="text-[16px] font-bold tracking-tight whitespace-nowrap">{title}</h2>
              <InfoTip title="How bulk import works" label="How bulk import works">
                {subtitle ? <p>{subtitle}</p> : null}
                {scopeLabel ? (
                  <p>
                    You are importing in <strong>{scopeLabel}</strong>
                    {scopeHint ? ` (${scopeHint})` : ''}. Add, Update, Upsert, and Replace all
                    only apply to this list — not the whole portal.
                  </p>
                ) : null}
                {showImportHelp ? (
                  <>
                    <p>Choose a mode:</p>
                    <ul>
                      <li>
                        <strong>Add new</strong> — create rows only; existing records are left alone.
                      </li>
                      {matchKeys.length > 0 ? (
                        <>
                          <li>
                            <strong>Update matching</strong> — overwrite rows that match on the
                            selected key; unmatched incoming rows are skipped.
                          </li>
                          <li>
                            <strong>Upsert</strong> — update matches, and add rows that do not match
                            yet.
                          </li>
                        </>
                      ) : null}
                      {allowReplaceAll ? (
                        <li>
                          <strong>Replace all</strong> — remove existing rows
                          {scopeLabel ? ` in “${scopeLabel}”` : ''}
                          , then import the incoming rows. Protected accounts (if any) are kept.
                        </li>
                      ) : null}
                    </ul>
                  </>
                ) : null}
                {scopeHelp ? <p>{scopeHelp}</p> : null}
              </InfoTip>
              {scopeLabel ? (
                <span
                  className={`inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                    isDarkMode ? 'bg-[#13C296]/15 text-[#5eead4]' : 'bg-[#13C296]/12 text-[#0f766e]'
                  }`}
                >
                  <span className={`font-medium shrink-0 ${muted}`}>Importing in</span>
                  <span className="truncate">{scopeLabel}</span>
                  {scopeHint ? (
                    <span className={`font-medium shrink-0 opacity-80 ${muted}`}>· {scopeHint}</span>
                  ) : null}
                </span>
              ) : null}
            </div>
          </div>
          {/* Tabs live in the header: wrap under the title on narrow screens */}
          <div
            role="tablist"
            aria-label="Import method"
            className={`order-last flex w-full gap-0.5 rounded-xl p-1 sm:order-none sm:w-auto sm:flex-shrink-0 ${surface}`}
          >
            {([
              { id: 'upload', label: 'Upload File', Icon: UploadCloud },
              { id: 'paste', label: 'Paste Table Data', Icon: ClipboardPaste },
            ] as const).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-[13px] font-semibold transition-colors sm:min-h-[36px] sm:flex-none
                  ${tab === id
                    ? 'bg-[#13C296] text-white shadow-[0_1px_3px_rgba(19,194,150,0.35)]'
                    : `${muted} ${isDarkMode ? 'hover:bg-white/5 hover:text-gray-100' : 'hover:bg-black/[0.04] hover:text-gray-800'}`
                  }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
          {submitting && onMinimize ? (
            <button
              type="button"
              onClick={handleMinimize}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold sm:min-h-[36px]
                ${isDarkMode ? 'text-gray-200 hover:bg-white/10' : 'text-gray-600 hover:bg-gray-100'}`}
              title="Keep importing in the background"
              aria-label="Minimize and continue import in background"
            >
              <Minimize2 className="h-4 w-4" />
              <span className="hidden sm:inline">Minimize</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={requestClose}
              disabled={submitting}
              className={`p-2 rounded-lg min-w-[44px] min-h-[44px] flex items-center justify-center disabled:cursor-not-allowed disabled:opacity-40 ${isDarkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-gray-100 text-gray-500'}`}
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {replaceEnabled && (
            <div className={`rounded-xl border px-2.5 py-2 space-y-1.5 ${border} ${surface}`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Import mode">
                {(
                  [
                    { id: 'add' as const, label: 'Add new', hint: 'Create rows only', show: true },
                    {
                      id: 'update' as const,
                      label: 'Update matching',
                      hint: 'Overwrite existing by key',
                      show: matchKeys.length > 0,
                    },
                    {
                      id: 'upsert' as const,
                      label: 'Upsert',
                      hint: 'Update if found, else add',
                      show: matchKeys.length > 0,
                    },
                    {
                      id: 'replace' as const,
                      label: 'Replace all',
                      hint: 'Remove all existing, then import incoming rows',
                      show: allowReplaceAll,
                    },
                  ] as const
                )
                  .filter((m) => m.show)
                  .map(({ id, label, hint }) => (
                  <button
                    key={id}
                    type="button"
                    title={hint}
                    aria-pressed={importMode === id}
                    disabled={submitting}
                    onClick={() => setImportMode(id)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-[12px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50
                      ${importMode === id
                        ? id === 'replace'
                          ? 'bg-rose-500 text-white shadow-[0_1px_3px_rgba(244,63,94,0.35)]'
                          : 'bg-[#13C296] text-white shadow-[0_1px_3px_rgba(19,194,150,0.35)]'
                        : isDarkMode
                          ? 'bg-white/5 text-gray-300 hover:bg-white/10'
                          : 'bg-white text-gray-700 border border-gray-200 hover:border-[#13C296]/50'
                      }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {needsMatchKey && (
                <div className="flex items-center gap-2 flex-1 min-w-[200px] sm:max-w-[320px] sm:ml-auto">
                  <span className={`text-[12px] font-semibold whitespace-nowrap ${muted}`}>
                    Match on
                  </span>
                  <div className="flex-1 min-w-0">
                    <SearchableSelect
                      id="import-match-key"
                      ariaLabel="Match on"
                      value={matchKey}
                      options={matchKeys.map((m) => ({ value: m.key, label: m.label }))}
                      portal
                      searchThreshold={6}
                      placeholder="Select column…"
                      onChange={(key) => setMatchKey(String(key || ''))}
                    />
                  </div>
                </div>
              )}
              </div>
              {importMode === 'replace' && activeRows.length > 0 && (
                <p className={`text-[12px] font-medium ${muted}`}>
                  Preview:{' '}
                  <span className={isDarkMode ? 'text-rose-300' : 'text-rose-600'}>
                    {scopeLabel
                      ? `remove all in “${scopeLabel}”`
                      : 'remove all existing'}
                  </span>
                  {' · '}
                  <span className={isDarkMode ? 'text-emerald-300' : 'text-emerald-700'}>
                    import {activeRows.length} incoming
                  </span>
                </p>
              )}
              {needsMatchKey && activeRows.length > 0 && (
                <p className={`text-[12px] font-medium ${muted}`}>
                  Preview
                  {existingLookup.size === 0 ? ' (no loaded rows to match yet)' : ''}
                  :{' '}
                  <span className={isDarkMode ? 'text-sky-300' : 'text-sky-700'}>
                    {matchPreview.update} update
                  </span>
                  {importMode === 'upsert' && (
                    <>
                      {' · '}
                      <span className={isDarkMode ? 'text-emerald-300' : 'text-emerald-700'}>
                        {matchPreview.create} new
                      </span>
                    </>
                  )}
                  {importMode === 'update' && matchPreview.unmatched > 0 && (
                    <>
                      {' · '}
                      <span className={isDarkMode ? 'text-amber-300' : 'text-amber-700'}>
                        {matchPreview.unmatched} unmatched (skipped)
                      </span>
                    </>
                  )}
                  {matchPreview.blankKey > 0 && (
                    <>
                      {' · '}
                      <span className={isDarkMode ? 'text-rose-300' : 'text-rose-600'}>
                        {matchPreview.blankKey} missing key
                      </span>
                    </>
                  )}
                  <span className="opacity-70">
                    {' '}
                    — only pasted columns are written; other fields stay as-is.
                  </span>
                </p>
              )}
            </div>
          )}

          {tab === 'upload' && (
            <ImportDataUploadPanel
              importCols={importCols}
              isDarkMode={isDarkMode}
              border={border}
              muted={muted}
              dragActive={dragActive}
              setDragActive={setDragActive}
              onDrop={onDrop}
              parsing={parsing}
              fileInputRef={fileInputRef}
              applyFile={applyFile}
              fileName={fileName}
              fileKind={fileKind}
              previewRows={previewRows}
              downloadTemplate={downloadTemplate}
            />
          )}
          {tab === 'paste' && (
            <ImportDataPastePanel
              isDarkMode={isDarkMode}
              border={border}
              muted={muted}
              draftRestored={draftRestored}
              pasting={pasting}
              pasteRows={pasteRows}
              clearPasteRows={clearPasteRows}
              addPasteRow={addPasteRow}
              pasteTableRef={pasteTableRef}
              handlePasteOnGrid={handlePasteOnGrid}
              gridCols={gridCols}
              pastePageOffset={pastePageOffset}
              visiblePasteRows={visiblePasteRows}
              updatePasteCell={updatePasteCell}
              removePasteRow={removePasteRow}
              pastePageCount={pastePageCount}
              safePastePage={safePastePage}
              pastePage={pastePage}
              setPastePage={setPastePage}
            />
          )}

          {error && (
            <div
              className={`rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-sm font-medium ${
                isDarkMode ? 'text-rose-300' : 'text-rose-600'
              }`}
            >
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t sm:px-5 ${border}`}>
          <div className={`flex items-center gap-2 text-[11px] ${muted}`}>
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>
              {importCols.length} column{importCols.length === 1 ? '' : 's'}
              {activeRows.length > 0 ? ` · ${activeRows.length} row${activeRows.length === 1 ? '' : 's'} ready` : ''}
            </span>
            {importCols.some((c) => c.required) && (
              <span
                className={`ml-2 inline-flex items-center rounded-full bg-rose-500/15 px-2 py-0.5 font-bold ${
                  isDarkMode ? 'text-rose-300' : 'text-rose-600'
                }`}
              >
                * Required fields
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            {submitting && onMinimize ? (
              <button
                type="button"
                onClick={handleMinimize}
                className={`flex-1 sm:flex-none min-h-[44px] px-4 rounded-lg border text-sm font-semibold sm:min-h-[34px] inline-flex items-center justify-center gap-1.5
                  ${isDarkMode ? 'border-gray-600 text-gray-200 hover:bg-white/5' : 'border-gray-200 text-gray-700 hover:bg-gray-50'}`}
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Minimize
              </button>
            ) : (
              <button
                type="button"
                onClick={requestClose}
                disabled={submitting}
                className={`flex-1 sm:flex-none min-h-[44px] px-4 rounded-lg border text-sm font-semibold sm:min-h-[34px] disabled:cursor-not-allowed disabled:opacity-40
                  ${isDarkMode ? 'border-gray-600 text-gray-200 hover:bg-white/5' : 'border-gray-200 text-gray-700 hover:bg-gray-50'}`}
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              disabled={submitting || !activeRows.length}
              onClick={() => void handleSubmit()}
              className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-lg bg-[#13C296] text-white text-sm font-bold hover:bg-[#10a87f] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 sm:min-h-[34px]"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {importProgress && importProgress.total > 0
                    ? `Importing ${importProgress.done.toLocaleString()} / ${importProgress.total.toLocaleString()}…`
                    : 'Importing…'}
                </>
              ) : importMode === 'update' ? (
                `Update ${matchPreview.update || ''}`.trim()
              ) : importMode === 'upsert' ? (
                `Upsert ${activeRows.length || ''}`.trim()
              ) : importMode === 'replace' ? (
                `Replace with ${activeRows.length || ''}`.trim()
              ) : (
                `Import ${activeRows.length || ''}`.trim()
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
