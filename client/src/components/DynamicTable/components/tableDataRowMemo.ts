import type { ColumnConfig, ConditionalFormatRule, DataRow, RowActionsConfig, SelectionColumnConfig } from '../types';
import type { TableThemeTokens } from '../utils/tableTheme';

export interface TableDataRowMemoProps {
  row: DataRow;
  rowHeight: number;
  stripe?: boolean;
  visibleColumns: ColumnConfig[];
  allColumns: ColumnConfig[];
  columnWidths: Record<string, number>;
  stickyOffsets: Record<string, { left?: number; right?: number }>;
  transitioningCols: Record<string, 'show' | 'hide'>;
  highlightedColKey: string | null;
  checkboxWidth: number;
  actionsWidth: number;
  isSelected: boolean;
  isExpanded?: boolean;
  hasSubRows?: boolean;
  isEditingCellRow: boolean;
  isEditingThisRow: boolean;
  editingCellColKey: string | null;
  focusedColKey?: string | null;
  rangeC1?: number;
  rangeC2?: number;
  clipC1?: number;
  clipC2?: number;
  clipTop?: boolean;
  clipBottom?: boolean;
  clipCut?: boolean;
  editSeed?: string | null;
  rowDraft: Record<string, unknown> | undefined;
  theme: TableThemeTokens;
  isDarkMode: boolean;
  conditionalFormats: ConditionalFormatRule[];
  enableRowSelection?: boolean;
  enableRowClickSelect?: boolean;
  enableActionsColumn?: boolean;
  actionsSpacerWidth?: number;
  enableAddColumn?: boolean;
  selectionColumn?: SelectionColumnConfig;
  rowActions?: RowActionsConfig;
  enableCellEditing?: boolean;
  enableContextMenu?: boolean;
  enableSubRows?: boolean;
  topOffset?: number;
  bottomOffset?: number;
}

export const tableDataRowPropsEqual = (
  prev: TableDataRowMemoProps,
  next: TableDataRowMemoProps,
): boolean => (
  prev.row === next.row
  && prev.rowHeight === next.rowHeight
  && prev.stripe === next.stripe
  && prev.visibleColumns === next.visibleColumns
  && prev.allColumns === next.allColumns
  && prev.columnWidths === next.columnWidths
  && prev.stickyOffsets === next.stickyOffsets
  && prev.transitioningCols === next.transitioningCols
  && prev.highlightedColKey === next.highlightedColKey
  && prev.checkboxWidth === next.checkboxWidth
  && prev.actionsWidth === next.actionsWidth
  && prev.isSelected === next.isSelected
  && prev.isExpanded === next.isExpanded
  && prev.hasSubRows === next.hasSubRows
  && prev.isEditingCellRow === next.isEditingCellRow
  && prev.isEditingThisRow === next.isEditingThisRow
  && prev.editingCellColKey === next.editingCellColKey
  && prev.focusedColKey === next.focusedColKey
  && prev.rangeC1 === next.rangeC1
  && prev.rangeC2 === next.rangeC2
  && prev.clipC1 === next.clipC1
  && prev.clipC2 === next.clipC2
  && prev.clipTop === next.clipTop
  && prev.clipBottom === next.clipBottom
  && prev.clipCut === next.clipCut
  && prev.editSeed === next.editSeed
  && prev.rowDraft === next.rowDraft
  && prev.isDarkMode === next.isDarkMode
  && prev.conditionalFormats === next.conditionalFormats
  && prev.enableRowSelection === next.enableRowSelection
  && prev.enableRowClickSelect === next.enableRowClickSelect
  && prev.enableActionsColumn === next.enableActionsColumn
  && prev.actionsSpacerWidth === next.actionsSpacerWidth
  && prev.enableAddColumn === next.enableAddColumn
  && prev.selectionColumn === next.selectionColumn
  && prev.rowActions === next.rowActions
  && prev.enableCellEditing === next.enableCellEditing
  && prev.enableContextMenu === next.enableContextMenu
  && prev.enableSubRows === next.enableSubRows
  && prev.topOffset === next.topOffset
  && prev.bottomOffset === next.bottomOffset
);
