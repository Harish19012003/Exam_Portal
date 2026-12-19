import { useEffect, useRef } from 'react';

export const TABLE_SHORTCUTS: [string, string][] = [
  ['Click / drag / Shift+click', 'Select cells'],
  ['Arrow keys', 'Move the focused cell'],
  ['Shift + Arrow', 'Extend the selection'],
  ['Type or F2 / double-click', 'Edit cell'],
  ['Enter / Tab', 'Save and move down / right'],
  ['Ctrl + Arrow', 'Jump to edge of data'],
  ['Ctrl + C / X / V', 'Copy / cut / paste (works with Excel)'],
  ['Ctrl + Z / Ctrl + Y', 'Undo / redo'],
  ['Ctrl + A', 'Select all cells on this page'],
  ['Ctrl + D / Ctrl + R', 'Fill down / fill right'],
  ['Ctrl + Shift + =', 'Insert row above'],
  ['Ctrl + -', 'Delete selected rows'],
  ['Delete', 'Clear selected cells'],
  ['Ctrl + F', 'Search'],
  ['Right-click', 'Row actions'],
];

export function TableShortcuts({
  open,
  onClose,
  isDarkMode,
}: {
  open: boolean;
  onClose: () => void;
  isDarkMode: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={ref}
      className={`fixed right-4 bottom-16 z-[10030] w-[min(420px,calc(100vw-24px))] max-h-[min(70vh,520px)] overflow-auto rounded-xl border p-2.5 shadow-xl ${
        isDarkMode ? 'border-gray-700 bg-gray-900 text-gray-100' : 'border-gray-200 bg-white text-gray-800'
      }`}
      role="dialog"
      aria-label="Table shortcuts"
    >
      {TABLE_SHORTCUTS.map(([keys, label]) => (
        <div key={keys} className="grid grid-cols-[minmax(140px,46%)_1fr] items-center gap-2 px-1 py-1.5 text-[12px]">
          <kbd
            className={`inline-block rounded-full px-2 py-1 font-semibold ${
              isDarkMode ? 'bg-gray-800' : 'bg-gray-100'
            }`}
          >
            {keys}
          </kbd>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}
