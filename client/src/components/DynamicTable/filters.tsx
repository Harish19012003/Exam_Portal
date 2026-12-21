import { useEffect, useMemo, useState } from 'react';
import { isFieldColumn } from './types';
import type { FilterComponentProps } from './types';
import { resolveStatusColors } from './utils';
import { filterOptionLabel, isFilterBlankValue } from '../DynamicData/filterOptions';
import { assigneeFieldShowsCode, getAssigneeLabel } from './editors/assigneeLabels';

const LOOKS_LIKE_USER_ID =
  /^(?:[a-f0-9]{24}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Show search in multi-checkbox filters once the list is this long (same idea as SearchableSelect). */
const SET_FILTER_SEARCH_THRESHOLD = 8;

// ─── Shared panel styles ───────────────────────────────────────────────────────

function inputCls(isDarkMode: boolean) {
  return `w-full px-3 py-2 rounded-lg border text-[13px] outline-none transition-all
    focus:ring-2 focus:ring-[#13C296]/20 focus:border-[#13C296]
    ${isDarkMode
      ? 'bg-gray-800 border-gray-700 text-gray-200 placeholder-gray-600'
      : 'bg-white border-gray-200 text-gray-800 placeholder-gray-400'}`;
}

function BtnApply({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex-1 py-1.5 rounded-lg text-[12px] font-bold bg-[#13C296] hover:bg-[#0f9f7a] text-white transition-colors"
    >
      Apply
    </button>
  );
}

function BtnClear({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex-1 py-1.5 rounded-lg text-[12px] font-bold border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
    >
      Clear
    </button>
  );
}

// ─── Text Filter ───────────────────────────────────────────────────────────────

export function TextFilter({ currentFilter, onFilterChange, onClose, isDarkMode }: FilterComponentProps) {
  const cf = currentFilter as any;
  const [value, setValue] = useState<string>(cf?.value ?? '');

  const apply = () => {
    if (!value.trim()) { onFilterChange(null); onClose(); return; }
    onFilterChange({ op: 'contains', value: value.trim() });
    onClose();
  };

  return (
    <div className="flex flex-col gap-2">
      <input
        autoFocus
        value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') apply(); if (e.key === 'Escape') onClose(); }}
        placeholder="Contains…"
        className={inputCls(isDarkMode)}
      />
      <div className="flex gap-2 mt-1">
        <BtnClear onClick={() => { onFilterChange(null); onClose(); }} />
        <BtnApply onClick={apply} />
      </div>
    </div>
  );
}

// ─── Number / Currency Filter ─────────────────────────────────────────────────

export function NumberFilter({ currentFilter, onFilterChange, onClose, isDarkMode }: FilterComponentProps) {
  const cf = currentFilter as any;
  const [min, setMin] = useState<string>(cf?.value != null ? String(cf.value) : '');
  const [max, setMax] = useState<string>(cf?.value2 != null ? String(cf.value2) : '');

  const apply = () => {
    const v1 = min !== '' ? Number(min) : null;
    const v2 = max !== '' ? Number(max) : null;
    if (v1 === null && v2 === null) { onFilterChange(null); onClose(); return; }
    onFilterChange({ op: 'between', value: v1, value2: v2 });
    onClose();
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          type="number"
          placeholder="Min"
          value={min}
          onChange={e => setMin(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') apply(); if (e.key === 'Escape') onClose(); }}
          className={inputCls(isDarkMode)}
          autoFocus
        />
        <input
          type="number"
          placeholder="Max"
          value={max}
          onChange={e => setMax(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') apply(); if (e.key === 'Escape') onClose(); }}
          className={inputCls(isDarkMode)}
        />
      </div>
      <div className="flex gap-2 mt-1">
        <BtnClear onClick={() => { onFilterChange(null); onClose(); }} />
        <BtnApply onClick={apply} />
      </div>
    </div>
  );
}

// ─── Status / Dropdown Filter (multi-checkbox) ─────────────────────────────────

export function SetFilter({
  column,
  currentFilter,
  onFilterChange,
  onClose,
  isDarkMode,
  onDraftSelectionChange,
}: FilterComponentProps) {
  const rawOptions = isFieldColumn(column) ? (column.options ?? []) : [];
  const counts = isFieldColumn(column) ? column.optionCounts : undefined;
  const isAssigneeCol = isFieldColumn(column) && Boolean(column.userTags);
  const withCode = isAssigneeCol ? assigneeFieldShowsCode(column) : true;

  const optionLabel = (opt: string) => {
    if (isFilterBlankValue(opt)) return filterOptionLabel(opt);
    if (isAssigneeCol && LOOKS_LIKE_USER_ID.test(opt)) {
      return getAssigneeLabel(opt, { withCode }) || opt;
    }
    return filterOptionLabel(opt);
  };

  // Hide duplicate 0-count display-name entries when a raw user-ID facet already resolves to that same name.
  const options = useMemo(() => {
    if (!isAssigneeCol || !counts) return rawOptions;
    const resolvedFromIds = new Set<string>();
    rawOptions.forEach((opt) => {
      const s = String(opt);
      if (LOOKS_LIKE_USER_ID.test(s)) {
        const lbl = getAssigneeLabel(s, { withCode });
        if (lbl) resolvedFromIds.add(lbl);
      }
    });
    if (resolvedFromIds.size === 0) return rawOptions;
    return rawOptions.filter((opt) => {
      const s = String(opt);
      if (isFilterBlankValue(s) || LOOKS_LIKE_USER_ID.test(s)) return true;
      const cnt = Object.prototype.hasOwnProperty.call(counts, s) ? counts[s] : 0;
      return !(cnt === 0 && resolvedFromIds.has(s));
    });
  }, [rawOptions, counts, isAssigneeCol, withCode]);

  const cf = currentFilter as any;
  const [selected, setSelected] = useState<string[]>(cf?.value ?? []);
  const [query, setQuery] = useState('');
  const showSearch = options.length >= SET_FILTER_SEARCH_THRESHOLD;
  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => optionLabel(String(opt)).toLowerCase().includes(q));
  }, [options, query, isAssigneeCol, withCode]);

  useEffect(() => {
    onDraftSelectionChange?.(selected.length, options.length);
  }, [selected, options.length, onDraftSelectionChange]);

  const toggle = (opt: string) => {
    setSelected(prev =>
      prev.includes(opt) ? prev.filter(s => s !== opt) : [...prev, opt]
    );
  };

  const apply = () => {
    if (!selected.length) { onFilterChange(null); onClose(); return; }
    onFilterChange({ op: 'in', value: selected });
    onClose();
  };

  return (
    <div className="flex flex-col gap-1">
      {showSearch && (
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              if (query) {
                e.stopPropagation();
                setQuery('');
              } else {
                onClose();
              }
            }
          }}
          placeholder="Search options…"
          aria-label={`Search ${column.label} options`}
          className={inputCls(isDarkMode)}
        />
      )}
      <div className="max-h-[160px] overflow-y-auto flex flex-col gap-0.5">
        {filteredOptions.length === 0 ? (
          <p className={`px-2 py-2 text-[12px] ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
            {query.trim() ? 'No options match.' : 'No options.'}
          </p>
        ) : (
          filteredOptions.map(opt => {
            const blank = isFilterBlankValue(opt);
            const colors = blank ? null : resolveStatusColors(opt);
            const isChecked = selected.includes(opt);
            const label = optionLabel(String(opt));
            const count =
              counts && Object.prototype.hasOwnProperty.call(counts, opt)
                ? counts[opt]
                : counts
                  ? 0
                  : undefined;
            const aria = count != null ? `${label}, ${count}` : label;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => toggle(opt)}
                className={`flex w-full items-center gap-2.5 px-2 py-1.5 rounded-lg text-left transition-colors
                  ${isDarkMode ? 'hover:bg-gray-800' : 'hover:bg-gray-50'}`}
                aria-pressed={isChecked}
                aria-label={aria}
              >
                <span
                  className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border transition-colors
                    ${isChecked
                      ? 'border-[#13C296] bg-[#13C296]'
                      : isDarkMode
                        ? 'border-gray-600 bg-gray-800'
                        : 'border-gray-300 bg-white'}`}
                  aria-hidden="true"
                >
                  {isChecked && (
                    <svg className="h-3 w-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </span>
                {colors ? (
                  <span className={`min-w-0 flex-1 flex items-center gap-1.5 text-[12px] font-semibold
                    ${isDarkMode ? colors.dark : colors.light} px-2 py-0.5 rounded-full`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${colors.dot}`} />
                    <span className="truncate">{label}</span>
                  </span>
                ) : (
                  <span
                    className={`min-w-0 flex-1 truncate text-[13px] ${
                      blank
                        ? isDarkMode
                          ? 'italic text-gray-500'
                          : 'italic text-gray-400'
                        : isDarkMode
                          ? 'text-gray-300'
                          : 'text-gray-700'
                    }`}
                  >
                    {label}
                  </span>
                )}
                {count != null && (
                  <span
                    className={`flex-shrink-0 tabular-nums text-[11px] font-semibold ${
                      isDarkMode ? 'text-gray-500' : 'text-gray-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
      <div className="flex gap-2 mt-2">
        <BtnClear onClick={() => { onFilterChange(null); onClose(); }} />
        <BtnApply onClick={apply} />
      </div>
    </div>
  );
}

// ─── Date Filter ──────────────────────────────────────────────────────────────

export function DateFilter({ currentFilter, onFilterChange, onClose, isDarkMode }: FilterComponentProps) {
  const cf = currentFilter as any;
  const [from, setFrom] = useState<string>(cf?.value ?? '');
  const [to, setTo] = useState<string>(cf?.value2 ?? '');

  const apply = () => {
    if (!from && !to) { onFilterChange(null); onClose(); return; }
    onFilterChange({ op: 'between', value: from || null, value2: to || null } as any);
    onClose();
  };

  return (
    <div className="flex flex-col gap-2">
      <div>
        <label className={`text-[11px] font-bold mb-1 block ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>From</label>
        <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={inputCls(isDarkMode)} autoFocus />
      </div>
      <div>
        <label className={`text-[11px] font-bold mb-1 block ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>To</label>
        <input type="date" value={to} onChange={e => setTo(e.target.value)} className={inputCls(isDarkMode)} />
      </div>
      <div className="flex gap-2 mt-1">
        <BtnClear onClick={() => { onFilterChange(null); onClose(); }} />
        <BtnApply onClick={apply} />
      </div>
    </div>
  );
}

// ─── Boolean Filter ───────────────────────────────────────────────────────────

export function BooleanFilter({ currentFilter, onFilterChange, onClose, isDarkMode }: FilterComponentProps) {
  const cf = currentFilter as any;
  const [val, setVal] = useState<'true' | 'false' | ''>(
    cf?.value === true ? 'true' : cf?.value === false ? 'false' : ''
  );

  const apply = () => {
    if (val === '') { onFilterChange(null); onClose(); return; }
    onFilterChange({ op: 'equals', value: val === 'true' });
    onClose();
  };

  const base = `px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors flex-1 text-center
    ${isDarkMode ? 'border-gray-700' : 'border-gray-200'}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {(['', 'true', 'false'] as const).map(v => (
          <button
            key={v}
            onClick={() => setVal(v)}
            className={base + ' ' + (val === v
              ? 'bg-[#13C296] text-white border-[#13C296]'
              : (isDarkMode ? 'text-gray-300 hover:bg-gray-800' : 'text-gray-600 hover:bg-gray-50'))}
          >
            {v === '' ? 'Any' : v === 'true' ? 'Yes' : 'No'}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <BtnClear onClick={() => { onFilterChange(null); onClose(); }} />
        <BtnApply onClick={apply} />
      </div>
    </div>
  );
}

// ─── Filter Dispatcher ────────────────────────────────────────────────────────

export function FilterUI(props: FilterComponentProps) {
  const { column } = props;
  // Per-field override: any type can filter as a multi-select of table values.
  if (isFieldColumn(column) && column.filterAsList) {
    return <SetFilter {...props} />;
  }
  const dt = isFieldColumn(column) ? column.dataType : 'text';

  switch (dt) {
    case 'number':
    case 'currency':
    case 'percent':
      return <NumberFilter {...props} />;
    case 'status':
    case 'dropdown':
    case 'select':
    case 'multiselect':
    case 'tags':
      return <SetFilter {...props} />;
    case 'date':
    case 'datetime':
      return <DateFilter {...props} />;
    case 'boolean':
      return <BooleanFilter {...props} />;
    default:
      return <TextFilter {...props} />;
  }
}
