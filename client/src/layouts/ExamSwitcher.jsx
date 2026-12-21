import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { examPath } from '../pages/exams/examUrl';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useExamTableConfig, useExamsList } from '../hooks/useExamsQuery';
import { buildExamLabel, pick } from '../pages/exams/examLabel';
import {
  classifyExamScheduleWindow,
  EXAM_SWITCHER_WINDOWS,
  resolveExamScheduleFields,
} from '../pages/exams/examDateWindow';
import { isBioMetricService, isVerificationService } from '../utils/bioService';
import { serviceHue } from '../utils/serviceTone';

const STALE_MS = 60 * 1000;
const NO_EXAMS = [];
const NO_FIELDS = [];

/** Trigger label arrives pre-built: "UPPSC (Bio-Metric - CODE)" → { name, service }. */
const parseExamLabel = (label) => {
  const raw = String(label || '').trim();
  const m = raw.match(/^(.*?)\s*\((.+)\)$/);
  if (!m) return { name: raw, service: '' };
  return { name: m[1].trim(), service: m[2].split(' - ')[0].trim() };
};

const escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Highlight query matches inside a plain string (safe: text nodes only). */
export const Highlight = ({ text, query }) => {
  const value = String(text || '');
  const q = String(query || '').trim();
  if (!q || !value) return value;
  const parts = value.split(new RegExp(`(${escapeRegExp(q)})`, 'ig'));
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={i} className="exam-switcher-mark">
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  );
};

/**
 * Breadcrumb exam picker. On exam pages it navigates to `/exams/:id/...`.
 * On Device Master pass `bioOnly` + `onSelect` to stay on the current path.
 * Lists only Today / Upcoming / Last 7 days (scheduleRole fields), grouped.
 */
export const ExamSwitcher = ({
  examId,
  label,
  bioOnly = false,
  filterExam,
  onSelect,
  emptyLabel = 'No Today, Upcoming, or Last 7 days exams.',
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const listId = useId();
  const rootRef = useRef(null);
  const searchRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  // Shared exams cache (same key as the Exams page). Loads on first open; refreshes on open when older than a minute.
  const examsQuery = useExamsList({ enabled: open, staleTime: STALE_MS });
  const configQuery = useExamTableConfig({ enabled: open, staleTime: STALE_MS });
  const rows = examsQuery.data ?? NO_EXAMS;
  const formFields = configQuery.data?.fields ?? NO_FIELDS;
  const loading = examsQuery.isLoading || (open && configQuery.isLoading && !formFields.length);
  const error = examsQuery.error
    ? examsQuery.error.response?.data?.message || 'Could not load the exams.'
    : configQuery.error
      ? configQuery.error.response?.data?.message || 'Could not load exam schedule fields.'
      : '';

  // Name on top, service + code underneath; only Today / Upcoming / Last 7 days.
  const exams = useMemo(() => {
    const mapped = rows
      .map((exam) => {
        const values = exam?.values || {};
        const windowId = classifyExamScheduleWindow(values, formFields);
        if (!windowId) return null;
        return {
          id: String(exam.id),
          name: pick(values, ['exam_name', 'name', 'title']) || 'Untitled exam',
          service: pick(values, ['service']),
          code: pick(values, ['project_code']),
          label: buildExamLabel(exam),
          windowId,
          raw: exam,
        };
      })
      .filter(Boolean)
      .filter((e) => {
        if (typeof filterExam === 'function') return filterExam(e.raw);
        if (bioOnly) return isBioMetricService(e.service);
        return true;
      })
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) ||
          a.label.localeCompare(b.label),
      );
    return mapped;
  }, [rows, formFields, bioOnly, filterExam]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    window.setTimeout(() => searchRef.current?.focus(), 30);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open]);

  const currentExam = useMemo(() => parseExamLabel(label), [label]);
  const currentId = String(examId || '');

  /** Flat list for keyboard nav + search; current exam pinned to top of its group only. */
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? exams.filter((e) => {
          const hay = `${e.name} ${e.service} ${e.code} ${e.label}`.toLowerCase();
          return hay.includes(q);
        })
      : exams;
  }, [exams, query]);

  const grouped = useMemo(() => {
    const byWindow = { today: [], upcoming: [], last7: [] };
    visible.forEach((e) => {
      if (byWindow[e.windowId]) byWindow[e.windowId].push(e);
    });
    // Keep the open exam first inside its section.
    if (currentId) {
      EXAM_SWITCHER_WINDOWS.forEach(({ id }) => {
        const list = byWindow[id];
        const cur = list.find((e) => e.id === currentId);
        if (cur) byWindow[id] = [cur, ...list.filter((e) => e.id !== currentId)];
      });
    }
    return EXAM_SWITCHER_WINDOWS.map((w) => ({
      ...w,
      exams: byWindow[w.id] || [],
    })).filter((g) => g.exams.length > 0);
  }, [visible, currentId]);

  /** Flat order matching on-screen items (for ↑↓ / Enter). */
  const flatVisible = useMemo(() => grouped.flatMap((g) => g.exams), [grouped]);

  useEffect(() => {
    const idx = flatVisible.findIndex((e) => e.id === currentId);
    setActive(idx >= 0 ? idx : 0);
  }, [query, open, flatVisible, currentId]);

  /** Same sub-tab as now; bio-only tabs fall back to Center list for non-bio exams. */
  const pathForExam = (id) => {
    let nextTab = location.pathname.replace(/\/$/, '').split('/')[3] || 'center-list';
    if (nextTab === 'tv-data' || nextTab === 'bio-address' || nextTab === 'op-guard-list') {
      const dest =
        flatVisible.find((e) => e.id === id) ||
        rows.find((e) => String(e?.id || '') === String(id));
      const service =
        dest?.service || pick(dest?.raw?.values || dest?.values || {}, ['service']);
      if (nextTab === 'op-guard-list' ? isVerificationService(service) : !isBioMetricService(service)) {
        nextTab = 'center-list';
      }
    }
    return examPath(id, nextTab);
  };

  /**
   * Exam pages: plain click / Enter → new tab; Ctrl/Cmd-click → switch here.
   * Device Master (`onSelect`): always stays on this page (picker only changes exam id).
   */
  const choose = (id, { sameTab = false } = {}) => {
    setOpen(false);
    if (id === currentId) return;
    if (typeof onSelect === 'function') {
      onSelect(id);
      return;
    }
    const path = pathForExam(id);
    if (sameTab) {
      navigate(path);
      return;
    }
    window.open(path, '_blank', 'noopener,noreferrer');
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (query) {
        setQuery('');
        return;
      }
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(flatVisible.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && flatVisible[active]) {
      e.preventDefault();
      choose(flatVisible[active].id, { sameTab: e.metaKey || e.ctrlKey });
    }
  };

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open, listId]);

  const indexById = useMemo(() => {
    const map = new Map();
    flatVisible.forEach((e, i) => map.set(e.id, i));
    return map;
  }, [flatVisible]);

  return (
    <div className="exam-switcher" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        type="button"
        className={`exam-switcher-trigger${open ? ' open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Pick another exam — opens in a new tab (Ctrl/Cmd-click to switch here)"
      >
        <span className="exam-switcher-label" title={label}>
          {currentExam.name || label}
        </span>
        {currentExam.service && (
          <span
            className="exam-switcher-svc exam-switcher-svc--trigger"
            style={{ '--svc-h': serviceHue(currentExam.service) }}
          >
            {currentExam.service}
          </span>
        )}
        <ChevronDown size={15} className="exam-switcher-chevron" aria-hidden="true" />
      </button>

      {open && (
        <div className="exam-switcher-menu" role="presentation">
          <div className="exam-switcher-search">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, service, or code…"
              aria-label="Search exams"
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
          <div className="exam-switcher-list" role="listbox" id={listId} aria-label="Exams">
            {loading && !exams.length ? (
              <div className="exam-switcher-empty">Loading exams…</div>
            ) : error ? (
              <div className="exam-switcher-empty exam-switcher-error">{error}</div>
            ) : flatVisible.length === 0 ? (
              <div className="exam-switcher-empty">
                {query
                  ? 'No exams match your search.'
                  : !resolveExamScheduleFields(formFields)
                    ? 'Map Schedule start/end on exam fields to use this switcher.'
                    : emptyLabel}
              </div>
            ) : (
              grouped.map((group) => (
                <div key={group.id} className="exam-switcher-group" role="group" aria-label={group.label}>
                  <div className="exam-switcher-group-label">{group.label}</div>
                  {group.exams.map((exam) => {
                    const i = indexById.get(exam.id) ?? 0;
                    const current = exam.id === currentId;
                    const focused = i === active;
                    return (
                      <button
                        key={exam.id}
                        id={`${listId}-${i}`}
                        type="button"
                        role="option"
                        aria-selected={current}
                        className={`exam-switcher-item${current ? ' current' : ''}${focused ? ' active' : ''}`}
                        style={{ '--svc-h': serviceHue(exam.service) }}
                        title={`${exam.label} — opens in a new tab (Ctrl/Cmd-click to switch here)`}
                        onMouseEnter={() => setActive(i)}
                        onClick={(e) => {
                          e.preventDefault();
                          choose(exam.id, { sameTab: e.metaKey || e.ctrlKey });
                        }}
                        onAuxClick={(e) => {
                          // Middle-click → new tab (same as plain click).
                          if (e.button !== 1) return;
                          e.preventDefault();
                          choose(exam.id, { sameTab: false });
                        }}
                      >
                        <span className="exam-switcher-item-text">
                          <span className="exam-switcher-item-top">
                            <span className="exam-switcher-item-name">
                              <Highlight text={exam.name} query={query} />
                            </span>
                            {exam.service ? (
                              <span className="exam-switcher-svc">
                                <Highlight text={exam.service} query={query} />
                              </span>
                            ) : null}
                          </span>
                          {exam.code ? (
                            <span className="exam-switcher-item-code">
                              <Highlight text={exam.code} query={query} />
                            </span>
                          ) : null}
                        </span>
                        <span className="exam-switcher-check" aria-hidden="true">
                          {current ? <Check size={16} strokeWidth={2.5} /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
          {!loading && !error && exams.length > 0 && (
            <div className="exam-switcher-foot">
              <span>
                {query ? `${flatVisible.length} of ${exams.length}` : exams.length} exam
                {exams.length === 1 ? '' : 's'}
              </span>
              <span className="exam-switcher-keys" aria-hidden="true">
                <kbd>↑</kbd>
                <kbd>↓</kbd> · <kbd>↵</kbd> new tab · <kbd>⌃</kbd>
                <kbd>↵</kbd> here · <kbd>esc</kbd>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
