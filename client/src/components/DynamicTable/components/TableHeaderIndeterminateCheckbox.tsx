// ─── Indeterminate checkbox ───────────────────────────────────────────────────

export function TableHeaderIndeterminateCheckbox({
  checked,
  indeterminate,
  onChange,
  isDarkMode,
  label,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
  isDarkMode: boolean;
  label: string;
}) {
  return (
    <button
      onClick={onChange}
      className={`w-4 h-4 rounded border-[1.5px] flex items-center justify-center transition-all duration-300 ease-out active:scale-75 flex-shrink-0
        ${checked || indeterminate
          ? 'bg-[var(--primary-color,#5c43fa)] border-[var(--primary-color,#5c43fa)]'
          : (isDarkMode ? 'border-gray-600 hover:border-blue-400' : 'border-gray-300 hover:border-[var(--primary-color,#5c43fa)]')}`}
      aria-label={label}
      aria-checked={indeterminate ? 'mixed' : checked}
      role="checkbox"
    >
      {(checked || indeterminate) && (
        <svg viewBox="0 0 10 10" className="w-2.5 h-2.5 text-white" fill="none" aria-hidden="true">
          {indeterminate && !checked
            ? <line x1="2" y1="5" x2="8" y2="5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            : <polyline points="1.5,5 4,7.5 8.5,2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          }
        </svg>
      )}
    </button>
  );
}