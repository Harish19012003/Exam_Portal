import { useEffect, useMemo, useRef } from 'react';

/** Type-help tooltip, lookup/summary modal state helpers for BulkFieldsModal. */
export function useBulkFieldsModalChrome({
  rows,
  validation,
  summaryEditRid,
  lookupEditRid,
  lookupSources,
}) {
  const columnsOf = (tableKey) => lookupSources.find((t) => t.table === tableKey)?.columns || [];

  const cellError = (i, col) => validation[i].errors[col];

  const jumpToFirstError = () => {
    const idx = validation.findIndex((v) => !v.blank && Object.keys(v.errors).length);
    if (idx < 0) return;
    const rid = rows[idx]?.rid;
    const errKeys = Object.keys(validation[idx].errors);
    const run = () => {
      const el = document.querySelector(`tr[data-rid="${rid}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const input =
        (errKeys[0] && el?.querySelector(`[data-col="${errKeys[0]}"]`)) ||
        el?.querySelector('input, select, textarea');
      if (input && typeof input.focus === 'function') input.focus();
    };
    window.requestAnimationFrame(run);
  };

  const firstErrorSummary = useMemo(() => {
    const idx = validation.findIndex((v) => !v.blank && Object.keys(v.errors).length);
    if (idx < 0) return '';
    const errs = validation[idx].errors;
    const msg = Object.values(errs)[0] || 'needs fixing';
    const label = String(rows[idx]?.label || rows[idx]?.key || `Row ${idx + 1}`).trim();
    return `${label}: ${msg}`;
  }, [validation, rows]);

  const summaryEditRow = rows.find((r) => r.rid === summaryEditRid) || null;
  const summaryPageFields = rows
    .filter((r) => String(r.key || '').trim() && r.rid !== summaryEditRid && r.dataType !== 'summary')
    .map((r) => ({ key: String(r.key).trim(), label: r.label || r.key, dataType: r.dataType }));
  const summaryTakenKeys = rows
    .filter((r) => r.rid !== summaryEditRid)
    .map((r) => String(r.key || '').trim())
    .filter(Boolean);

  const lookupInitial = useMemo(() => {
    if (!lookupEditRid) return null;
    const row = rows.find((r) => r.rid === lookupEditRid);
    if (!row) return null;
    return {
      lookupFrom: {
        view: row.lookupFromView,
        column: row.lookupFromColumn,
        match: row.lookupFromMatch,
      },
    };
  }, [lookupEditRid, rows]);

  const tipTimer = useRef(null);

  const showTip = (btn, setTip, pinned = false) => {
    clearTimeout(tipTimer.current);
    const r = btn.getBoundingClientRect();
    const width = Math.min(380, window.innerWidth * 0.92);
    const left = Math.max(8, Math.min(r.left - 8, window.innerWidth - width - 8));
    const top = r.bottom + 8;
    setTip((prev) => ({
      top,
      left,
      width,
      maxHeight: Math.max(160, window.innerHeight - top - 16),
      pinned: pinned || Boolean(prev?.pinned),
    }));
  };

  const hideTip = (setTip, force = false) => {
    clearTimeout(tipTimer.current);
    tipTimer.current = setTimeout(
      () => setTip((prev) => (prev && (force || !prev.pinned) ? null : prev)),
      force ? 0 : 150,
    );
  };

  return {
    columnsOf,
    cellError,
    jumpToFirstError,
    firstErrorSummary,
    summaryEditRow,
    summaryPageFields,
    summaryTakenKeys,
    lookupInitial,
    tipTimer,
    showTip,
    hideTip,
  };
}