import type { ClipboardEvent, RefObject } from 'react';
import { Check, ClipboardPaste, Eraser, Loader2, Plus, Trash2 } from 'lucide-react';
import type { ImportColumn } from './importTypes';
import { PREVIEW_PAGE_SIZE, rowHasData } from './importUtils';
import { ImportPreviewPager } from './ImportPreview';

export type ImportDataPastePanelProps = {
  isDarkMode: boolean;
  border: string;
  muted: string;
  draftRestored: boolean;
  pasting: boolean;
  pasteRows: Record<string, string>[];
  clearPasteRows: () => void;
  addPasteRow: () => void;
  pasteTableRef: RefObject<HTMLDivElement | null>;
  handlePasteOnGrid: (e: ClipboardEvent, startRow?: number, startColKey?: string) => void;
  gridCols: ImportColumn[];
  pastePageOffset: number;
  visiblePasteRows: Record<string, string>[];
  updatePasteCell: (rowIndex: number, key: string, value: string) => void;
  removePasteRow: (index: number) => void;
  pastePageCount: number;
  safePastePage: number;
  pastePage: number;
  setPastePage: (p: number) => void;
};

export function ImportDataPastePanel(props: ImportDataPastePanelProps) {
  const {
    isDarkMode,
    border,
    muted,
    draftRestored,
    pasting,
    pasteRows,
    clearPasteRows,
    addPasteRow,
    pasteTableRef,
    handlePasteOnGrid,
    gridCols,
    pastePageOffset,
    visiblePasteRows,
    updatePasteCell,
    removePasteRow,
    pastePageCount,
    safePastePage,
    pastePage,
    setPastePage,
  } = props;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex min-w-0 flex-1 basis-[240px] flex-wrap items-center gap-x-2.5 gap-y-1">
                  <p className={`flex items-center gap-1.5 text-[12.5px] ${muted}`}>
                    <ClipboardPaste className="h-4 w-4 flex-shrink-0 text-[#13C296]" />
                    <span>
                      Paste Table Data: prefer a header row. Without headers, paste aligns to editable columns (Max All Day / formulas skipped unless your copy includes them). Click Center Code, then{' '}
                      <kbd className={`rounded border px-1 py-px font-sans text-[10.5px] font-semibold ${border}`}>⌘/Ctrl</kbd>
                      {' + '}
                      <kbd className={`rounded border px-1 py-px font-sans text-[10.5px] font-semibold ${border}`}>V</kbd>
                    </span>
                  </p>
                  {draftRestored && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#13C296]/15 px-2 py-0.5 text-[11px] font-semibold text-[#0f9f7a]">
                      <Check className="h-3 w-3" />
                      Draft restored
                    </span>
                  )}
                </div>

                <div className="flex flex-shrink-0 items-center gap-1.5">
                  <span className={`px-1.5 text-[12px] font-semibold tabular-nums ${muted}`} aria-live="polite">
                    {pasting
                      ? 'Parsing…'
                      : `${pasteRows.filter(rowHasData).length} row${pasteRows.filter(rowHasData).length === 1 ? '' : 's'}`}
                  </span>
                  <button
                    type="button"
                    onClick={clearPasteRows}
                    disabled={!pasteRows.some(rowHasData)}
                    title="Clear all pasted rows"
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors sm:min-h-[34px] disabled:cursor-not-allowed disabled:opacity-40
                      ${isDarkMode ? 'text-gray-300 hover:bg-rose-500/15 hover:text-rose-300' : 'text-gray-600 hover:bg-rose-50 hover:text-rose-600'}`}
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={addPasteRow}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#13C296]/15 px-3 text-xs font-bold text-[#0f9f7a] transition-colors hover:bg-[#13C296]/25 sm:min-h-[34px]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add row
                  </button>
                </div>
              </div>

              <div
                ref={pasteTableRef}
                onPaste={(e) => {
                  // Cell inputs handle paste with their own row/col; this is the fallback
                  // when the table wrapper itself is focused.
                  if ((e.target as HTMLElement).tagName === 'INPUT') return;
                  handlePasteOnGrid(e, pastePageOffset, gridCols[0]?.key);
                }}
                className={`import-grid-scroll rounded-xl border overflow-auto max-h-[min(420px,50vh)] relative ${border}`}
                tabIndex={0}
              >
                {pasting && (
                  <div className={`absolute inset-0 z-[3] flex items-center justify-center ${isDarkMode ? 'bg-[#0f1c18]/70' : 'bg-white/70'}`}>
                    <span className={`inline-flex items-center gap-2 text-sm font-semibold ${muted}`}>
                      <Loader2 className="h-4 w-4 animate-spin text-[#13C296]" />
                      Parsing paste in background…
                    </span>
                  </div>
                )}
                <table className="w-full text-left border-collapse min-w-[640px]">
                  <thead className={isDarkMode ? 'bg-[#1a2e28]' : 'bg-[#eefaf5]'}>
                    <tr>
                      <th
                        className={`sticky top-0 z-[1] px-2 py-2.5 text-[10px] font-bold uppercase tracking-wide border-b w-12 ${border}
                          ${isDarkMode ? 'bg-[#1a2e28] text-gray-400' : 'bg-[#eefaf5] text-gray-500'}`}
                      >
                        #
                      </th>
                      {gridCols.map((c) => (
                        <th
                          key={c.key}
                          title={
                            c.matchCapture
                              ? 'Used only to find the existing group (State · City · Vendor) — not saved as Op/Guard data'
                              : c.skip
                                ? 'Calculated / read-only in the table — not imported'
                                : undefined
                          }
                          className={`sticky top-0 z-[1] px-3 py-2.5 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap border-b ${border}
                            ${c.matchCapture
                              ? (isDarkMode ? 'bg-[#1a2e28] text-sky-300' : 'bg-[#eefaf5] text-sky-700')
                              : c.skip
                              ? (isDarkMode ? 'bg-[#1a2e28] text-gray-500' : 'bg-[#eefaf5] text-gray-400')
                              : (isDarkMode ? 'bg-[#1a2e28] text-[#13C296]' : 'bg-[#eefaf5] text-[#0f766e]')}`}
                        >
                          {c.label}
                          {c.matchCapture ? (
                            <span className="ml-1 normal-case font-medium opacity-80">(match)</span>
                          ) : c.skip ? (
                            <span className="ml-1 normal-case font-medium opacity-80">(auto)</span>
                          ) : null}
                          {c.required && <span className="text-rose-500 ml-0.5">*</span>}
                        </th>
                      ))}
                      <th
                        className={`sticky top-0 right-0 z-[2] px-2 py-2.5 text-[10px] font-bold uppercase tracking-wide border-b w-14 ${border}
                          ${isDarkMode ? 'bg-[#1a2e28] text-gray-400' : 'bg-[#eefaf5] text-gray-500'}`}
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiblePasteRows.map((row, localIdx) => {
                      const ri = pastePageOffset + localIdx;
                      return (
                      <tr key={ri} className={isDarkMode ? 'hover:bg-white/[0.03]' : 'hover:bg-gray-50/80'}>
                        <td className={`px-2 py-1 border-b text-[11px] tabular-nums ${border} ${muted}`}>
                          {ri + 1}
                        </td>
                        {gridCols.map((c) =>
                          c.skip && !c.matchCapture ? (
                          <td
                            key={c.key}
                            className={`px-3 py-1 border-b text-[13px] select-none ${border} ${muted}
                              ${isDarkMode ? 'bg-white/[0.02]' : 'bg-gray-50'}`}
                            title="Calculated / read-only in the table — not imported"
                          >
                            <span className="inline-block min-w-[100px]">—</span>
                          </td>
                        ) : (
                          <td key={c.key} className={`px-1.5 py-1 border-b ${border}
                            ${c.matchCapture ? (isDarkMode ? 'bg-sky-500/5' : 'bg-sky-50/80') : ''}`}>
                            <input
                              value={row[c.key] ?? ''}
                              onChange={(e) => updatePasteCell(ri, c.key, e.target.value)}
                              onPaste={(e) => handlePasteOnGrid(e, ri, c.key)}
                              className={`w-full min-w-[100px] px-2 py-2 text-[13px] rounded-lg border-0 outline-none bg-transparent
                                focus:ring-2 focus:ring-[#13C296]/35 ${isDarkMode ? 'text-gray-100' : 'text-gray-800'}`}
                              placeholder={c.matchCapture ? `${c.label} (to match)` : c.label}
                              aria-label={`${c.label} row ${ri + 1}`}
                              title={
                                c.matchCapture
                                  ? 'Paste State / City / Vendor here to match the group — values are not saved on Op/Guard'
                                  : undefined
                              }
                            />
                          </td>
                        ))}
                        <td
                          className={`sticky right-0 px-1 py-1 border-b text-center ${border}
                            ${isDarkMode ? 'bg-[#0f1c18]' : 'bg-white'}`}
                        >
                          <button
                            type="button"
                            onClick={() => removePasteRow(ri)}
                            className={`p-2 rounded-lg min-w-[40px] min-h-[40px] inline-flex items-center justify-center
                              ${isDarkMode ? 'text-gray-500 hover:text-rose-400 hover:bg-rose-500/10' : 'text-gray-400 hover:text-rose-500 hover:bg-rose-50'}`}
                            aria-label={`Remove row ${ri + 1}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

      {pastePageCount > 1 && (
        <ImportPreviewPager
          page={safePastePage}
          pageCount={pastePageCount}
          pageSize={PREVIEW_PAGE_SIZE}
          totalRows={pasteRows.length}
          isDarkMode={isDarkMode}
          muted={muted}
          border={border}
          onPageChange={setPastePage}
        />
      )}
    </>
  );
}
