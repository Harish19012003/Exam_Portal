import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';

export type ImportBgJob = {
  done?: number;
  total?: number;
  label: string;
};

export function DynamicTableImportProgressChip({
  importBgJob,
  isDarkMode,
}: {
  importBgJob: ImportBgJob;
  isDarkMode: boolean;
}) {
  return createPortal(
    <div
      className={`fixed bottom-4 right-4 z-[10001] flex max-w-[min(360px,92vw)] items-center gap-3 rounded-2xl border px-4 py-3 shadow-2xl
              ${isDarkMode ? 'border-gray-600 bg-[#0f1c18] text-gray-100' : 'border-gray-200 bg-white text-gray-900'}`}
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#13C296]" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold">{importBgJob.label}…</p>
        <p className={`text-[12px] tabular-nums ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
          {(importBgJob.done || 0).toLocaleString()} / {(importBgJob.total || 0).toLocaleString()}
        </p>
        <div className={`mt-1.5 h-1.5 overflow-hidden rounded-full ${isDarkMode ? 'bg-white/10' : 'bg-gray-100'}`}>
          <div
            className="h-full rounded-full bg-[#13C296] transition-[width] duration-300"
            style={{
              width: `${
                importBgJob.total
                  ? Math.min(100, Math.round((100 * (importBgJob.done || 0)) / importBgJob.total))
                  : 0
              }%`,
            }}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}