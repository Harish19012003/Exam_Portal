import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import { uniqueSelectOptions } from './importFieldsFromTabModalLabels';

/**
 * Inline searchable picker for Unique-import calculations.
 * Avoids the portaled SearchableSelect (search was not filtering there).
 */
export const CalcFieldPicker = ({
  value = '',
  options = [],
  onChange,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  ariaLabel = 'Pick field',
  allowClear = false,
}) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [menuPos, setMenuPos] = useState(null);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const inputRef = useRef(null);

  const safeOptions = useMemo(() => {
    const list = uniqueSelectOptions(options);
    const v = String(value || '').trim();
    // Keep a saved key visible even if the current FROM source no longer lists it.
    if (v && !list.some((o) => o.value === v)) {
      return [...list, { value: v, label: `${v} (saved)` }];
    }
    return list;
  }, [options, value]);
  const selected = safeOptions.find((o) => o.value === value) || null;
  const needle = q.trim().toLowerCase();
  const filtered = !needle
    ? safeOptions
    : safeOptions.filter((o) => {
        const hay = `${o.label || ''} ${o.value || ''}`.toLowerCase();
        return hay.includes(needle);
      });

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      const t = e.target;
      if (rootRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
      setQ('');
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      setMenuPos(null);
      return undefined;
    }
    const place = () => {
      const r = triggerRef.current.getBoundingClientRect();
      const width = Math.max(r.width, 240);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const spaceAbove = r.top - 12;
      const maxHeight = Math.max(160, Math.min(300, spaceAbove));
      setMenuPos({
        left,
        width,
        maxHeight,
        bottom: window.innerHeight - r.top + 4,
      });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  useEffect(() => {
    if (open) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 10);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [open]);

  const menu = open && menuPos ? (
    <div
      ref={menuRef}
      className="import-calc-pick-menu is-fixed"
      role="listbox"
      style={menuPos}
    >
      <label className="import-calc-pick-search">
        <Search size={13} aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          autoComplete="off"
        />
        {q ? (
          <button
            type="button"
            className="import-calc-pick-clear"
            onClick={() => {
              setQ('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
          >
            <X size={12} />
          </button>
        ) : null}
      </label>
      <ul className="import-calc-pick-list">
        {allowClear && !needle ? (
          <li>
            <button
              type="button"
              role="option"
              aria-selected={!value}
              className={`import-calc-pick-option${!value ? ' is-selected' : ''}`}
              onClick={() => {
                onChange?.('');
                setOpen(false);
                setQ('');
              }}
            >
              {placeholder}
            </button>
          </li>
        ) : null}
        {filtered.length ? (
          filtered.map((opt) => (
            <li key={opt.value}>
              <button
                type="button"
                role="option"
                aria-selected={opt.value === value}
                className={`import-calc-pick-option${opt.value === value ? ' is-selected' : ''}`}
                onClick={() => {
                  onChange?.(opt.value);
                  setOpen(false);
                  setQ('');
                }}
              >
                {opt.label}
              </button>
            </li>
          ))
        ) : (
          <li className="import-calc-pick-empty">
            {needle ? `No matches for “${q.trim()}”` : 'No options'}
          </li>
        )}
      </ul>
    </div>
  ) : null;

  return (
    <div className={`import-calc-pick${open ? ' is-open' : ''}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="import-calc-pick-trigger"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => {
          setOpen((v) => !v);
          setQ('');
        }}
      >
        <span className={selected ? '' : 'is-placeholder'}>
          {selected?.label || placeholder}
        </span>
      </button>
      {menu ? createPortal(menu, document.body) : null}
    </div>
  );
};