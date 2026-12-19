import type { CSSProperties } from 'react';

export type StatusTone = 'completed' | 'partial' | 'pending';

export interface StatusColorPreset {
  id: string;
  label: string;
  /** Short hint shown under the swatches. */
  hint: string;
  /** Dot colors (hex) for Exam Day status values. */
  dots: Record<StatusTone, string>;
}

/**
 * Status chip themes for completed / partial / pending.
 * “classic” matches the current rose pending · amber partial · emerald completed look.
 */
export const STATUS_COLOR_PRESETS: StatusColorPreset[] = [
  {
    id: 'classic',
    label: 'Classic',
    hint: 'Green · amber · rose (current)',
    dots: { completed: '#10b981', partial: '#f59e0b', pending: '#f43f5e' },
  },
  {
    id: 'traffic',
    label: 'Traffic',
    hint: 'Strong go / caution / stop',
    dots: { completed: '#16a34a', partial: '#eab308', pending: '#dc2626' },
  },
  {
    id: 'ocean',
    label: 'Ocean',
    hint: 'Teal · sky · slate (calmer pending)',
    dots: { completed: '#0d9488', partial: '#0ea5e9', pending: '#64748b' },
  },
  {
    id: 'ink',
    label: 'Ink',
    hint: 'Forest · stone · indigo',
    dots: { completed: '#15803d', partial: '#a8a29e', pending: '#4338ca' },
  },
  {
    id: 'warm',
    label: 'Warm',
    hint: 'Green · orange · coral',
    dots: { completed: '#059669', partial: '#f97316', pending: '#e11d48' },
  },
  {
    id: 'soft',
    label: 'Soft',
    hint: 'Muted mint · sand · blush',
    dots: { completed: '#34d399', partial: '#fbbf24', pending: '#fb7185' },
  },
];

export type StatusColorsConfig = {
  preset?: string;
};

export const DEFAULT_STATUS_COLORS: StatusColorsConfig = { preset: 'classic' };

export const resolveStatusColorPreset = (config?: StatusColorsConfig | null) => {
  const id = String(config?.preset || 'classic').trim() || 'classic';
  return STATUS_COLOR_PRESETS.find((p) => p.id === id) || STATUS_COLOR_PRESETS[0];
};

/** CSS variables consumed by `.dt-status-dot[data-status]`. */
export const statusColorStyle = (config?: StatusColorsConfig | null): CSSProperties => {
  const preset = resolveStatusColorPreset(config);
  return {
    ['--dt-status-completed' as string]: preset.dots.completed,
    ['--dt-status-partial' as string]: preset.dots.partial,
    ['--dt-status-pending' as string]: preset.dots.pending,
  };
};

/** Normalize a cell value to a known Exam Day status tone, or ''. */
export const statusToneFromValue = (value: unknown): StatusTone | '' => {
  const raw = String(value ?? '')
    .trim()
    .toLowerCase();
  if (raw === 'completed' || raw === 'partial' || raw === 'pending') return raw;
  return '';
};
