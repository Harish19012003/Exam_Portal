import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { DEFAULT_EXAM_VIEW, examViewLabel } from '@exam-view/shared';
import { Highlight } from '../../layouts/ExamSwitcher';
import { serviceHue } from '../../utils/serviceTone';

const MENU_WIDTH = 440;
const MENU_GAP = 8;

/**
 * Preset editor title: shows the full preset name and opens a searchable list of every preset
 * (same look as the exam switcher). `value` is the current preset id, or 'new' while creating.
 * Pass `labelView` for Device Master (or other) page labels instead of exam pages.
 */
export const PresetSwitcher = ({
  value,
  title,
  presets = [],
  onSelect,
  disabled = false,
  labelView = examViewLabel,
  defaultView = DEFAULT_EXAM_VIEW,
  showService = true,
}) => {
  const listId = useId();
  const rootRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0, width: MENU_WIDTH });

  const items = useMemo(
    () =>
      [...presets]
        .map((p) => ({
          id: String(p.id),
          name: String(p.name || 'Untitled preset'),
          service: showService ? String(p.serviceValue || '') : '',
          page: labelView(p.view || defaultView),
          fields: Array.isArray(p.fields) ? p.fields.length : p.fieldCount ?? 0,
        }))
        .sort(
          (a, b) =>
            a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) ||
            a.service.localeCompare(b.service) ||
            a.page.localeCompare(b.page),
        ),
    [presets, labelView, defaultView, showService],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => `${it.name} ${it.service} ${it.page}`.toLowerCase().includes(q));
  }, [items, query]);

  const placeMenu = () => {
    const el = rootRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(MENU_WIDTH, window.innerWidth - 16);
    let left = r.left;
    if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - width);
    if (left < 8) left = 8;
    setMenuPos({ top: r.bottom + MENU_GAP, left, width });
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    placeMenu();
    const onReposition = () => placeMenu();
    window.addEventListener('resize', onReposition);
    // Capture scroll from any ancestor so the menu stays under the trigger.
    window.addEventListener('scroll', onReposition, true);
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    setQuery('');
    const idx = items.findIndex((it) => it.id === String(value));
    setActive(idx >= 0 ? idx : 0);
    const t = window.setTimeout(() => searchRef.current?.focus(), 30);
    const onPointer = (e) => {
      const inTrigger = rootRef.current?.contains(e.target);
      const inMenu = menuRef.current?.contains(e.target);
      if (!inTrigger && !inMenu) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onPointer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open, listId]);

  const choose = (id) => {
    setOpen(false);
    if (id !== String(value)) onSelect?.(id);
  };

  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(visible.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && visible[active]) {
      e.preventDefault();
      choose(visible[active].id);
    }
  };

  const menu = open
    ? createPortal(
        <div
          ref={menuRef}
          className="exam-switcher-menu fpe-preset-switcher-menu"
          role="presentation"
          style={{
            position: 'fixed',
            top: menuPos.top,
            left: menuPos.left,
            width: menuPos.width,
            maxWidth: '92vw',
            zIndex: 1200,
          }}
          onKeyDown={onKeyDown}
        >
          <div className="exam-switcher-search">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, service or page…"
              aria-label="Search presets"
              aria-controls={listId}
              autoComplete="off"
              spellCheck={false}
            />
            {query ? (
              <button
                type="button"
                className="exam-switcher-clear"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>

          <div className="exam-switcher-list" role="listbox" id={listId} aria-label="Service presets">
            {value === 'new' && !query && (
              <div className="fpe-switch-new" aria-hidden="true">
                <span className="fpe-switch-new-dot" />
                Creating a new preset — pick one below to edit it instead
              </div>
            )}
            {visible.length === 0 ? (
              <div className="exam-switcher-empty">
                {query ? 'No presets match your search.' : 'No presets yet.'}
              </div>
            ) : (
              visible.map((it, i) => {
                const current = it.id === String(value);
                return (
                  <button
                    key={it.id}
                    id={`${listId}-${i}`}
                    type="button"
                    role="option"
                    aria-selected={current}
                    className={`exam-switcher-item${current ? ' current' : ''}${i === active ? ' active' : ''}`}
                    style={{ '--svc-h': serviceHue(it.service) }}
                    title={`${it.name} · ${it.service || 'No service'} · ${it.page}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(it.id)}
                  >
                    <span className="exam-switcher-item-text">
                      <span className="exam-switcher-item-top">
                        <span className="exam-switcher-item-name">
                          <Highlight text={it.name} query={query} />
                        </span>
                        {it.service ? (
                          <span className="exam-switcher-svc">
                            <Highlight text={it.service} query={query} />
                          </span>
                        ) : null}
                      </span>
                      <span className="exam-switcher-item-code fpe-switch-meta">
                        <Highlight text={it.page} query={query} /> · {it.fields} field
                        {it.fields === 1 ? '' : 's'}
                      </span>
                    </span>
                    <span className="exam-switcher-check" aria-hidden="true">
                      {current ? <Check size={16} strokeWidth={2.5} /> : null}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {items.length > 0 && (
            <div className="exam-switcher-foot">
              <span>
                {query ? `${visible.length} of ${items.length}` : items.length} preset
                {items.length === 1 ? '' : 's'}
              </span>
              <span className="exam-switcher-keys" aria-hidden="true">
                <kbd>↑</kbd>
                <kbd>↓</kbd> move · <kbd>↵</kbd> open
              </span>
            </div>
          )}
        </div>,
        document.body,
      )
    : null;

  return (
    <div className="exam-switcher fpe-preset-switcher" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        type="button"
        className={`fpe-switch-trigger${open ? ' open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={`${title} — switch preset`}
      >
        <span className="fpe-switch-name">{title}</span>
        <ChevronDown size={16} strokeWidth={2.25} className="fpe-switch-chevron" aria-hidden="true" />
      </button>
      {menu}
    </div>
  );
};
