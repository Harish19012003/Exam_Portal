import { SlidersHorizontal, Columns, Palette } from 'lucide-react';
import type { TableColorSet } from '../../types';

export const BUILDER_CATEGORIES = [
  { id: 'general', label: 'General', icon: SlidersHorizontal },
  { id: 'structure', label: 'Structure', icon: Columns },
  { id: 'formatting', label: 'Formatting', icon: Palette },
] as const;

export type BuilderCategoryId = (typeof BUILDER_CATEGORIES)[number]['id'];

export interface CustomSelectOption {
  value: unknown;
  label: string;
}

export const ROW_ACTION_SELECT_OPTIONS: CustomSelectOption[] = [
  { value: 'edit', label: 'Action: Inline Edit' },
  { value: 'delete', label: 'Action: Delete Row' },
  { value: 'share', label: 'Action: Share Link' },
  { value: 'open-modal', label: 'Action: Open Modal' },
  { value: 'sidebar-drawer', label: 'Action: Sidebar Drawer' },
  { value: 'copy-column-value', label: 'Action: Copy Value' },
];

export const TRIGGER_ACTION_OPTIONS: CustomSelectOption[] = [
  { value: 'sidebar-drawer', label: 'Action: Sidebar Drawer' },
  { value: 'open-modal', label: 'Action: Open Modal Popup' },
  { value: 'copy-column-value', label: 'Action: Copy Column Value' },
  { value: 'filter-by-column', label: 'Action: Filter Column' },
  { value: 'sort-column', label: 'Action: Sort Column' },
  { value: 'page-redirect', label: 'Action: Page Redirect' },
  { value: 'inline-subtable', label: 'Action: Inline Sub-Table' },
];

export const EXPANDER_ACTION_OPTIONS: CustomSelectOption[] = [
  { value: 'inline-subtable', label: 'Action: Inline Sub-Table' },
  { value: 'open-modal', label: 'Action: Open Modal Popup' },
  { value: 'sidebar-drawer', label: 'Action: Sidebar Drawer' },
  { value: 'page-redirect', label: 'Action: Page Redirect' },
];

/** Density-aligned row height presets + Auto (0 = follow Density). */
export const ROW_HEIGHT_DROPDOWN_PRESETS = [0, 36, 52, 64, 80, 96, 120, 160, 200] as const;

export function formatRowHeightOption(px: number): string {
  return px > 0 ? `${px} px` : 'Auto';
}

export const COLOR_FIELDS: { key: keyof TableColorSet; label: string }[] = [
  { key: 'headerBg', label: 'Header color' },
  { key: 'headerText', label: 'Header text' },
  { key: 'stripeBg', label: 'Alternate rows' },
  { key: 'footerBg', label: 'Footer color' },
  { key: 'footerText', label: 'Footer text' },
];