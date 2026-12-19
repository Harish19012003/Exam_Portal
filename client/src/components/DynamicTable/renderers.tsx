import { useRef, useState } from 'react';
import { isCompositeColumn, isFieldColumn } from './types';
import type { CellRendererProps, ColumnConfig, CompositeColumnDef, AttachmentItem } from './types';
import { useCenterInfoClick } from './CenterInfoClickContext';
import { resolveStatusColors, avatarColor, countryToFlag, formatCurrency, formatDate, formatDatetime, formatTime, formatNumber, getInitials } from './utils';
import { evaluateFormulaHelper, normalizeFormulaResult } from './utils/evaluateFormula';
import { Icon } from '@iconify/react';
import { SafeIcon } from '../../icons/SafeIcon';
import { assigneeFieldShowsCode, getAssigneeLabel } from './editors/assigneeLabels';

export { evaluateFormulaHelper } from './utils/evaluateFormula';

// ─── Dynamic Badge Colors ─────────────────────────────────────────────────────

const getBadgeColors = (text: string, isDarkMode: boolean) => {
  const hash = Array.from(String(text)).reduce((acc, char) => acc + char.charCodeAt(0), 0);
  
  const lightColors = [
    'bg-indigo-50 text-indigo-700 border-indigo-200',
    'bg-pink-50 text-pink-700 border-pink-200',
    'bg-teal-50 text-teal-700 border-teal-200',
    'bg-amber-50 text-amber-700 border-amber-200',
    'bg-emerald-50 text-emerald-700 border-emerald-200',
    'bg-blue-50 text-blue-700 border-blue-200',
  ];
  
  const darkColors = [
    'bg-indigo-950/40 text-indigo-300 border-indigo-800/50',
    'bg-pink-950/40 text-pink-300 border-pink-800/50',
    'bg-teal-950/40 text-teal-300 border-teal-800/50',
    'bg-amber-950/40 text-amber-300 border-amber-800/50',
    'bg-emerald-950/40 text-emerald-300 border-emerald-800/50',
    'bg-blue-950/40 text-blue-300 border-blue-800/50',
  ];

  return isDarkMode ? darkColors[hash % darkColors.length] : lightColors[hash % lightColors.length];
};

// ─── Status Badge ─────────────────────────────────────────────────────────────

export function StatusBadge({ value, isDarkMode }: { value: string; isDarkMode?: boolean }) {
  // Colored pill chip (not plain text) — Exam Day tones use Status Colors theme CSS vars.
  const raw = String(value ?? '').trim();
  const tone = raw.toLowerCase();
  const themed = tone === 'completed' || tone === 'partial' || tone === 'pending';
  const colors = resolveStatusColors(value);
  const label = themed ? tone.charAt(0).toUpperCase() + tone.slice(1) : raw;
  const fallbackChip = colors
    ? isDarkMode
      ? colors.dark
      : colors.light
    : isDarkMode
      ? 'bg-gray-800 text-gray-300'
      : 'bg-gray-100 text-gray-600';
  const fallbackDot = colors?.dot ?? 'bg-gray-400';

  return (
    <span
      className={`dt-status-badge inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold capitalize select-none ${
        themed ? '' : fallbackChip
      }`}
      data-status={themed ? tone : undefined}
      aria-label={`Status: ${raw}`}
      title={raw}
    >
      <span
        className={`dt-status-dot h-1.5 w-1.5 rounded-full flex-shrink-0 ${themed ? '' : fallbackDot}`}
        data-status={themed ? tone : undefined}
        aria-hidden="true"
      />
      <span className="truncate">{label}</span>
    </span>
  );
}

// ─── Composite Renderer ───────────────────────────────────────────────────────

export function CompositeCell({
  column,
  row,
  allColumns,
  isDarkMode,
}: {
  column: CompositeColumnDef;
  row: CellRendererProps['row'];
  allColumns?: ColumnConfig[];
  isDarkMode: boolean;
}) {
  const avatarPart  = column.composedOf.find(c => c.role === 'avatar');
  const iconPart    = column.composedOf.find(c => c.role === 'icon');
  const primaryPart = column.composedOf.find(c => c.role === 'primary');
  const secondaryPart = column.composedOf.find(c => c.role === 'secondary');
  const tertiaryPart = column.composedOf.find(c => c.role === 'tertiary');
  const badgePart   = column.composedOf.find(c => c.role === 'badge');
  const prefixPart  = column.composedOf.find(c => c.role === 'prefix');
  const suffixPart  = column.composedOf.find(c => c.role === 'suffix');


  const leftIcon = avatarPart ?? iconPart;
  const primaryVal = primaryPart ? String(row.values[primaryPart.field] ?? '') : '';
  const secondaryVal = secondaryPart ? String(row.values[secondaryPart.field] ?? '') : '';
  const tertiaryVal = tertiaryPart ? String(row.values[tertiaryPart.field] ?? '') : '';
  const badgeVal = badgePart ? String(row.values[badgePart.field] ?? '') : '';
  const prefixVal = prefixPart ? String(row.values[prefixPart.field] ?? '') : '';
  const suffixVal = suffixPart ? String(row.values[suffixPart.field] ?? '') : '';
  
  const iconRawVal = iconPart ? String(row.values[iconPart.field] ?? '') : '';
  const iconCol = iconPart && allColumns ? allColumns.find(c => c.key === iconPart.field) : null;

  return (
    <div className="flex items-center gap-2.5 w-full min-w-0">
      {/* Avatar / Icon */}
      {leftIcon && (
        avatarPart ? (
          <AvatarCell
            src={String(row.values[avatarPart.field] ?? '')}
            name={primaryVal}
            isDarkMode={isDarkMode}
          />
        ) : (
          <span className="text-xl flex-shrink-0 leading-none select-none flex items-center justify-center" aria-hidden="true">
            {iconCol && isFieldColumn(iconCol) && iconCol.dataType === 'icon' ? (
              iconRawVal.includes(':') ? (
                <SafeIcon icon={iconRawVal} className={`w-5 h-5 ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`} />
              ) : (
                iconRawVal
              )
            ) : (
              countryToFlag(iconRawVal)
            )}
          </span>
        )
      )}

      {/* Stacked text */}
      <div className="min-w-0 flex-1 overflow-hidden">
        {(primaryPart || prefixPart || suffixPart) && (
          <div className="flex items-baseline gap-1.5 min-w-0 truncate">
            {prefixPart && prefixVal && (
              <span className={`text-[11px] font-medium flex-shrink-0 max-w-[80px] truncate ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                {prefixVal}
              </span>
            )}
            {primaryPart && (
              <span className={`font-semibold text-[13px] truncate ${isDarkMode ? 'text-gray-400' : 'text-gray-900'}`}>
                {primaryVal}
              </span>
            )}
            {suffixPart && suffixVal && (
              <span className={`text-[11px] font-medium flex-shrink-0 max-w-[80px] truncate ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                {suffixVal}
              </span>
            )}
          </div>
        )}
        
        {(secondaryPart || badgePart) && (
          <div className="flex items-center gap-2 mt-0.5 min-w-0">
            {secondaryPart && (
              <span className={`text-[11px] truncate ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                {secondaryVal}
              </span>
            )}
            {badgePart && badgeVal && (
              <span className={`px-2 py-[2px] rounded-full text-[9px] font-bold tracking-wide flex-shrink-0 max-w-[100px] truncate border ${getBadgeColors(badgeVal, isDarkMode)}`}>
                {badgeVal}
              </span>
            )}
          </div>
        )}
        
        {tertiaryPart && tertiaryVal && (
          <div className={`text-[10px] truncate mt-0.5 ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
            {tertiaryVal}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Avatar Cell ───────────────────────────────────────────────────────────────

function AvatarCell({ src, name, isDarkMode }: { src: string; name: string; isDarkMode: boolean }) {
  const bg = avatarColor(name);
  const initials = getInitials(name);
  const borderColor = isDarkMode ? '#111827' : '#ffffff';

  return (
    <div
      className="w-9 h-9 rounded-full flex-shrink-0 overflow-hidden flex items-center justify-center text-white text-[12px] font-bold select-none"
      style={{
        backgroundColor: bg,
        outline: `2.5px solid ${borderColor}`,
        outlineOffset: '-1px',
      }}
      aria-label={name}
    >
      {src ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
            (e.currentTarget.nextElementSibling as HTMLElement)?.classList.remove('hidden');
          }}
        />
      ) : null}
      <span className={src ? 'hidden' : ''}>{initials}</span>
    </div>
  );
}

// ─── Cell Renderer (main dispatcher) ─────────────────────────────────────────

const PHONE_ACTIONS_WIDTH = 44;

/**
 * Phone cell. On hover the WhatsApp / copy buttons appear to the right of the number when the
 * column has room for them; in a narrow column they overlay the end of the number instead.
 */
function PhoneCell({ str, isDarkMode }: { str: string; isDarkMode: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [actionsLeft, setActionsLeft] = useState<number | null>(null);

  const placeActions = () => {
    const root = rootRef.current;
    const text = textRef.current;
    if (!root || !text) return;
    const textEnd = text.offsetLeft + text.scrollWidth;
    const fits = textEnd + 6 + PHONE_ACTIONS_WIDTH <= root.clientWidth;
    setActionsLeft(fits ? textEnd + 6 : null);
  };

  const inline = actionsLeft !== null;

  return (
    <div
      ref={rootRef}
      onMouseEnter={placeActions}
      className="group relative flex items-center gap-1.5 min-w-0"
    >
      <a
        href={`tel:${str.replace(/[^\d+]/g, '')}`}
        onClick={e => e.stopPropagation()}
        className={`inline-flex size-4 flex-shrink-0 items-center justify-center rounded-md transition-colors ${isDarkMode ? 'text-blue-400 hover:bg-gray-700 hover:text-blue-300' : 'text-blue-600 hover:bg-blue-50 hover:text-blue-700'}`}
        title="Call"
      >
        <Icon icon="hugeicons:call" className="size-3.5" aria-hidden="true" />
      </a>
      <span
        ref={textRef}
        className={`min-w-0 truncate text-[13px] font-medium tabular-nums leading-none ${isDarkMode ? 'text-gray-400' : 'text-gray-700'}`}
      >
        {str}
      </span>
      <div
        style={inline ? { left: actionsLeft ?? undefined } : undefined}
        className={`absolute top-1/2 -translate-y-1/2 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto flex items-center gap-0.5 transition-opacity ${inline ? '' : `right-0 ${isDarkMode ? 'bg-[#122420]/95' : 'bg-white/95'}`}`}
      >
        <a
          href={`https://wa.me/${str.replace(/[^\d]/g, '')}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={e => e.stopPropagation()}
          className={`inline-flex size-5 items-center justify-center rounded-md transition-colors ${isDarkMode ? 'hover:bg-gray-700 text-green-400 hover:text-green-300' : 'hover:bg-green-50 text-green-600 hover:text-green-700'}`}
          title="Message on WhatsApp"
        >
          <Icon icon="mdi:whatsapp" className="size-3.5" aria-hidden="true" />
        </a>
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            navigator.clipboard.writeText(str);
          }}
          className={`inline-flex size-5 items-center justify-center rounded-md transition-colors ${isDarkMode ? 'hover:bg-gray-700 text-gray-400 hover:text-gray-200' : 'hover:bg-gray-100 text-gray-500 hover:text-gray-800'}`}
          title="Copy Phone"
        >
          <Icon icon="hugeicons:copy-01" className="size-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function CellRenderer({ value, row, column, allColumns: _allColumns, isDarkMode, onDirectEdit }: CellRendererProps) {
  const onCenterInfoOpen = useCenterInfoClick();

  if (isCompositeColumn(column)) {
    return <CompositeCell column={column} row={row} allColumns={_allColumns} isDarkMode={isDarkMode} />;
  }

  const str = String(value ?? '');

  if (column.dataType === 'formula' && column.formula) {
    const computed = evaluateFormulaHelper(column, row, _allColumns);

    if (computed === undefined) {
      return <span className="text-red-500 text-xs">Error</span>;
    }

    const displayValue = normalizeFormulaResult(column, computed);
    const resultType = column.resultType;
    const displayType =
      resultType && resultType !== 'composite' && resultType !== 'formula'
        ? resultType
        : 'number';

    return (
      <CellRenderer
        value={displayValue}
        row={row}
        column={{ ...column, dataType: displayType }}
        allColumns={_allColumns}
        isDarkMode={isDarkMode}
        onDirectEdit={onDirectEdit}
      />
    );
  }

  switch (column.dataType) {
    case 'text':
      // Formula Max Status (resultType text) and similar → same colored status chips.
      if (str && resolveStatusColors(str)) {
        return <StatusBadge value={str} isDarkMode={isDarkMode} />;
      }
      if (column.openCenterInfo && onCenterInfoOpen && str) {
        return (
          <button
            type="button"
            className={`text-[13px] truncate block max-w-full text-left underline-offset-2 hover:underline ${
              isDarkMode ? 'text-indigo-300' : 'text-indigo-600'
            }`}
            title={str.includes('\n') ? str : str}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const r = e.currentTarget.getBoundingClientRect();
              onCenterInfoOpen(row, {
                top: r.top,
                left: r.left,
                bottom: r.bottom,
                right: r.right,
                width: r.width,
                height: r.height,
              });
            }}
          >
            {str.includes('\n') ? str.replace(/\s*\n+\s*/g, ' ↵ ') : str}
          </button>
        );
      }
      return (
        <div
          className={`text-[13px] truncate block ${isDarkMode ? 'text-gray-400' : 'text-gray-700'}`}
          title={str.includes('\n') ? str : undefined}
        >
          {(str.includes('\n') ? str.replace(/\s*\n+\s*/g, ' ↵ ') : str) || (
            <span className={`italic ${isDarkMode ? 'text-gray-600' : 'text-gray-300'}`}>—</span>
          )}
        </div>
      );

    case 'icon':
      return (
        <div className="flex items-center justify-center w-full">
          {str ? (
            str.includes(':') ? (
              <SafeIcon icon={str} className={`w-5 h-5 ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`} />
            ) : (
              <span className="text-[18px] leading-none">{str}</span>
            )
          ) : (
            <span className={`italic text-[13px] ${isDarkMode ? 'text-gray-600' : 'text-gray-300'}`}>—</span>
          )}
        </div>
      );

    case 'number': {
      // Copy only for longer numbers (IDs / codes) — hide on short counts like 0–9999.
      const numAbs = Math.trunc(Math.abs(Number(value)));
      const digitCount =
        value !== null && value !== undefined && Number.isFinite(numAbs)
          ? String(numAbs).length
          : 0;
      const showCopy = digitCount >= 5;
      return (
        <div className={`group flex items-center gap-1 min-w-0 w-full text-[13px] font-medium tabular-nums ${isDarkMode ? 'text-gray-400' : 'text-gray-700'}`}>
          <span className="min-w-0 truncate">
            {value !== null && value !== undefined ? formatNumber(value) : <span className="text-gray-400">—</span>}
          </span>
          {showCopy && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(String(value)); }}
              className={`flex-shrink-0 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto p-1 -mr-1 rounded-md transition-opacity ${isDarkMode ? 'hover:bg-gray-700 text-gray-400 hover:text-gray-200' : 'hover:bg-gray-100 text-gray-500 hover:text-gray-800'}`}
              title="Copy"
            >
              <Icon icon="hugeicons:copy-01" className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      );
    }

    case 'currency':
      return (
        <span className={`text-[13px] font-semibold tabular-nums ${isDarkMode ? 'text-gray-400' : 'text-gray-800'}`}>
          {value !== null && value !== undefined ? formatCurrency(value) : <span className="text-gray-400">—</span>}
        </span>
      );

    case 'date':
      return (
        <span className={`text-[12px] font-medium ${isDarkMode ? 'text-gray-500' : 'text-gray-600'}`}>
          {value ? formatDate(value) : <span className="text-gray-400">—</span>}
        </span>
      );
      
    case 'datetime':
      return (
        <span className={`text-[12px] font-medium ${isDarkMode ? 'text-gray-500' : 'text-gray-600'}`}>
          {value ? formatDatetime(value) : <span className="text-gray-400">—</span>}
        </span>
      );

    case 'time':
      return (
        <span className={`text-[12px] font-medium tabular-nums ${isDarkMode ? 'text-gray-500' : 'text-gray-600'}`}>
          {value ? formatTime(value) : <span className="text-gray-400">—</span>}
        </span>
      );

    case 'boolean':
      return (
        <div className="w-full flex justify-center">
          <button 
            onClick={onDirectEdit ? (e) => { e.stopPropagation(); onDirectEdit(!value); } : undefined}
            disabled={!onDirectEdit}
            className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#13C296] focus-visible:ring-offset-1 ${isDarkMode ? 'focus-visible:ring-offset-gray-800' : ''} ${value ? 'bg-[#13C296]' : (isDarkMode ? 'bg-gray-700' : 'bg-gray-300')} ${onDirectEdit ? 'cursor-pointer' : 'cursor-default'}`}
            aria-label={`Toggle ${column.label}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${value ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
          </button>
        </div>
      );

    case 'checkbox':
      return (
        <div className="w-full flex justify-center">
          <button
            onClick={onDirectEdit ? (e) => { e.stopPropagation(); onDirectEdit(!value); } : undefined}
            disabled={!onDirectEdit}
            className={`flex items-center justify-center w-5 h-5 rounded border transition-colors outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#13C296] focus-visible:ring-offset-1 ${isDarkMode ? 'focus-visible:ring-offset-gray-800 border-gray-600' : 'border-gray-300'} ${value ? 'bg-[#13C296] border-[#13C296]' : (isDarkMode ? 'bg-gray-800' : 'bg-white')} ${onDirectEdit ? 'cursor-pointer' : 'cursor-default'}`}
            aria-label={`Toggle ${column.label}`}
          >
            {Boolean(value) && (
              <svg className="w-3.5 h-3.5 text-white pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            )}
          </button>
        </div>
      );

    case 'status':
      return str ? <StatusBadge value={str} isDarkMode={isDarkMode} /> : null;

    case 'dropdown': {
      // User-tag Dropdown: same chip + id→name resolve as Multiselect (one person).
      if (isFieldColumn(column) && column.userTags) {
        const raw = str;
        const looksLikeUserId =
          /^[a-f0-9]{24}$/i.test(raw) ||
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);
        const withCode = assigneeFieldShowsCode(column);
        const label = !raw
          ? ''
          : looksLikeUserId
            ? getAssigneeLabel(raw, { withCode }) || '…'
            : raw;
        return label ? (
          <div className="flex flex-wrap gap-1 items-center min-w-0">
            <span
              className={`max-w-full truncate px-1.5 py-0.5 rounded text-[11px] font-medium
              ${isDarkMode ? 'bg-indigo-900/40 text-indigo-300' : 'bg-indigo-50 text-indigo-700'}`}
              title={label}
            >
              {label}
            </span>
          </div>
        ) : null;
      }
      return str ? (
        <span className={`inline-flex px-2 py-0.5 rounded-md text-[12px] font-medium
          ${isDarkMode ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-700'}`}>
          {str}
        </span>
      ) : null;
    }

    case 'multiselect': {
      const tags = Array.isArray(value) ? (value as string[]) : str ? [str] : [];
      const isAssigneeCol = Boolean(isFieldColumn(column) && column.userTags);
      const looksLikeUserId = (s: string) =>
        /^[a-f0-9]{24}$/i.test(s) ||
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
      // Assignee cells store user ids — resolve to names; keep plain option labels as-is.
      const withCode = isAssigneeCol ? assigneeFieldShowsCode(column) : true;
      const labels = tags.map((raw) => {
        const s = String(raw);
        if (!isAssigneeCol && !looksLikeUserId(s)) return s;
        if (!looksLikeUserId(s)) return s; // already a display name from useAssigneeDisplayRows
        return getAssigneeLabel(s, { withCode }) || '…';
      });
      return (
        <div className="flex flex-wrap gap-1 items-center min-w-0">
          {labels.map((t, i) => (
            <span
              key={`${tags[i] || t}-${i}`}
              className={`max-w-full truncate px-1.5 py-0.5 rounded text-[11px] font-medium
              ${isDarkMode ? 'bg-indigo-900/40 text-indigo-300' : 'bg-indigo-50 text-indigo-700'}`}
              title={String(t)}
            >
              {t}
            </span>
          ))}
        </div>
      );
    }

    case 'progress': {
      const pVal = Number(value) || 0;
      return (
        <div className="w-full flex items-center gap-2">
          <div className={`flex-1 h-1.5 rounded-full ${isDarkMode ? 'bg-gray-800' : 'bg-gray-200'} overflow-hidden`}>
            <div className={`h-full rounded-full ${pVal > 80 ? 'bg-emerald-500' : pVal > 40 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${Math.min(100, Math.max(0, pVal))}%` }} />
          </div>
          <span className={`text-[11px] font-medium w-8 text-right tabular-nums ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>{pVal}%</span>
        </div>
      );
    }

    case 'rating': {
      const rVal = Number(value) || 0;
      return (
        <div className="flex items-center gap-0.5">
          {[1, 2, 3, 4, 5].map(star => (
            <Icon 
              key={star} 
              icon="hugeicons:star" 
              className={`w-3.5 h-3.5 ${star <= rVal ? 'text-amber-400 fill-amber-400' : (isDarkMode ? 'text-gray-700' : 'text-gray-300')}`} 
            />
          ))}
        </div>
      );
    }

    case 'tags': {
      const tagList = Array.isArray(value) ? value as string[] : str ? str.split(',').map(s => s.trim()) : [];
      const tagColors = isFieldColumn(column) ? column.optionColors : undefined;
      const colors = ['bg-blue-100 text-blue-700', 'bg-purple-100 text-purple-700', 'bg-pink-100 text-pink-700', 'bg-orange-100 text-orange-700', 'bg-teal-100 text-teal-700'];
      const darkColors = ['bg-blue-900/40 text-blue-300', 'bg-purple-900/40 text-purple-300', 'bg-pink-900/40 text-pink-300', 'bg-orange-900/40 text-orange-300', 'bg-teal-900/40 text-teal-300'];
      return (
        <div className="flex flex-wrap gap-1">
          {tagList.map((t, i) => {
            const own = tagColors?.[t];
            return own ? (
              <span
                key={t}
                className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border"
                style={{ color: own, backgroundColor: `${own}1f`, borderColor: `${own}55` }}
              >
                {t}
              </span>
            ) : (
              <span key={t} className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider
                ${isDarkMode ? darkColors[i % darkColors.length] : colors[i % colors.length]}`}>
                {t}
              </span>
            );
          })}
        </div>
      );
    }

    case 'email':
      return str ? (
        <div className="group relative flex items-center gap-1.5 min-w-0">
          <a
            href={`mailto:${str}`}
            onClick={e => e.stopPropagation()}
            className={`inline-flex size-4 flex-shrink-0 items-center justify-center rounded-md transition-colors ${isDarkMode ? 'text-blue-400 hover:bg-gray-700 hover:text-blue-300' : 'text-blue-600 hover:bg-blue-50 hover:text-blue-700'}`}
            title="Send Email"
          >
            <Icon icon="hugeicons:mail-01" className="size-3.5" aria-hidden="true" />
          </a>
          <span
            className={`min-w-0 flex-1 truncate text-[13px] font-medium leading-none ${isDarkMode ? 'text-gray-400' : 'text-gray-700'}`}
          >
            {str}
          </span>
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              navigator.clipboard.writeText(str);
            }}
            className={`absolute right-0 top-1/2 -translate-y-1/2 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto p-1 rounded-md transition-opacity flex-shrink-0 ${isDarkMode ? 'bg-[#122420]/95 hover:bg-gray-700 text-gray-400 hover:text-gray-200' : 'bg-white/95 hover:bg-gray-100 text-gray-500 hover:text-gray-800'}`}
            title="Copy Email"
          >
            <Icon icon="hugeicons:copy-01" className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <span className={`italic ${isDarkMode ? 'text-gray-600' : 'text-gray-300'}`}>—</span>
      );

    case 'phone':
      return str ? (
        <PhoneCell str={str} isDarkMode={isDarkMode} />
      ) : (
        <span className={`italic ${isDarkMode ? 'text-gray-600' : 'text-gray-300'}`}>—</span>
      );

    case 'attachment': {
      const items = Array.isArray(value) ? value as AttachmentItem[] : (typeof value === 'string' && value ? [{ id: '1', name: value.split('/').pop() || 'Attachment', url: value, type: value.match(/\.(jpeg|jpg|gif|png|webp)$/i) ? 'image' : 'file' }] as AttachmentItem[] : []);
      if (items.length === 0) return <span className={`italic ${isDarkMode ? 'text-gray-600' : 'text-gray-300'}`}>—</span>;
      if (items.length === 1) {
        const item = items[0];
        return (
          <a href={item.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[12px] font-medium transition-colors ${isDarkMode ? 'border-gray-700 bg-gray-800 text-gray-300 hover:bg-gray-700' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>
            <Icon icon={item.type === 'image' ? "hugeicons:image-01" : "hugeicons:file-attachment"} className="w-3.5 h-3.5 opacity-70" />
            <span className="truncate max-w-[100px]">{item.name}</span>
          </a>
        );
      }
      return (
        <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[12px] font-medium transition-colors ${isDarkMode ? 'border-gray-700 bg-gray-800 text-gray-300' : 'border-gray-200 bg-gray-50 text-gray-700'}`}>
          <Icon icon="hugeicons:folder-open" className="w-3.5 h-3.5 opacity-70" />
          <span>{items.length} Files</span>
        </span>
      );
    }

    case 'image':
      return str ? (
        <img src={str} alt="" loading="lazy" decoding="async" className="w-8 h-8 rounded-lg object-cover" />
      ) : null;

    case 'link':
      return str ? (
        <a
          href={str.startsWith('http') ? str : `https://${str}`}
          target="_blank"
          rel="noreferrer"
          className="text-[13px] text-[#13C296] hover:underline underline-offset-2 truncate"
          onClick={e => e.stopPropagation()}
        >
          {str}
        </a>
      ) : null;

    default:
      return <span className="text-[13px]">{str}</span>;
  }
}
