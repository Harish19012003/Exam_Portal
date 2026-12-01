export interface TableThemeTokens {
  bgCard: string;
  bgRow: string;
  bgRowHover: string;
  bgRowSelected: string;
  bgPinnedLeft: string;
  bgPinnedFooter: string;
  borderRow: string;
  selectedCellBg: string;
}

/** Table-only violet accents (independent from app chrome --primary-color). */
const ACCENT = {
  lightHover: 'hover:bg-[rgba(92,67,250,0.06)]',
  lightSelected: 'bg-[rgba(92,67,250,0.08)] border-l-2 border-l-[var(--table-accent,#5c43fa)]',
  // Opaque selected cell paints (sticky columns cannot use rgba — text bleeds through)
  lightSelectedCell: 'bg-[#ebe4ff]',
  darkHover: 'hover:bg-gray-800/60',
  darkSelected: 'bg-[rgba(59,130,246,0.18)] border-l-2 border-l-[var(--table-accent,#60a5fa)]',
  darkSelectedCell: 'bg-[#172554]',
};

const STICKY_BG = {
  light: '#ffffff',
  lightHover: '#f3f0ff',
  lightSelected: '#ebe4ff',
  lightSubRow: '#f5f3ff',
  dark: '#111827',
  darkHover: '#1f2937',
  darkSelected: '#172554',
  darkSubRow: '#0c1a3a',
};

export function getTableTheme(isDarkMode: boolean): TableThemeTokens {
  return {
    bgCard: isDarkMode ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-200',
    bgRow: isDarkMode ? 'bg-gray-900' : 'bg-white',
    bgRowHover: isDarkMode ? ACCENT.darkHover : ACCENT.lightHover,
    bgRowSelected: isDarkMode ? ACCENT.darkSelected : ACCENT.lightSelected,
    bgPinnedLeft: isDarkMode ? 'bg-gray-900' : 'bg-white',
    bgPinnedFooter: isDarkMode ? 'bg-gray-900' : 'bg-gray-50',
    borderRow: isDarkMode ? 'border-gray-800/70' : 'border-gray-100',
    selectedCellBg: isDarkMode ? ACCENT.darkSelectedCell : ACCENT.lightSelectedCell,
  };
}

export function getStickyCellBackground(
  isDarkMode: boolean,
  options?: { isSubRow?: boolean; isSelected?: boolean },
): string {
  if (options?.isSubRow) {
    return isDarkMode ? STICKY_BG.darkSubRow : STICKY_BG.lightSubRow;
  }
  if (options?.isSelected) {
    return isDarkMode ? STICKY_BG.darkSelected : STICKY_BG.lightSelected;
  }
  return isDarkMode ? STICKY_BG.dark : STICKY_BG.light;
}

export type StickySide = 'left' | 'right';

/** Class names from stickyCells.css — opaque fills + curtain shadows */
export function getStickyCellClassName(
  side: StickySide,
  options?: { isSelected?: boolean },
): string {
  return [
    'dt-sticky-cell',
    side === 'right' ? 'dt-sticky-cell--right' : 'dt-sticky-cell--left',
    options?.isSelected ? 'dt-sticky-cell--selected' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Opaque tint of an accent hex (never rgba). Sticky/pinned columns need
 * solid fills or scrolled text shows through.
 */
export function opaqueAccentBackground(hex: string, isDarkMode: boolean, strength = 0.16): string | null {
  const raw = String(hex || '').trim();
  if (!/^#[0-9a-f]{6}$/i.test(raw)) return null;
  const n = Number.parseInt(raw.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const t = Math.min(1, Math.max(0, strength));
  const baseR = isDarkMode ? 17 : 255;
  const baseG = isDarkMode ? 24 : 255;
  const baseB = isDarkMode ? 39 : 255;
  const mix = (c: number, base: number) => Math.round(c * t + base * (1 - t));
  return `rgb(${mix(r, baseR)}, ${mix(g, baseG)}, ${mix(b, baseB)})`;
}
