import type { DragEvent, RefObject } from 'react';
import { Download, Loader2, UploadCloud } from 'lucide-react';
import type { ImportFileKind } from '../../export/parseImportFile';
import type { ImportColumn } from './importTypes';
import { PreviewTable } from './ImportPreview';

export type ImportDataUploadPanelProps = {
  importCols: ImportColumn[];
  isDarkMode: boolean;
  border: string;
  muted: string;
  dragActive: boolean;
  setDragActive: (v: boolean) => void;
  onDrop: (e: DragEvent) => void | Promise<void>;
  parsing: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  applyFile: (file: File) => void | Promise<void>;
  fileName: string;
  fileKind: ImportFileKind | null;
  previewRows: Record<string, string>[];
  downloadTemplate: (cols: ImportColumn[], kind: ImportFileKind) => void;
};

export function ImportDataUploadPanel({
  importCols,
  isDarkMode,
  border,
  muted,
  dragActive,
  setDragActive,
  onDrop,
  parsing,
  fileInputRef,
  applyFile,
  fileName,
  fileKind,
  previewRows,
  downloadTemplate,
}: ImportDataUploadPanelProps) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
                {(['csv', 'excel', 'json'] as ImportFileKind[]).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => void downloadTemplate(importCols, kind)}
                    className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-full border text-xs font-bold transition-colors
                      ${isDarkMode
                        ? 'border-gray-600 text-gray-200 hover:border-[#13C296] hover:text-[#13C296]'
                        : 'border-gray-300 text-gray-700 hover:border-[#13C296] hover:text-[#0f766e]'
                      }`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    {kind === 'csv' ? 'CSV template' : kind === 'excel' ? 'Excel template' : 'JSON template'}
                  </button>
                ))}
              </div>

              <div
                className={`rounded-xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors cursor-pointer
                  ${dragActive
                    ? 'border-[#13C296] bg-[#13C296]/10'
                    : isDarkMode
                      ? 'border-gray-600 hover:border-[#13C296]/60'
                      : 'border-gray-300 hover:border-[#13C296]/60'
                  }`}
                onDragEnter={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragOver={(e) => e.preventDefault()}
                onDragLeave={() => setDragActive(false)}
                onDrop={onDrop}
                onClick={() => !parsing && fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void applyFile(f);
                    e.target.value = '';
                  }}
                />
                <div className="mx-auto w-12 h-12 rounded-full bg-[#13C296]/15 text-[#13C296] flex items-center justify-center mb-3">
                  {parsing ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <UploadCloud className="w-6 h-6" />
                  )}
                </div>
                <p className="text-sm font-semibold">
                  {parsing
                    ? 'Reading file…'
                    : 'Click to browse or drag CSV / Excel / JSON here'}
                </p>
                <p className={`text-[12px] mt-1 ${muted}`}>
                  Supported: .csv, .xlsx, .json — preview appears below after upload.
                </p>
                {fileName && (
                  <p className="mt-2 text-[12px] font-medium text-[#13C296]">
                    {fileName}
                    {fileKind ? ` · ${fileKind.toUpperCase()}` : ''}
                  </p>
                )}
              </div>

      {previewRows.length > 0 && (
        <PreviewTable
          cols={importCols}
          rows={previewRows}
          isDarkMode={isDarkMode}
          border={border}
          muted={muted}
          fileKind={fileKind}
        />
      )}
    </>
  );
}
