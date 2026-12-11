import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { CENTER_CSR_LOOKUP_DEFAULT_MATCH, normalizeLookupFrom } from '@exam-view/shared';
import { SearchableSelect } from './SearchableSelect';
import {
  LOOKUP_LOCAL_MATCH_OPTIONS,
  LOOKUP_SOURCE_VIEW_OPTIONS,
  buildLookupMatchFromUi,
  fetchLookupSourceFields,
  lookupColumnOptions,
  lookupSourceViewLabel,
} from './centerCsrLookupUi';
import './ImportFieldsFromTabModal.css';
import './SummaryColumnModal.css';

const emptySeed = () => ({
  view: '',
  column: '',
  match: { ...CENTER_CSR_LOOKUP_DEFAULT_MATCH },
  localKey: 'center_code',
});

/**
 * Configure a Center-CSR Lookup field outside the bulk table grid
 * (avoids clipped / overlapping SearchableSelect menus).
 */
export const LookupColumnModal = ({ open, initial = null, onClose, onSave }) => {
  const [view, setView] = useState('');
  const [valueColumn, setValueColumn] = useState('');
  const [match, setMatch] = useState(() => ({ ...CENTER_CSR_LOOKUP_DEFAULT_MATCH }));
  const [localKey, setLocalKey] = useState('center_code');
  const [columns, setColumns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const wasOpen = useRef(false);

  const sourceMatchKey = String(
    match?.[localKey] || CENTER_CSR_LOOKUP_DEFAULT_MATCH[localKey] || localKey,
  ).trim();

  /** Keep a saved key visible even when it is not in the loaded field list. */
  const withCurrentOption = (options, value, label) => {
    const list = Array.isArray(options) ? [...options] : [];
    const v = String(value || '').trim();
    if (!v) return list;
    if (list.some((o) => String(o.value) === v)) return list;
    return [{ value: v, label: label || v }, ...list];
  };

  /**
   * Prefer a real column on the source tab for Center Code
   * (Oprsummary uses `center`, Sync Pending uses `centre_code`).
   */
  const resolveSourceKeyForColumns = (local, currentSource, opts) => {
    const cur = String(currentSource || '').trim();
    if (cur && opts.some((o) => String(o.value) === cur)) return cur;
    if (local !== 'center_code' && local !== 'centre_code') {
      return cur || CENTER_CSR_LOOKUP_DEFAULT_MATCH[local] || local;
    }
    const preferred = ['center_code', 'centre_code', 'center', 'Centre Code', 'Center Code'];
    for (const key of preferred) {
      const hit = opts.find((o) => String(o.value) === key || String(o.label).toLowerCase() === key.toLowerCase());
      if (hit) return String(hit.value);
    }
    return cur || local;
  };

  // Seed only when the dialog opens — never reset while the user is editing.
  useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return undefined;
    }
    if (wasOpen.current) return undefined;
    wasOpen.current = true;

    const next = normalizeLookupFrom(initial?.lookupFrom);
    if (next) {
      const preferred =
        LOOKUP_LOCAL_MATCH_OPTIONS.find((o) => next.match?.[o.value])?.value || 'center_code';
      setView(next.view);
      setValueColumn(next.column);
      setMatch(next.match);
      setLocalKey(preferred);
    } else {
      const blank = emptySeed();
      setView(blank.view);
      setValueColumn(blank.column);
      setMatch(blank.match);
      setLocalKey(blank.localKey);
    }
    setError('');
    return undefined;
    // intentionally ignore `initial` identity churn from parent re-renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    if (!view) {
      setColumns([]);
      return undefined;
    }
    setLoading(true);
    fetchLookupSourceFields(view)
      .then((fields) => {
        if (cancelled) return;
        const opts = lookupColumnOptions(fields);
        setColumns(opts);
        // After columns load, keep / repair the saved source match key so the dropdown is not blank.
        setMatch((prev) => {
          const cur = String(prev?.[localKey] || '').trim();
          const resolved = resolveSourceKeyForColumns(localKey, cur, opts);
          if (resolved === cur) return prev;
          return buildLookupMatchFromUi({
            localKey,
            sourceKey: resolved,
            previous: prev,
          });
        });
      })
      .catch(() => {
        if (!cancelled) setColumns([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, view, localKey]);

  if (!open) return null;

  const applyMatch = (nextLocalKey, sourceKey) => {
    setLocalKey(nextLocalKey);
    setMatch(
      buildLookupMatchFromUi({
        localKey: nextLocalKey,
        sourceKey,
        previous: match,
      }),
    );
  };

  const handleSave = () => {
    const resolvedSource = resolveSourceKeyForColumns(localKey, sourceMatchKey, columns);
    const cfg = normalizeLookupFrom({
      view,
      column: valueColumn,
      match: buildLookupMatchFromUi({
        localKey,
        sourceKey: resolvedSource,
        previous: match,
      }),
    });
    if (!cfg) {
      setError('Pick a source tab, match key, and value column.');
      return;
    }
    onSave?.(cfg);
    onClose?.();
  };

  const closeIfBackdrop = (e) => {
    // Only the dimmed backdrop — not portal dropdown menus rendered on document.body.
    // preventDefault blocks the ghost click from closing Bulk underneath after unmount.
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    e.stopPropagation();
    onClose?.();
  };

  return createPortal(
    <div
      className="import-fields-overlay"
      role="presentation"
      onMouseDown={closeIfBackdrop}
    >
      <div
        className="import-fields-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lookup-column-title"
        style={{ width: '560px', height: 'auto', maxHeight: '90vh' }}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="import-fields-header">
          <div>
            <h2 id="lookup-column-title" className="import-fields-title">
              Lookup from tab
            </h2>
            <p className="summary-column-hint" style={{ marginTop: 4 }}>
              Join Center-CSR rows to another Device Master tab, then show one column.
            </p>
          </div>
          <button type="button" className="import-fields-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="summary-column-body">
          <div className="summary-column-card">
            <h3>1. Source tab</h3>
            <p className="summary-column-hint">Where to look up values (CSR, Stats Center, …).</p>
            <SearchableSelect
              portal
              value={view}
              options={LOOKUP_SOURCE_VIEW_OPTIONS}
              placeholder="Select a tab…"
              searchThreshold={8}
              ariaLabel="Lookup source tab"
              onChange={(next) => {
                setView(String(next || ''));
                setValueColumn('');
                setError('');
              }}
            />
          </div>

          <div className="summary-column-card">
            <h3>2. Match key</h3>
            <p className="summary-column-hint">
              Center-CSR field → matching column on{' '}
              {view ? lookupSourceViewLabel(view) : 'the source tab'}. Date + shift are also joined
              by default when present.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <SearchableSelect
                portal
                value={localKey}
                options={LOOKUP_LOCAL_MATCH_OPTIONS}
                placeholder="Our key…"
                searchThreshold={8}
                ariaLabel="Center-CSR match key"
                onChange={(next) => {
                  const key = String(next || 'center_code');
                  const nextSource =
                    match?.[key] || CENTER_CSR_LOOKUP_DEFAULT_MATCH[key] || key;
                  applyMatch(key, nextSource);
                }}
              />
              <span aria-hidden="true">→</span>
              <SearchableSelect
                portal
                value={sourceMatchKey}
                options={withCurrentOption(columns, sourceMatchKey, sourceMatchKey)}
                placeholder={
                  !view ? 'Pick a source tab first…' : loading ? 'Loading…' : 'Source key…'
                }
                searchThreshold={8}
                ariaLabel="Source match key"
                onChange={(next) => applyMatch(localKey, String(next || ''))}
              />
            </div>
          </div>

          <div className="summary-column-card">
            <h3>3. Value column</h3>
            <p className="summary-column-hint">Column to show on Center-CSR after the join.</p>
            <SearchableSelect
              portal
              value={valueColumn}
              options={withCurrentOption(columns, valueColumn, valueColumn)}
              placeholder={
                loading
                  ? 'Loading columns…'
                  : view
                    ? 'Select value column…'
                    : 'Pick a source tab first…'
              }
              searchThreshold={8}
              ariaLabel="Lookup value column"
              onChange={(next) => {
                setValueColumn(String(next || ''));
                setError('');
              }}
            />
          </div>

          {error ? (
            <p className="summary-column-hint" style={{ color: 'var(--danger, #b91c1c)' }}>
              {error}
            </p>
          ) : null}
        </div>

        <footer className="import-fields-footer">
          <button type="button" className="import-fields-btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="import-fields-btn primary" onClick={handleSave}>
            Apply lookup
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};
