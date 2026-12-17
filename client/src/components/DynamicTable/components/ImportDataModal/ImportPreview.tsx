import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ImportColumn } from './importTypes';
import type { ImportFileKind } from '../../export/parseImportFile';
import { PREVIEW_PAGE_SIZE } from './importUtils';

export function ImportPreviewPager({
  page,
  pageCount,
  pageSize,
  totalRows,
  isDarkMode,
  muted,
  onPageChange,
}: {
  page: number;
  pageCount: number;
  pageSize: number;
  totalRows: number;
  isDarkMode: boolean;
  muted: string;
  border?: string;
  onPageChange: (page: number) => void;
}) {
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalRows);
  const btn = `inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[36px] sm:min-w-[36px] ${
    isDarkMode
      ? 'border-gray-600 text-gray-200 hover:bg-white/5'
      : 'border-gray-200 text-gray-700 hover:bg-gray-50'
  }`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className={`text-[12px] font-medium tabular-nums ${muted}`}>
        Rows {from.toLocaleString()}–{to.toLocaleString()} of {totalRows.toLocaleString()}
        <span className="mx-1.5 opacity-50">·</span>
        Page {page} of {pageCount}
        <span className="mx-1.5 opacity-50">·</span>
        {pageSize}/page
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className={btn}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          className={btn}
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function PreviewTable({
  cols,
  rows,
  isDarkMode,
  border,
  muted,
  fileKind,
}: {
  cols: ImportColumn[];
  rows: Record<string, string>[];
  isDarkMode: boolean;
  border: string;
  muted: string;
  fileKind?: ImportFileKind | null;
}) {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / PREVIEW_PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const offset = (safePage - 1) * PREVIEW_PAGE_SIZE;
  const shown = rows.slice(offset, offset + PREVIEW_PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [rows]);

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={`text-[13px] font-bold ${isDarkMode ? 'text-gray-100' : 'text-gray-800'}`}>
          Data preview
          <span className={`ml-2 text-[12px] font-medium ${muted}`}>
            {rows.length.toLocaleString()} row{rows.length === 1 ? '' : 's'}
            {fileKind ? ` · ${fileKind.toUpperCase()}` : ''}
          </span>
        </p>
      </div>
      <div className={`import-grid-scroll rounded-xl border overflow-auto max-h-[min(320px,40vh)] ${border}`}>
        <table className="w-full text-left border-collapse min-w-[480px]">
          <thead className={isDarkMode ? 'bg-[#1a2e28]' : 'bg-[#eefaf5]'}>
            <tr>
              <th
                className={`sticky top-0 z-[1] px-3 py-2.5 text-[10px] font-bold uppercase tracking-wide ${
                  isDarkMode ? 'bg-[#1a2e28] text-gray-400' : 'bg-[#eefaf5] text-gray-500'
                }`}
              >
                #
              </th>
              {cols.map((c) => (
                <th
                  key={c.key}
                  className={`sticky top-0 z-[1] px-3 py-2.5 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap border-b ${border}
                    ${isDarkMode ? 'bg-[#1a2e28] text-[#13C296]' : 'bg-[#eefaf5] text-[#0f766e]'}`}
                >
                  {c.label}
                  {c.required && <span className="text-rose-500 ml-0.5">*</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, i) => {
              const abs = offset + i;
              return (
              <tr
                key={abs}
                className={`border-t ${border} ${isDarkMode ? 'hover:bg-white/[0.03]' : 'hover:bg-gray-50/80'}`}
              >
                <td className={`px-3 py-2 text-[11px] tabular-nums ${muted}`}>{abs + 1}</td>
                {cols.map((c) => (
                  <td
                    key={c.key}
                    className="px-3 py-2 text-[12px] whitespace-nowrap max-w-[200px] truncate"
                    title={row[c.key] || ''}
                  >
                    {row[c.key] || '—'}
                  </td>
                ))}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && (
        <ImportPreviewPager
          page={safePage}
          pageCount={pageCount}
          pageSize={PREVIEW_PAGE_SIZE}
          totalRows={rows.length}
          isDarkMode={isDarkMode}
          muted={muted}
          border={border}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
