import React, { useCallback, useRef, useState } from 'react';
import { BarChart3, ClipboardList, RefreshCw, ScanLine, Users } from 'lucide-react';
import { IconButton } from '../../components/Button';
import { apiClient } from '../../api/client';
import { useConfirm } from '../../feedback';

/** Report fetches that can be started from Center-CSR-Matching without opening each report tab. */
const CSR_REPORT_FETCH_SHORTCUTS = [
  { view: 'stats-center', label: 'Stats Center', icon: BarChart3 },
  { view: 'oprsummary', label: 'Oprsummary', icon: ClipboardList },
  { view: 'sync-pending', label: 'Sync Pending', icon: RefreshCw },
  { view: 'csr', label: 'CSR', icon: Users },
  {
    view: 'scan-but-not-enroll',
    label: 'Scan but not Enroll',
    icon: ScanLine,
    forceReplace: true,
  },
];

const successText = (label, view, data) => {
  if (view === 'scan-but-not-enroll') {
    return (
      `${label}: compared S1 and S2. Missing in Shift 2: ${data.missingInShift2 ?? 0}. ` +
      `Missing in Shift 1: ${data.missingInShift1 ?? 0}. Saved ${data.imported ?? 0} row${data.imported === 1 ? '' : 's'}.`
    );
  }
  return (
    `${label}: imported ${data.imported || 0} row${data.imported === 1 ? '' : 's'}` +
    (data.skipped ? `, skipped ${data.skipped} already there` : '') +
    (data.removed ? `, removed ${data.removed} old` : '') +
    '.'
  );
};

export const DeviceReportFetchShortcuts = ({
  examId,
  disabled = false,
  onNotify,
  onError,
}) => {
  const confirm = useConfirm();
  const [busyView, setBusyView] = useState('');
  const [checking, setChecking] = useState(false);
  const inFlight = useRef(false);

  const runFetch = useCallback(
    async (shortcut) => {
      if (!examId) {
        onError?.('Select a bio exam before fetching this report.');
        return;
      }
      if (inFlight.current) return;
      inFlight.current = true;
      setChecking(true);
      try {
        const cfgRes = await apiClient.get('/devices/api-config', {
          params: { view: shortcut.view, examId: String(examId) },
        });
        const cfg = cfgRes.data?.data || cfgRes.data || {};
        const willReplace = Boolean(shortcut.forceReplace) || cfg.mode === 'replace';
        if (willReplace) {
          const ok = await confirm({
            title: shortcut.view === 'scan-but-not-enroll'
              ? 'Replace Scan but not Enroll comparison?'
              : `Replace ${shortcut.label} rows?`,
            message:
              shortcut.view === 'scan-but-not-enroll'
                ? 'Downloads biometric enrollments for the S1 and S2 shift ids, then replaces the previous missing-roll comparison and Summary.'
                : `Replace mode deletes the existing ${shortcut.label} rows for this exam once the new rows are saved.`,
            confirmLabel: 'Fetch and replace',
            destructive: true,
          });
          if (!ok) return;
        }
        setChecking(false);
        setBusyView(shortcut.view);
        const res = await apiClient.post('/devices/sync', {
          confirmReplace: willReplace,
          mode: shortcut.forceReplace ? 'replace' : undefined,
          examId: String(examId),
          view: shortcut.view,
        });
        const data = res.data?.data || res.data || {};
        onNotify?.(successText(shortcut.label, shortcut.view, data));
      } catch (err) {
        onError?.(err.response?.data?.message || err.message || `Could not fetch ${shortcut.label}.`);
      } finally {
        inFlight.current = false;
        setChecking(false);
        setBusyView('');
      }
    },
    [confirm, examId, onError, onNotify],
  );

  return CSR_REPORT_FETCH_SHORTCUTS.map((shortcut) => {
    const Icon = shortcut.icon;
    const busy = busyView === shortcut.view;
    return (
      <IconButton
        key={shortcut.view}
        label={busy ? `Fetching ${shortcut.label}…` : shortcut.label}
        onClick={() => runFetch(shortcut)}
        disabled={disabled || checking || Boolean(busyView) || !examId}
      >
        <Icon size={16} strokeWidth={2} />
      </IconButton>
    );
  });
};
