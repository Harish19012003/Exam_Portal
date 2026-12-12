import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { PhoneCall, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { SearchableSelect } from './SearchableSelect';
import {
  CALLING_COUNT_DESIGNATION_OPTIONS,
  CALLING_STATUS_FIELD_KEY,
  DEFAULT_CALLING_STATUS_COUNT_MAP,
  draftToRule,
  newCallingStatusCountRule,
  normalizeCallingStatusCounts,
  ruleToDraft,
} from './callingStatusCounts';
import './ImportFieldsFromTabModal.css';
import './SummaryColumnModal.css';
import './CallingStatusCountsModal.css';

/**
 * Configure Op List number columns that count Op/Guard Calling rows by status
 * (and optional designation). Saved on `features.callingStatusCounts`.
 */
export const CallingStatusCountsModal = ({
  open,
  pageFields = [],
  initialCounts = undefined,
  onClose,
  onSave,
}) => {
  const [drafts, setDrafts] = useState([]);
  const [error, setError] = useState('');

  const numberOptions = useMemo(
    () =>
      (Array.isArray(pageFields) ? pageFields : [])
        .filter((f) => f?.key && (f.dataType === 'number' || f.dataType === 'progress'))
        .map((f) => ({ value: f.key, label: `${f.label || f.key} (${f.key})` })),
    [pageFields],
  );

  useEffect(() => {
    if (!open) return;
    const normalized = normalizeCallingStatusCounts(initialCounts);
    const seed =
      normalized == null
        ? DEFAULT_CALLING_STATUS_COUNT_MAP.map((r) => ({ ...r, statuses: [...r.statuses] }))
        : normalized;
    setDrafts(seed.length ? seed.map(ruleToDraft) : [newCallingStatusCountRule()]);
    setError('');
  }, [open, initialCounts]);

  if (!open) return null;

  const patchDraft = (id, patch) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const handleSave = () => {
    const rules = [];
    const seen = new Set();
    for (const d of drafts) {
      const rule = draftToRule(d);
      if (!rule) {
        if (
          String(d.targetKey || '').trim() ||
          String(d.statusesText || '').trim() ||
          String(d.designationsText || '').trim() ||
          d.includeBlank
        ) {
          setError('Each row needs a Write-to column and at least one status (or “blank”).');
          return;
        }
        continue;
      }
      if (seen.has(rule.targetKey)) {
        setError(`Duplicate Write to: ${rule.targetKey}`);
        return;
      }
      seen.add(rule.targetKey);
      rules.push(rule);
    }
    onSave?.(rules);
    onClose?.();
  };

  const dismissOverlay = (e) => {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    e.stopPropagation();
    onClose?.();
  };

  return createPortal(
    <div className="import-fields-overlay" onMouseDown={dismissOverlay} role="presentation">
      <div
        className="import-fields-modal summary-column-modal csc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calling-status-counts-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="import-fields-header summary-column-header">
          <div>
            <h2 id="calling-status-counts-title" className="import-fields-title summary-column-title">
              <PhoneCall size={18} aria-hidden="true" />
              Calling status counts
            </h2>
            <p className="summary-column-sub">
              Count Calling rows into Op List number columns by{' '}
              <code>{CALLING_STATUS_FIELD_KEY}</code>. Leave Designation empty for all roles, or set
              e.g. <strong>Supervisor</strong> + status <strong>Going</strong> for that slice only.
            </p>
          </div>
          <button type="button" className="import-fields-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="summary-column-body">
          {drafts.length === 0 ? (
            <p className="csc-empty">No counts configured. Add a row or reset to defaults.</p>
          ) : (
            <div className="csc-table-wrap">
              <table className="csc-table">
                <thead>
                  <tr>
                    <th className="csc-col-write" scope="col">
                      Write to
                    </th>
                    <th className="csc-col-desig" scope="col" title="Optional — match Calling designation">
                      Designation
                    </th>
                    <th className="csc-col-status" scope="col">
                      Calling statuses
                    </th>
                    <th className="csc-col-blank" scope="col" title="Also count rows with blank status">
                      Blank
                    </th>
                    <th className="csc-col-act" scope="col">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {drafts.map((d) => (
                    <tr key={d.id}>
                      <td className="csc-col-write">
                        <div className="csc-cell-select">
                          <SearchableSelect
                            ariaLabel="Write to column"
                            value={d.targetKey}
                            onChange={(targetKey) => patchDraft(d.id, { targetKey: targetKey || '' })}
                            options={numberOptions}
                            searchThreshold={6}
                            placeholder="Number column…"
                          />
                        </div>
                      </td>
                      <td className="csc-col-desig">
                        <div className="csc-cell-select">
                          <SearchableSelect
                            ariaLabel="Designation filter"
                            value={
                              !d.designationsText || /^all$/i.test(String(d.designationsText).trim())
                                ? ''
                                : String(d.designationsText).trim()
                            }
                            onChange={(v) =>
                              patchDraft(d.id, {
                                designationsText: v && !/^all$/i.test(v) ? v : '',
                              })
                            }
                            options={CALLING_COUNT_DESIGNATION_OPTIONS}
                            searchThreshold={8}
                            placeholder="All"
                          />
                        </div>
                      </td>
                      <td className="csc-col-status">
                        <input
                          type="text"
                          className="csc-cell-input"
                          value={d.statusesText}
                          onChange={(e) => patchDraft(d.id, { statusesText: e.target.value })}
                          placeholder="Going, Confirmed, …"
                          aria-label="Calling status values"
                        />
                      </td>
                      <td className="csc-col-blank">
                        <label className="csc-blank-check" title="Count blank status">
                          <input
                            type="checkbox"
                            checked={Boolean(d.includeBlank)}
                            onChange={(e) => patchDraft(d.id, { includeBlank: e.target.checked })}
                            aria-label="Count blank status"
                          />
                        </label>
                      </td>
                      <td className="csc-col-act">
                        <button
                          type="button"
                          className="csc-row-remove"
                          aria-label="Remove rule"
                          onClick={() => setDrafts((prev) => prev.filter((x) => x.id !== d.id))}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="csc-toolbar">
            <button
              type="button"
              className="exams-text-add-btn"
              onClick={() => setDrafts((prev) => [...prev, newCallingStatusCountRule()])}
            >
              <Plus size={14} /> Add row
            </button>
            <button
              type="button"
              className="exams-text-add-btn"
              onClick={() =>
                setDrafts(
                  DEFAULT_CALLING_STATUS_COUNT_MAP.map((r) =>
                    ruleToDraft({ ...r, statuses: [...r.statuses] }),
                  ),
                )
              }
            >
              <RotateCcw size={14} /> Defaults
            </button>
            <button type="button" className="exams-text-add-btn" onClick={() => setDrafts([])}>
              Clear all
            </button>
          </div>

          {error ? (
            <p className="csc-hint is-error" role="alert">
              {error}
            </p>
          ) : (
            <p className="csc-hint">
              Example: Write to a Supervisor Going % source column → Designation{' '}
              <code>Supervisor</code> · Statuses <code>Going</code>. Groups use Unique import keys.
            </p>
          )}
        </div>

        <footer className="import-fields-footer summary-column-foot">
          <span className="summary-column-hint">
            {drafts.length} rule{drafts.length === 1 ? '' : 's'}
          </span>
          <div className="summary-column-foot-actions">
            <button type="button" className="exams-btn exams-btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="exams-btn exams-btn-primary" onClick={handleSave}>
              Save counts
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
};
