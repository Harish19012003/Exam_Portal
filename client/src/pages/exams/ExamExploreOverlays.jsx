import React from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Loader2, X } from 'lucide-react';

export const ExamExploreMassEditChip = ({ job, isDarkMode, onDismiss }) => {
  if (!job) return null;
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        top: 72,
        right: 16,
        zIndex: 10090,
        width: 'min(380px, calc(100vw - 32px))',
      }}
      className={`flex items-start gap-3 rounded-2xl border px-4 py-3 shadow-2xl
        ${
          job.kind === 'delete'
            ? isDarkMode
              ? 'border-rose-500/40 bg-[#1a0f12] text-gray-100'
              : 'border-rose-200 bg-white text-gray-900'
            : isDarkMode
              ? 'border-gray-600 bg-[#0f1c18] text-gray-100'
              : 'border-gray-200 bg-white text-gray-900'
        }`}
    >
      {job.status === 'running' ? (
        <Loader2
          className={`mt-0.5 h-5 w-5 shrink-0 animate-spin ${
            job.kind === 'delete' ? 'text-rose-500' : 'text-[#13C296]'
          }`}
        />
      ) : job.status === 'success' ? (
        <Check
          className={`mt-0.5 h-5 w-5 shrink-0 ${
            job.kind === 'delete' ? 'text-rose-500' : 'text-[#13C296]'
          }`}
          strokeWidth={2.5}
        />
      ) : (
        <X className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" strokeWidth={2.5} />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold">{job.label}</p>
        {job.detail ? (
          <p className={`mt-0.5 text-[12px] ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
            {job.detail}
          </p>
        ) : null}
        {job.status === 'running' ? (
          <div className={`mt-2 h-1.5 overflow-hidden rounded-full ${isDarkMode ? 'bg-white/10' : 'bg-gray-100'}`}>
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${
                job.kind === 'delete' ? 'bg-rose-500' : 'bg-[#13C296]'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, job.progress || 0))}%` }}
            />
          </div>
        ) : null}
      </div>
      {job.status !== 'running' ? (
        <button
          type="button"
          onClick={onDismiss}
          className={`-mr-1 -mt-1 flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg
            ${isDarkMode ? 'text-gray-400 hover:bg-white/10' : 'text-gray-500 hover:bg-gray-100'}`}
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>,
    document.body,
  );
};

export const CallingSyncProgressModal = ({ job, isDarkMode, onDismiss }) => {
  if (!job) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[10002] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Calling sync progress"
    >
      <div
        className={`w-full max-w-[min(420px,92vw)] rounded-2xl border px-5 py-5 shadow-2xl
          ${isDarkMode ? 'border-gray-600 bg-[#0f1c18] text-gray-100' : 'border-gray-200 bg-white text-gray-900'}`}
      >
        <div className="flex items-start gap-3">
          {job.status === 'running' ? (
            <Loader2 className="mt-0.5 h-6 w-6 shrink-0 animate-spin text-[#5c43fa]" />
          ) : job.status === 'success' ? (
            <Check className="mt-0.5 h-6 w-6 shrink-0 text-[#13C296]" strokeWidth={2.5} />
          ) : job.status === 'incomplete' ? (
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-500" strokeWidth={2.5} />
          ) : (
            <X className="mt-0.5 h-6 w-6 shrink-0 text-rose-500" strokeWidth={2.5} />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold">
              {job.status === 'running'
                ? 'Syncing Op/Guard Calling'
                : job.status === 'success'
                  ? 'Calling sync complete'
                  : job.status === 'incomplete'
                    ? 'Calling sync incomplete'
                    : 'Calling sync failed'}
            </p>
            <p className={`mt-1 text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
              {job.detail || 'Working…'}
            </p>
            {job.expectedRows ? (
              <div
                className={`mt-2 rounded-xl px-3 py-2 text-xs font-semibold tabular-nums ${
                  isDarkMode ? 'bg-white/5 text-gray-200' : 'bg-gray-50 text-gray-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span>Target rows</span>
                  <span>{Number(job.expectedRows).toLocaleString()}</span>
                </div>
                {job.needCreate != null && job.status === 'running' ? (
                  <div
                    className={`mt-1 flex items-center justify-between gap-2 ${
                      isDarkMode ? 'text-gray-400' : 'text-gray-500'
                    }`}
                  >
                    <span>Still need (before sync)</span>
                    <span>{Number(job.needCreate).toLocaleString()}</span>
                  </div>
                ) : null}
                {job.status === 'running' ? (
                  <div
                    className={`mt-1 flex items-center justify-between gap-2 ${
                      isDarkMode ? 'text-gray-400' : 'text-gray-500'
                    }`}
                  >
                    <span>Created this sync</span>
                    <span>+{Number(job.created || 0).toLocaleString()}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
            {job.verify && job.status !== 'running' ? (
              <p
                className={`mt-2 text-xs font-semibold tabular-nums ${
                  job.verify.ok
                    ? isDarkMode
                      ? 'text-emerald-400'
                      : 'text-emerald-700'
                    : isDarkMode
                      ? 'text-amber-300'
                      : 'text-amber-700'
                }`}
              >
                Row check: {Number(job.verify.actual || 0).toLocaleString()} /{' '}
                {Number(job.verify.expected || 0).toLocaleString()}
                {job.verify.missing
                  ? ` · missing ${Number(job.verify.missing).toLocaleString()}`
                  : ' · OK'}
              </p>
            ) : null}
            <div className="mt-3 flex items-center justify-between gap-2 text-xs font-semibold tabular-nums">
              <span>{Math.min(100, Math.max(0, job.progress || 0))}% complete</span>
              {job.centersTotal > 0 ? (
                <span className={isDarkMode ? 'text-gray-400' : 'text-gray-500'}>
                  {job.centersProcessed.toLocaleString()} / {job.centersTotal.toLocaleString()}{' '}
                  centers
                </span>
              ) : null}
            </div>
            <div
              className={`mt-2 h-2.5 overflow-hidden rounded-full ${isDarkMode ? 'bg-white/10' : 'bg-gray-100'}`}
            >
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${
                  job.status === 'error'
                    ? 'bg-rose-500'
                    : job.status === 'incomplete'
                      ? 'bg-amber-500'
                      : 'bg-[#5c43fa]'
                }`}
                style={{
                  width: `${Math.min(100, Math.max(0, job.progress || 0))}%`,
                }}
              />
            </div>
            {job.status !== 'running' ? (
              <div className="mt-4 flex justify-end">
                <button type="button" className="exams-btn secondary compact" onClick={onDismiss}>
                  Close
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
