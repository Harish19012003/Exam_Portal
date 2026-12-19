import { startTransition, useEffect, useState, useRef, type ReactNode } from 'react';
import { Check, Palette, ChevronDown, Trash2, Settings, GripVertical } from 'lucide-react';
import { ToggleRow } from '../../../DynamicData/FeatureBuilderParts';
import { InfoTip } from '../../../DynamicData/RecordDesignSidebar';
import type {
  ColumnConfig,
  DetailViewMode,
  StatusColorsConfig,
  TableColorSet,
  TableColorsConfig,
} from '../../types';
import { TABLE_COLOR_PRESETS } from '../../utils/tableColors';
import { STATUS_COLOR_PRESETS } from '../../utils/statusColors';
import { GRID_LINE_MAX_PX, GRID_LINE_MIN_PX } from '../../types';
import { COLOR_FIELDS } from './builderConstants';

const COLOR_COMMIT_MS = 140;

/**
 * Native `<input type="color">` fires on every drag tick. Committing each tick
 * re-renders the whole DynamicTable — keep a local draft and debounce the parent.
 */
function DeferredColorSwatch({
  value,
  fallback,
  onCommit,
  ariaLabel,
  className,
  isDarkMode,
}: {
  value: string;
  fallback: string;
  onCommit: (hex: string) => void;
  ariaLabel: string;
  className?: string;
  isDarkMode: boolean;
}) {
  const resolved = value || fallback;
  const [draft, setDraft] = useState(resolved);
  const draftRef = useRef(resolved);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setDraft(resolved);
    draftRef.current = resolved;
  }, [resolved]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const flush = (hex: string) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    draftRef.current = hex;
    setDraft(hex);
    startTransition(() => onCommit(hex));
  };

  const schedule = (hex: string) => {
    draftRef.current = hex;
    setDraft(hex);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      startTransition(() => onCommit(draftRef.current));
    }, COLOR_COMMIT_MS);
  };

  return (
    <label
      className={
        className ||
        `relative h-7 w-7 cursor-pointer overflow-hidden rounded-lg border ${
          isDarkMode ? 'border-gray-600' : 'border-gray-300'
        }`
      }
      style={{ backgroundColor: draft }}
      title={ariaLabel}
    >
      <input
        type="color"
        value={draft}
        onChange={e => schedule(e.target.value)}
        onBlur={() => flush(draftRef.current)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        aria-label={ariaLabel}
      />
    </label>
  );
}

export function FeatureSelectRow({
  label,
  subtitle,
  value,
  options,
  onChange,
  isDarkMode,
  menuWidth = 120,
}: {
  label: string;
  subtitle: string;
  value: string;
  options: string[];
  onChange: (next: string) => void;
  isDarkMode: boolean;
  menuWidth?: number;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  return (
    <div
      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 transition-all ${
        isDarkMode
          ? 'border-[#13C296]/50 bg-[#13C296]/15 text-white shadow-2xs'
          : 'border-[#13C296]/40 bg-[#13C296]/10 text-gray-900 shadow-2xs'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex h-4.5 w-4.5 flex-shrink-0 items-center justify-center rounded-full bg-[#13C296] text-[#111c18]">
          <Check className="h-3 w-3 stroke-[3]" />
        </div>
        <span className="min-w-0 truncate text-[12.5px] font-medium leading-snug">{label}</span>
      </div>
      <InfoTip text={subtitle} isDarkMode={isDarkMode} />
      <div className="relative flex-shrink-0" style={{ width: menuWidth }} ref={containerRef}>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(prev => !prev)}
          className={`flex w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all ${
            isOpen
              ? 'border-[#13C296] ring-2 ring-[#13C296]/20'
              : isDarkMode
                ? 'border-gray-700 bg-[#182d27] text-gray-200 hover:border-gray-600'
                : 'border-gray-300 bg-white text-gray-800 hover:border-gray-400'
          }`}
        >
          <span className="truncate">{value}</span>
          <ChevronDown className={`h-3.5 w-3.5 flex-shrink-0 text-gray-400 transition-transform ${isOpen ? 'rotate-180 text-[#13C296]' : ''}`} />
        </button>
        {isOpen ? (
          <div
            role="listbox"
            className={`absolute right-0 top-full z-50 mt-1 max-h-44 w-full min-w-[108px] overflow-y-auto rounded-xl border p-1 shadow-xl backdrop-blur-md ${
              isDarkMode
                ? 'border-gray-700 bg-[#182d27]/95 text-gray-200'
                : 'border-gray-200 bg-white/95 text-gray-800'
            }`}
          >
            {options.map(opt => {
              const selected = opt === value;
              return (
                <button
                  key={opt}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(opt);
                    setIsOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? 'bg-[#13C296]/15 font-semibold text-[#13C296]'
                      : isDarkMode
                        ? 'hover:bg-gray-800/80 hover:text-white'
                        : 'hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  <span>{opt}</span>
                  {selected ? <Check className="h-3.5 w-3.5 text-[#13C296]" /> : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ActionSelect({
  value,
  options,
  onChange,
  isDarkMode,
}: {
  value: DetailViewMode;
  options: CustomSelectOption[];
  onChange: (val: DetailViewMode) => void;
  isDarkMode: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const currentOption = options.find(o => o.value === value) || options[0];

  return (
    <div className="relative flex-1" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        className={`flex w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all ${isOpen
            ? 'border-[#13C296] ring-2 ring-[#13C296]/20'
            : isDarkMode
              ? 'border-gray-700 bg-[#182d27] text-gray-200 hover:border-gray-600'
              : 'border-gray-300 bg-white text-gray-800 hover:border-gray-400'
          }`}
      >
        <span className="truncate">{currentOption.label}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-gray-400 flex-shrink-0 transition-transform ${isOpen ? 'rotate-180 text-[#13C296]' : ''}`} />
      </button>

      {isOpen && (
        <div
          className={`absolute left-0 top-full z-50 mt-1 w-full min-w-[190px] overflow-hidden rounded-xl border p-1 shadow-xl backdrop-blur-md transition-all ${isDarkMode
              ? 'border-gray-700 bg-[#182d27]/95 text-gray-200'
              : 'border-gray-200 bg-white/95 text-gray-800'
            }`}
        >
          {options.map(opt => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${isSelected
                    ? 'bg-[#13C296]/15 text-[#13C296] font-semibold'
                    : isDarkMode
                      ? 'hover:bg-gray-800/80 hover:text-white'
                      : 'hover:bg-gray-100 hover:text-gray-900'
                  }`}
              >
                <span>{opt.label}</span>
                {isSelected && <Check className="h-3.5 w-3.5 text-[#13C296]" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ColumnSelect({
  value,
  columns,
  onChange,
  isDarkMode,
}: {
  value?: string;
  columns: ColumnConfig[];
  onChange: (val: string) => void;
  isDarkMode: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const selectedCol = columns.find(c => c.key === value) || columns[0];

  const getColText = (col?: ColumnConfig) => {
    if (!col) return 'Select Column';
    return (col as any).label || (col as any).header || col.key;
  };

  return (
    <div className="relative flex-1" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        className={`flex w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all ${isOpen
            ? 'border-[#13C296] ring-2 ring-[#13C296]/20'
            : isDarkMode
              ? 'border-gray-700 bg-[#182d27] text-gray-200 hover:border-gray-600'
              : 'border-gray-300 bg-white text-gray-800 hover:border-gray-400'
          }`}
      >
        <span className="truncate">{getColText(selectedCol)}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-gray-400 flex-shrink-0 transition-transform ${isOpen ? 'rotate-180 text-[#13C296]' : ''}`} />
      </button>

      {isOpen && (
        <div
          className={`absolute left-0 top-full z-50 mt-1 max-h-44 w-full min-w-[180px] overflow-y-auto custom-scrollbar rounded-xl border p-1 shadow-xl backdrop-blur-md transition-all ${isDarkMode
              ? 'border-gray-700 bg-[#182d27]/95 text-gray-200'
              : 'border-gray-200 bg-white/95 text-gray-800'
            }`}
        >
          {columns.map(col => {
            const isSelected = col.key === (value || columns[0]?.key);
            return (
              <button
                key={col.key}
                type="button"
                onClick={() => {
                  onChange(col.key);
                  setIsOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${isSelected
                    ? 'bg-[#13C296]/15 text-[#13C296] font-semibold'
                    : isDarkMode
                      ? 'hover:bg-gray-800/80 hover:text-white'
                      : 'hover:bg-gray-100 hover:text-gray-900'
                  }`}
              >
                <span className="truncate">{getColText(col)}</span>
                {isSelected && <Check className="h-3.5 w-3.5 text-[#13C296] flex-shrink-0 ml-1" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ActionColorButton({
  color,
  onChangeColor,
  isDarkMode,
}: {
  color: string;
  onChangeColor: (color: string) => void;
  isDarkMode: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const PRESET_COLORS_5X5 = [
    '#13C296', '#f43f5e', '#3b82f6', '#8b5cf6', '#f59e0b',
    '#10b981', '#6366f1', '#06b6d4', '#ec4899', '#e11d48',
    '#f97316', '#6b7280', '#84cc16', '#a855f7', '#0ea5e9',
    '#14b8a6', '#f43f5e', '#d97706', '#0284c7', '#7c3aed',
    '#059669', '#dc2626', '#2563eb', '#9333ea', '#ca8a04',
  ];

  return (
    <div className="relative flex-shrink-0" ref={popoverRef}>
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        style={{ backgroundColor: color || '#13C296' }}
        className="w-4.5 h-4.5 rounded-full transition-all hover:scale-115 flex-shrink-0 cursor-pointer shadow-xs"
        title="Choose color"
      />

      {isOpen && (
        <div
          className={`absolute right-0 top-full z-50 mt-1.5 p-2 rounded-xl border shadow-xl backdrop-blur-md transition-all ${isDarkMode
              ? 'border-gray-700/80 bg-[#111c18]/95 text-white'
              : 'border-gray-200 bg-white/95 text-gray-900'
            }`}
        >
          {/* 5x5 Color Grid */}
          <div className="grid grid-cols-5 gap-1.5 w-max">
            {PRESET_COLORS_5X5.map(c => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  onChangeColor(c);
                  setIsOpen(false);
                }}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-lg transition-transform hover:scale-115 flex items-center justify-center ${color.toLowerCase() === c.toLowerCase() ? 'scale-110 shadow-xs' : 'opacity-85 hover:opacity-100'
                  }`}
              >
                {color.toLowerCase() === c.toLowerCase() && <Check className="w-3 h-3 text-white stroke-[3]" />}
              </button>
            ))}
          </div>

          {/* Clean Hex Input Bar */}
          <div className="mt-2 pt-1.5 border-t border-dashed border-gray-700/30 flex items-center gap-1.5">
            <DeferredColorSwatch
              value={color || ''}
              fallback="#13C296"
              onCommit={onChangeColor}
              ariaLabel="Action button color"
              isDarkMode={isDarkMode}
              className="relative h-5 w-5 flex-shrink-0 cursor-pointer overflow-hidden rounded border-0"
            />
            <input
              type="text"
              value={color || '#13C296'}
              onChange={e => {
                if (/^#[0-9A-F]{6}$/i.test(e.target.value)) {
                  startTransition(() => onChangeColor(e.target.value));
                }
              }}
              className={`w-20 rounded border px-1.5 py-0.5 text-[10px] font-mono font-semibold ${isDarkMode
                  ? 'border-gray-700 bg-gray-800 text-gray-200 focus:border-[#13C296]'
                  : 'border-gray-300 bg-gray-50 text-gray-800 focus:border-[#13C296]'
                }`}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function ConfigurableToggleRow({
  label,
  subtitle,
  isActive,
  onToggle,
  isDarkMode,
  children,
}: {
  label: string;
  subtitle?: string;
  isActive: boolean;
  onToggle: () => void;
  isDarkMode: boolean;
  children?: ReactNode;
}) {
  return (
    <ToggleRow
      label={label}
      subtitle={subtitle}
      isActive={isActive}
      onClick={onToggle}
      isDarkMode={isDarkMode}
      config={children}
    />
  );
}

export function DraggableToggleCard({
  label,
  onLabelChange,
  isActive,
  onToggle,
  onDelete,
  isDarkMode,
  onDragStart,
  onDragOver,
  onDrop,
  isDragging,
  children,
}: {
  label: string;
  onLabelChange?: (newLabel: string) => void;
  isActive: boolean;
  onToggle: () => void;
  onDelete?: () => void;
  isDarkMode: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  isDragging: boolean;
  children?: ReactNode;
}) {
  const [showConfig, setShowConfig] = useState(false);

  useEffect(() => {
    if (!isActive) {
      setShowConfig(false);
    }
  }, [isActive]);

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`group flex flex-col gap-2 rounded-xl border p-3 transition-all ${isDragging ? 'opacity-40 border-dashed border-[#13C296] scale-[0.98]' : ''
        } ${isActive
          ? isDarkMode
            ? 'border-[#13C296]/50 bg-[#13C296]/15 text-white shadow-2xs'
            : 'border-[#13C296]/40 bg-[#13C296]/10 text-gray-900 shadow-2xs'
          : isDarkMode
            ? 'border-gray-800 bg-gray-800/40 text-gray-400 hover:border-gray-700 hover:text-gray-300'
            : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900'
        }`}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="text-gray-400 hover:text-[#13C296] flex-shrink-0 cursor-grab active:cursor-grabbing" title="Drag to reorder left-to-right icon order">
            <GripVertical className="h-4 w-4 stroke-[2]" />
          </div>

          <div
            className={`flex h-4.5 w-4.5 flex-shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${isActive ? 'bg-[#13C296] text-[#111c18]' : isDarkMode ? 'bg-gray-700' : 'bg-gray-200'
              }`}
            onClick={onToggle}
          >
            {isActive && <Check className="h-3 w-3 stroke-[3]" />}
          </div>

          {onLabelChange ? (
            <input
              type="text"
              value={label}
              onChange={e => onLabelChange(e.target.value)}
              placeholder="Name your icon..."
              className="bg-transparent border-0 outline-none focus:outline-none ring-0 focus:ring-0 p-0 text-[13px] font-semibold tracking-tight text-inherit cursor-text min-w-0 flex-1"
              style={{ color: 'inherit' }}
            />
          ) : (
            <span className="text-[13px] font-semibold tracking-tight truncate">{label}</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {isActive && children && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowConfig(prev => !prev);
              }}
              className={`p-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors ${showConfig
                  ? 'bg-[#13C296]/20 text-[#0f9f7a]'
                  : isDarkMode
                    ? 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'
                    : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800'
                }`}
              title={showConfig ? 'Hide options' : 'Configure options'}
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="p-1 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/20 transition-colors"
              title="Delete custom icon"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggle}
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${isActive
                ? 'bg-[#13C296]/20 text-[#0f9f7a]'
                : isDarkMode
                  ? 'bg-gray-700 text-gray-200'
                  : 'bg-slate-200 text-slate-700 border border-slate-300/70'
              }`}
          >
            {isActive ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {isActive && showConfig && children && (
        <div className="pt-2.5 border-t border-dashed border-[#13C296]/30 flex flex-col gap-2 mt-0.5 transition-all">
          {children}
        </div>
      )}
    </div>
  );
}

export function TableColorsEditor({
  config,
  onPatch,
  isDarkMode,
}: {
  config: TableColorsConfig | undefined;
  onPatch: (patch: TableColorsConfig) => void;
  isDarkMode: boolean;
}) {
  const [mode, setMode] = useState<'light' | 'dark'>(isDarkMode ? 'dark' : 'light');
  const preset = config?.preset || 'default';
  const stripe = Boolean(config?.stripe);
  const panel = isDarkMode ? 'border-gray-800 bg-gray-800/40' : 'border-gray-200 bg-white';
  const chip = (active: boolean) =>
    `rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
      active
        ? 'bg-[#13C296]/20 text-[#0f9f7a]'
        : isDarkMode
          ? 'text-gray-400 hover:bg-white/5'
          : 'text-gray-500 hover:bg-black/5'
    }`;

  const currentSet = (m: 'light' | 'dark'): TableColorSet =>
    preset === 'custom'
      ? config?.[m] ?? {}
      : TABLE_COLOR_PRESETS.find(p => p.id === preset)?.[m] ?? {};

  const edit = (key: keyof TableColorSet, value: string) => {
    onPatch({
      preset: 'custom',
      light: { ...currentSet('light'), ...(mode === 'light' ? { [key]: value } : {}) },
      dark: { ...currentSet('dark'), ...(mode === 'dark' ? { [key]: value } : {}) },
    });
  };

  const set = currentSet(mode);
  const fallback: Record<keyof TableColorSet, string> = mode === 'dark'
    ? { headerBg: '#1f2937', headerText: '#e5e7eb', stripeBg: '#161e2c', footerBg: '#111827', footerText: '#9ca3af' }
    : { headerBg: '#ede9fe', headerText: '#4c1d95', stripeBg: '#f7f8fb', footerBg: '#f9fafb', footerText: '#6b7280' };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {TABLE_COLOR_PRESETS.map(p => {
          const sw = p[isDarkMode ? 'dark' : 'light'];
          const active = preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onPatch({ preset: p.id })}
              aria-pressed={active}
              className={`flex flex-col gap-1.5 rounded-xl border p-2 text-left transition-colors ${
                active ? 'border-[#13C296] ring-1 ring-[#13C296]/40' : isDarkMode ? 'border-gray-700 hover:border-gray-500' : 'border-gray-200 hover:border-gray-400'
              }`}
            >
              <span className="flex h-9 flex-col overflow-hidden rounded-md border border-black/5">
                <span className="h-3" style={{ background: sw.headerBg || (isDarkMode ? '#1f2937' : '#ede9fe') }} />
                <span className="h-3" style={{ background: isDarkMode ? '#111827' : '#ffffff' }} />
                <span className="h-3" style={{ background: sw.stripeBg || (isDarkMode ? '#161e2c' : '#f7f8fb') }} />
              </span>
              <span className="text-[11px] font-semibold">{p.label}</span>
            </button>
          );
        })}
      </div>

      <div className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 ${panel}`}>
        <span className="text-[12.5px] font-medium">Alternate row colors</span>
        <button
          type="button"
          onClick={() => onPatch({ stripe: !stripe })}
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
            stripe ? 'bg-[#13C296]/20 text-[#0f9f7a]' : isDarkMode ? 'bg-gray-700 text-gray-200' : 'bg-slate-200 text-slate-700'
          }`}
        >
          {stripe ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className={`flex flex-col gap-2.5 rounded-xl border px-3 py-3 ${panel}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12.5px] font-semibold">Custom colors</span>
          <div className="flex items-center rounded-lg border p-0.5" role="tablist" aria-label="Color mode">
            <button type="button" role="tab" aria-selected={mode === 'light'} onClick={() => setMode('light')} className={chip(mode === 'light')}>Light</button>
            <button type="button" role="tab" aria-selected={mode === 'dark'} onClick={() => setMode('dark')} className={chip(mode === 'dark')}>Dark</button>
          </div>
        </div>

        {COLOR_FIELDS.map(({ key, label }) => {
          const value = set[key] || '';
          return (
            <div key={key} className="flex items-center justify-between gap-3">
              <span className="text-[11px] font-medium text-gray-400">{label}</span>
              <div className="flex items-center gap-2">
                <DeferredColorSwatch
                  value={value}
                  fallback={fallback[key]}
                  onCommit={hex => edit(key, hex)}
                  ariaLabel={`${label} (${mode} mode)`}
                  isDarkMode={isDarkMode}
                />
                <input
                  type="text"
                  value={value}
                  placeholder="Default"
                  maxLength={7}
                  spellCheck={false}
                  onChange={e => {
                    const v = e.target.value.trim();
                    if (v === '' || /^#[0-9a-fA-F]{6}$/.test(v)) {
                      startTransition(() => edit(key, v));
                    }
                  }}
                  className={`w-[76px] rounded-lg border bg-transparent px-2 py-1 font-mono text-xs uppercase outline-none placeholder:normal-case ${
                    isDarkMode ? 'border-gray-700 text-gray-100' : 'border-gray-300 text-gray-800'
                  }`}
                  aria-label={`${label} hex (${mode} mode)`}
                />
              </div>
            </div>
          );
        })}
        <p className="text-[11px] leading-snug text-gray-400">
          Light and dark are saved separately. Pick a preset first, then adjust any color.
        </p>
      </div>
    </div>
  );
}

/** Exam Day status dots (completed · partial · pending). */
export function StatusColorsEditor({
  config,
  onPatch,
  isDarkMode,
}: {
  config: StatusColorsConfig | undefined;
  onPatch: (patch: StatusColorsConfig) => void;
  isDarkMode: boolean;
}) {
  const preset = config?.preset || 'classic';
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {STATUS_COLOR_PRESETS.map((p) => {
          const active = preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onPatch({ preset: p.id })}
              aria-pressed={active}
              className={`flex flex-col gap-2 rounded-xl border p-2.5 text-left transition-colors min-h-[44px] ${
                active
                  ? 'border-[#13C296] ring-1 ring-[#13C296]/40'
                  : isDarkMode
                    ? 'border-gray-700 hover:border-gray-500'
                    : 'border-gray-200 hover:border-gray-400'
              }`}
            >
              <span className="flex items-center gap-1.5" aria-hidden="true">
                {(['completed', 'partial', 'pending'] as const).map((tone) => (
                  <span
                    key={tone}
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: p.dots[tone] }}
                    title={tone}
                  />
                ))}
                <span className="ml-1 text-[11px] font-semibold capitalize">{p.label}</span>
              </span>
              <span className={`text-[10px] leading-snug ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                {p.hint}
              </span>
            </button>
          );
        })}
      </div>
      <p className={`text-[11px] leading-snug ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
        Colors the status pills (completed / partial / pending) on Male, Female, Max Status, and similar columns.
      </p>
    </div>
  );
}

export function LineStyleFields({
  line,
  onChange,
  isDarkMode,
}: {
  line: { width: number; color: string; opacity: number };
  onChange: (patch: { width?: number; color?: string; opacity?: number }) => void;
  isDarkMode: boolean;
}) {
  const fieldBox = `flex items-center overflow-hidden rounded-lg border text-xs font-semibold ${
    isDarkMode ? 'border-gray-700 bg-gray-800/80 text-gray-100' : 'border-gray-300 bg-white text-gray-800'
  }`;
  const rowCls = 'flex items-center justify-between gap-3';
  const labelCls = 'text-[11px] font-medium text-gray-400';
  const themeDefault = isDarkMode ? '#2d3532' : '#e5e7eb';
  const clampInt = (v: string, min: number, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className={rowCls}>
        <span className={labelCls}>Thickness</span>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={GRID_LINE_MIN_PX}
            max={GRID_LINE_MAX_PX}
            step={1}
            value={line.width}
            onChange={e => onChange({ width: Number(e.target.value) })}
            className="h-1.5 w-24 cursor-pointer accent-[#13C296]"
            aria-label="Line thickness in pixels"
          />
          <div className={fieldBox}>
            <input
              type="number"
              min={GRID_LINE_MIN_PX}
              max={GRID_LINE_MAX_PX}
              value={line.width}
              onChange={e => {
                const n = clampInt(e.target.value, GRID_LINE_MIN_PX, GRID_LINE_MAX_PX);
                if (n !== null) onChange({ width: n });
              }}
              className="w-9 bg-transparent py-1 pl-2 text-right outline-none"
              aria-label="Line thickness (px)"
            />
            <span className="px-1.5 text-gray-400">px</span>
          </div>
        </div>
      </div>

      <div className={rowCls}>
        <span className={labelCls}>Color</span>
        <div className="flex items-center gap-2">
          <DeferredColorSwatch
            value={line.color || ''}
            fallback={themeDefault}
            onCommit={hex => onChange({ color: hex })}
            ariaLabel="Line color"
            isDarkMode={isDarkMode}
            className={`relative h-7 w-7 flex-shrink-0 cursor-pointer overflow-hidden rounded-lg border ${
              isDarkMode ? 'border-gray-600' : 'border-gray-300'
            }`}
          />
          <div className={fieldBox}>
            <input
              type="text"
              value={line.color || ''}
              placeholder="Theme"
              maxLength={7}
              onChange={e => {
                const v = e.target.value.trim();
                if (v === '') startTransition(() => onChange({ color: '' }));
                else if (/^#[0-9a-fA-F]{6}$/.test(v)) startTransition(() => onChange({ color: v }));
              }}
              className="w-[72px] bg-transparent px-2 py-1 font-mono uppercase outline-none placeholder:normal-case"
              aria-label="Line color hex"
              spellCheck={false}
            />
          </div>
          <button
            type="button"
            onClick={() => onChange({ color: '' })}
            disabled={!line.color}
            className="text-[10px] font-bold uppercase tracking-wide text-[#0f9f7a] disabled:opacity-40"
            title="Use the theme's default color"
          >
            Reset
          </button>
        </div>
      </div>

      <div className={rowCls}>
        <span className={labelCls}>Opacity</span>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={line.opacity}
            onChange={e => onChange({ opacity: Number(e.target.value) })}
            className="h-1.5 w-24 cursor-pointer accent-[#13C296]"
            aria-label="Line opacity in percent"
          />
          <div className={fieldBox}>
            <input
              type="number"
              min={0}
              max={100}
              value={line.opacity}
              onChange={e => {
                const n = clampInt(e.target.value, 0, 100);
                if (n !== null) onChange({ opacity: n });
              }}
              className="w-9 bg-transparent py-1 pl-2 text-right outline-none"
              aria-label="Line opacity (%)"
            />
            <span className="px-1.5 text-gray-400">%</span>
          </div>
        </div>
      </div>
    </div>
  );
}

