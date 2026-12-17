import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, Trash2, X } from 'lucide-react';
import { SearchableSelect } from './SearchableSelect';
import {
  COMBINE_SEPARATORS,
  DEFAULT_COMBINE_SEPARATOR,
  separatorForLabel,
} from './examCombinedFields';
import './ImportFieldsFromTabModal.css';
import './SummaryColumnModal.css';

const CUSTOM = 'custom';

const choiceFor = (separator) => {
  if (separator == null) return 'comma';
  const hit = COMBINE_SEPARATORS.find((o) => o.value === separator);
  return hit ? hit.id : CUSTOM;
};

/**
 * Edit one existing combined column: name, which columns it joins (in order),
 * and the join symbol. Opened from the Combined cell in the bulk fields grid.
 *
 * Shared-collection pages (Mock Day, etc.): parts may come from Center list /
 * other shared-bag keys — they do not need to be columns on this page.
 * Own-collection pages (Op/Guard Calling): parts must stay on this page’s list.
 */
export const CombinedColumnModal = ({
  open,
  initial = null,
  partChoices = [],
  /** When false (shared exam_rows pages), orphan part keys are allowed — values live on the shared row. */
  requirePartsOnPage = true,
  onClose,
  onSave,
}) => {
  const [label, setLabel] = useState('');
  const [parts, setParts] = useState([]);
  const [separator, setSeparator] = useState(DEFAULT_COMBINE_SEPARATOR);
  const [choice, setChoice] = useState('comma');
  const [error, setError] = useState('');

  // Reset the form each time the dialog opens for a row.
  const initialRid = initial?.rid ?? null;
  useEffect(() => {
    if (!open) return;
    const sep = initial?.combineSeparator ?? DEFAULT_COMBINE_SEPARATOR;
    setLabel(initial?.label || '');
    setParts(Array.isArray(initial?.combineKeys) ? initial.combineKeys.map(String) : []);
    setSeparator(sep);
    setChoice(choiceFor(sep));
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialRid]);

  const choiceByKey = useMemo(() => {
    const map = new Map();
    partChoices.forEach((p) => map.set(p.key, p));
    return map;
  }, [partChoices]);

  const labelOf = useMemo(
    () => (key) => choiceByKey.get(key)?.label || key,
    [choiceByKey],
  );

  const addChoices = useMemo(
    () =>
      partChoices
        .filter((p) => !parts.includes(p.key))
        .map((p) => ({
          value: p.key,
          label: p.onPage === false && p.sourceLabel
            ? `${p.label || p.key} (${p.key} · ${p.sourceLabel})`
            : `${p.label || p.key} (${p.key})`,
        })),
    [partChoices, parts],
  );

  const missing = requirePartsOnPage
    ? parts.filter((k) => !choiceByKey.has(k))
    : [];

  if (!open) return null;

  const joinSymbol = separatorForLabel(separator);
  const preview = parts.length
    ? parts.map((k) => labelOf(k)).join(joinSymbol)
    : '';

  const partStatus = (key) => {
    if (missing.includes(key)) return ' (removed from list)';
    const choice = choiceByKey.get(key);
    if (choice && choice.onPage === false && choice.sourceLabel) {
      return ` (from ${choice.sourceLabel})`;
    }
    if (!requirePartsOnPage && !choice) return ' (shared row)';
    return '';
  };
  const move = (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= parts.length) return;
    setParts((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const applySeparator = (id) => {
    setChoice(id);
    const preset = COMBINE_SEPARATORS.find((o) => o.id === id);
    if (preset) setSeparator(preset.value);
  };

  const handleSave = () => {
    if (parts.length < 2) {
      setError('Keep at least two columns to combine.');
      return;
    }
    if (missing.length) {
      setError('Some columns are no longer on this list. Remove them first.');
      return;
    }
    const name = label.trim() || parts.map((k) => labelOf(k)).join(joinSymbol);
    onSave?.({
      label: name.slice(0, 120),
      combineKeys: parts,
      combineSeparator: separator,
    });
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
        className="import-fields-modal summary-column-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="combined-column-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="import-fields-header summary-column-header">
          <div>
            <h2 id="combined-column-title" className="import-fields-title summary-column-title">
              Edit combined column
            </h2>
            <p className="summary-column-sub">Joins the columns below into one read-only column.</p>
          </div>
          <button type="button" className="import-fields-close" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="summary-column-body">
          <label className="import-fields-source summary-column-field">
            <span>Column name</span>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. City head name and number"
              maxLength={120}
            />
          </label>

          <section className="summary-column-card" aria-labelledby="combined-parts-heading">
            <h3 id="combined-parts-heading">Columns in this order</h3>
            <p className="summary-column-hint">
              {requirePartsOnPage
                ? 'Joined left to right for each row. Parts must be columns on this page.'
                : 'Joined left to right for each row. Shared-bag pages can use Center list keys without adding those columns here.'}
            </p>
            <SearchableSelect
              ariaLabel="Add column to combine"
              value=""
              portal
              onChange={(key) => {
                if (!key || parts.includes(key)) return;
                setParts((prev) => [...prev, key]);
              }}
              options={addChoices}
              placeholder="Add column…"
              searchPlaceholder="Search columns…"
            />
            <ul className="summary-column-list">
              {parts.length === 0 ? (
                <li className="summary-column-hint">No columns yet.</li>
              ) : (
                parts.map((key, index) => (
                  <li key={key} className="summary-column-item">
                    <span className="summary-column-item-label">
                      {labelOf(key)}
                      {partStatus(key)}
                    </span>
                    <button
                      type="button"
                      className="summary-column-icon-btn"
                      onClick={() => move(index, -1)}
                      disabled={index === 0}
                      aria-label={`Move ${labelOf(key)} up`}
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="summary-column-icon-btn"
                      onClick={() => move(index, 1)}
                      disabled={index === parts.length - 1}
                      aria-label={`Move ${labelOf(key)} down`}
                    >
                      <ChevronDown size={16} />
                    </button>
                    <button
                      type="button"
                      className="summary-column-icon-btn"
                      onClick={() => setParts((prev) => prev.filter((k) => k !== key))}
                      aria-label={`Remove ${labelOf(key)}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </li>
                ))
              )}
            </ul>
          </section>

          <div className="import-fields-source">
            <span>Join symbol</span>
            <SearchableSelect
              ariaLabel="Join symbol"
              value={choice}
              searchThreshold={99}
              portal
              onChange={applySeparator}
              options={[
                ...COMBINE_SEPARATORS.map((o) => ({ value: o.id, label: o.label })),
                { value: CUSTOM, label: 'Custom…' },
              ]}
            />
            {choice === CUSTOM && (
              <input
                type="text"
                value={separator}
                onChange={(e) => setSeparator(e.target.value)}
                placeholder="Type the symbol"
                maxLength={12}
                aria-label="Custom join symbol"
              />
            )}
          </div>

          {error ? <p className="summary-column-hint summary-column-error" role="alert">{error}</p> : null}
          {preview ? (
            <p className="summary-column-preview" aria-label="Preview">
              {preview}
            </p>
          ) : null}
        </div>

        <footer className="import-fields-footer summary-column-foot">
          <span className="import-fields-count">{parts.length} columns</span>
          <div className="summary-column-foot-actions">
            <button type="button" className="import-fields-btn secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="import-fields-btn primary" onClick={handleSave}>
              Save
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
};
