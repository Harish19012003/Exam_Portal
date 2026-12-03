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
  // Dark: matte lifts only — avoid bright gray-800 / saturated blue glow
  darkHover: 'hover:bg-white/[0.03]',
  darkSelected: 'bg-white/[0.05] border-l-2 border-l-[#13C296]/50',
  darkSelectedCell: 'bg-[#15201c]',
};

const STICKY_BG = {
  light: '#ffffff',
  lightHover: '#f3f0ff',
  lightSelected: '#ebe4ff',
  lightSubRow: '#f5f3ff',
  dark: '#0b1210',
  darkHover: '#121a17',
  darkSelected: '#15201c',
  darkSubRow: '#09110f',
};

export function getTableTheme(isDarkMode: boolean): TableThemeTokens {
  return {
    bgCard: isDarkMode ? 'bg-[#0b1210] border-white/15' : 'bg-white border-gray-200',
    bgRow: isDarkMode ? 'bg-[#0b1210]' : 'bg-white',
    bgRowHover: isDarkMode ? ACCENT.darkHover : ACCENT.lightHover,
    bgRowSelected: isDarkMode ? ACCENT.darkSelected : ACCENT.lightSelected,
    bgPinnedLeft: isDarkMode ? 'bg-[#0b1210]' : 'bg-white',
    bgPinnedFooter: isDarkMode ? 'bg-[#0e1614]' : 'bg-gray-50',
    borderRow: isDarkMode ? 'border-white/15' : 'border-gray-100',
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
  const baseR = isDarkMode ? 11 : 255;
  const baseG = isDarkMode ? 18 : 255;
  const baseB = isDarkMode ? 16 : 255;
  const mix = (c: number, base: number) => Math.round(c * t + base * (1 - t));
  return `rgb(${mix(r, baseR)}, ${mix(g, baseG)}, ${mix(b, baseB)})`;
}
