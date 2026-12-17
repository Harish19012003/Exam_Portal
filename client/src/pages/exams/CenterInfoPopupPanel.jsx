import React, { useMemo, useState } from 'react';
import { GripVertical, LayoutGrid, List, Rows2, X } from 'lucide-react';
import { CENTER_CODE_KEY } from '@exam-view/shared';
import { InfoTip } from '../../components/PageHeading';
import { MultiSelectDropdown } from './MultiSelectDropdown';
import { normalizeCenterInfoPopup } from './centerInfoPopup';
import './examExploreAndDateFields.css';
import './CenterInfoPopupPanel.css';

/**
 * Preset / field-builder control: enable Center Code popup and pick any fields
 * from the current page (dynamic — not a fixed RM/VM/address catalog).
 */
export function CenterInfoPopupPanel({
  fields = [],
  value = null,
  onChange,
  disabled = false,
}) {
  const [dragKey, setDragKey] = useState(null);
  const [overKey, setOverKey] = useState(null);
  const cfg = useMemo(() => normalizeCenterInfoPopup(value), [value]);
  const options = useMemo(
    () =>
      (Array.isArray(fields) ? fields : [])
        .filter((f) => f?.key && String(f.key) !== CENTER_CODE_KEY)
        .map((f) => ({
          key: String(f.key),
          label: String(f.label || f.key),
        })),
    [fields],
  );
  const byKey = useMemo(() => new Map(options.map((o) => [o.key, o])), [options]);
  const selected = useMemo(
    () => cfg.fieldKeys.map((key) => byKey.get(key) || { key, label: key }),
    [cfg.fieldKeys, byKey],
  );
  const selectOptions = useMemo(
    () => options.map((opt) => ({ value: opt.key, label: opt.label })),
    [options],
  );

  const commit = (next) => {
    onChange?.(normalizeCenterInfoPopup(next));
  };

  const fullRowSet = useMemo(() => new Set(cfg.fullRowKeys), [cfg.fullRowKeys]);

  const setFieldKeys = (fieldKeys) => {
    if (disabled) return;
    const keep = new Set(fieldKeys);
    commit({
      ...cfg,
      enabled: true,
      fieldKeys,
      fullRowKeys: cfg.fullRowKeys.filter((k) => keep.has(k)),
    });
  };

  const setLayout = (layout) => {
    if (disabled) return;
    commit({ ...cfg, layout });
  };

  const toggleFullRow = (key) => {
    if (disabled || cfg.layout !== 'grid') return;
    const on = fullRowSet.has(key);
    commit({
      ...cfg,
      fullRowKeys: on
        ? cfg.fullRowKeys.filter((k) => k !== key)
        : [...cfg.fullRowKeys, key],
    });
  };

  const removeKey = (key) => {
    if (disabled) return;
    commit({
      ...cfg,
      fieldKeys: cfg.fieldKeys.filter((k) => k !== key),
      fullRowKeys: cfg.fullRowKeys.filter((k) => k !== key),
    });
  };

  const dropOn = (targetKey) => {
    if (disabled || !dragKey || dragKey === targetKey) {
      setDragKey(null);
      setOverKey(null);
      return;
    }
    const keys = [...cfg.fieldKeys];
    const from = keys.indexOf(dragKey);
    const to = keys.indexOf(targetKey);
    if (from < 0 || to < 0) {
      setDragKey(null);
      setOverKey(null);
      return;
    }
    keys.splice(from, 1);
    keys.splice(to, 0, dragKey);
    commit({ ...cfg, fieldKeys: keys });
    setDragKey(null);
    setOverKey(null);
  };

  return (
    <section
      className={`center-info-popup-panel${cfg.enabled ? ' is-on' : ''}${
        cfg.enabled ? ` is-layout-${cfg.layout}` : ''
      }`}
      data-layout={cfg.enabled ? cfg.layout : undefined}
      aria-label="Center code popup"
    >
      <div className="center-info-popup-head">
        <div className="fpp-label-row">
          <label className="center-info-popup-toggle" htmlFor="center-info-popup-enabled">
            <input
              id="center-info-popup-enabled"
              type="checkbox"
              checked={cfg.enabled}
              disabled={disabled}
              onChange={(e) => commit({ ...cfg, enabled: e.target.checked })}
            />
            <span>Center code popup</span>
          </label>
          <InfoTip label="About Center code popup" className="fpp-info">
            When someone clicks Center Code, show these fields (order = display order). Grid can pin
            selected fields to a full row; the rest stay two-column. List is always one column.
          </InfoTip>
        </div>
      </div>

      {cfg.enabled ? (
        options.length === 0 ? (
          <p className="center-info-popup-empty">Add fields on this page first.</p>
        ) : (
          <div className="center-info-popup-body">
            <div className="center-info-popup-layout" role="group" aria-label="Popup layout">
              <span className="center-info-popup-layout-label">Layout</span>
              <div className="center-info-popup-layout-tabs">
                <button
                  type="button"
                  className={`center-info-popup-layout-tab${cfg.layout === 'grid' ? ' is-active' : ''}`}
                  disabled={disabled}
                  aria-pressed={cfg.layout === 'grid'}
                  onClick={() => setLayout('grid')}
                >
                  <LayoutGrid size={14} strokeWidth={2.2} aria-hidden="true" />
                  Grid
                </button>
                <button
                  type="button"
                  className={`center-info-popup-layout-tab${cfg.layout === 'list' ? ' is-active' : ''}`}
                  disabled={disabled}
                  aria-pressed={cfg.layout === 'list'}
                  onClick={() => setLayout('list')}
                >
                  <List size={14} strokeWidth={2.2} aria-hidden="true" />
                  List
                </button>
              </div>
            </div>

            <MultiSelectDropdown
              id="center-info-popup-fields"
              portal
              disabled={disabled}
              value={cfg.fieldKeys}
              options={selectOptions}
              placeholder="Select fields…"
              ariaLabel="Fields shown in Center code popup"
              onChange={setFieldKeys}
            />

            {selected.length > 0 ? (
              <ol className="center-info-popup-selected" aria-label="Popup field order">
                {selected.map((opt, idx) => (
                  <li
                    key={opt.key}
                    className={`${dragKey === opt.key ? 'is-dragging' : ''}${
                      overKey === opt.key && dragKey && dragKey !== opt.key ? ' is-drop-target' : ''
                    }${cfg.layout === 'grid' && fullRowSet.has(opt.key) ? ' is-full-row' : ''}`}
                    onDragOver={(e) => {
                      if (disabled || !dragKey) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (overKey !== opt.key) setOverKey(opt.key);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      dropOn(opt.key);
                    }}
                  >
                    {selected.length > 1 && !disabled ? (
                      <button
                        type="button"
                        className="center-info-popup-grip"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', opt.key);
                          setDragKey(opt.key);
                        }}
                        onDragEnd={() => {
                          setDragKey(null);
                          setOverKey(null);
                        }}
                        aria-label={`Drag to reorder ${opt.label}`}
                        title="Drag to reorder"
                      >
                        <GripVertical size={15} strokeWidth={2} aria-hidden="true" />
                      </button>
                    ) : null}
                    <span className="center-info-popup-idx" aria-hidden="true">
                      {idx + 1}
                    </span>
                    <span className="center-info-popup-name" title={`${opt.label} · ${opt.key}`}>
                      {opt.label}
                    </span>
                    {cfg.layout === 'grid' ? (
                      <button
                        type="button"
                        className={`center-info-popup-icon-btn${
                          fullRowSet.has(opt.key) ? ' is-active' : ''
                        }`}
                        disabled={disabled}
                        onClick={() => toggleFullRow(opt.key)}
                        aria-pressed={fullRowSet.has(opt.key)}
                        aria-label={
                          fullRowSet.has(opt.key)
                            ? `Use half row for ${opt.label}`
                            : `Use full row for ${opt.label}`
                        }
                        title={
                          fullRowSet.has(opt.key)
                            ? 'Full row — click for half'
                            : 'Half row — click for full'
                        }
                      >
                        <Rows2 size={13} strokeWidth={2.2} aria-hidden="true" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="center-info-popup-icon-btn is-danger"
                      disabled={disabled}
                      onClick={() => removeKey(opt.key)}
                      aria-label={`Remove ${opt.label}`}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        )
      ) : null}
    </section>
  );
}
