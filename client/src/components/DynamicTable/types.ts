export interface AttachmentItem {
  id: string;
  name: string;
  url: string;
  type: 'image' | 'file';
  size?: number;
  addedAt?: number;
}

export type Density = 'extra-compact' | 'compact' | 'standard' | 'comfortable' | 'spacious' | 'extra-spacious';

export type DataType =
  | 'text'
  | 'number'
  | 'currency'
  | 'date'
  | 'datetime'
  | 'boolean'
  | 'dropdown'
  | 'select'
  | 'multiselect'
  | 'image'
  | 'link'
  | 'status'
  | 'composite'
  | 'progress'
  | 'rating'
  | 'tags'
  | 'email'
  | 'phone'
  | 'attachment'
  | 'checkbox'
  | 'formula'
  | 'icon'
  | 'time'
  | (string & {});

export type CompositeRole =
  | 'avatar'
  | 'icon'
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'badge'
  | 'prefix'
  | 'suffix';

export type PinDirection = 'left' | 'right' | null;

export type AggregationType =
  | 'sum'
  | 'avg'
  | 'min'
  | 'max'
  | 'count'
  | 'earliest'
  | 'latest'
  | 'range'
  | 'countUnique'
  | 'empty'
  | 'filled'
  | 'percentEmpty'
  | 'percentFilled'
  | 'median'
  | 'percentChecked';

interface BaseColumn {
  key: string;
  label: string;
  description?: string;
  order?: number;
  visible?: boolean;
  pinned?: PinDirection;
  width?: number;
  editable?: boolean;
  allowCustom?: boolean;
  aggregation?: AggregationType;
  composedOf?: { field: string; role: CompositeRole }[];
  /** Optional header/cell accent (hex). Used by date-shift All day / Summary columns. */
  accentColor?: string;
  /** Center-list date×shift column — width comes from features.dateShifts template. */
  dateShiftTemplate?: boolean;
}

export interface FieldColumn extends BaseColumn {
  dataType: Exclude<DataType, 'composite'>;
  filterable?: boolean;
  sortable?: boolean;
  editable?: boolean;
  /**
   * When true, header / quick filters use a multi-select of values present in the
   * loaded table (+ Blank), regardless of dataType. Cell editor is unchanged.
   */
  filterAsList?: boolean;
  options?: string[]; // for dropdown | multiselect | status
  /** Row counts per set-filter option value (incl. blank sentinel). Display-only. */
  optionCounts?: Record<string, number>;
  /** Chip colour per value (hex) for tags / multiselect cells. Values without one use the default palette. */
  optionColors?: Record<string, string>;
  selectOptions?: string[]; // Alias for options
  allowCustom?: boolean; // Allow custom inputs for dropdown, status, multiselect
  required?: boolean;
  maxLength?: number;
  phoneValidation?: {
    mode?: string;
    pattern?: string;
    message?: string;
  };
  /** Aadhaar number cell: digits only, max 12. */
  aadhaarInput?: boolean;
  aggregation?: AggregationType;
  formula?: string;
  resultType?: DataType;
  /**
   * Cell reads its choices live from a column of another table (rows are picked by search, and the
   * cell stores that row's id). The editor looks rows up through /table-lookup.
   */
  lookup?: {
    table: string;
    column: string;
    detailColumn?: string;
    /** Sibling / linked source columns fetched with search so pick needs no /resolve. */
    resolveColumns?: string[];
    /** Exam cells to paint on pick (group siblings + linked values). */
    syncFields?: Array<{ key: string; column: string; detailColumn?: string }>;
  };
  /** Assign people filtered by these user-tag ids (stores user id[]). */
  userTags?: {
    tagIds: string[];
    /** false = Dropdown (one person); true / omitted = Multiselect dropdown. */
    multiple?: boolean;
  };
  /**
   * When true, Center Code (or similar) renders as a link and opens the exam
   * center-info popup via CenterInfoClickContext.
   */
  openCenterInfo?: boolean;
  parentColumnKey?: string; // Key of parent column in same row for dependent dropdowns
  dependentOptionsMap?: Record<string, string[]>; // Map parent values -> dependent choices
}

export interface CompositeColumnDef extends BaseColumn {
  dataType: 'composite';
  composedOf: { field: string; role: CompositeRole }[];
  filterable?: boolean;
}

export type ColumnConfig = FieldColumn | CompositeColumnDef;

export function isFieldColumn(col: ColumnConfig): col is FieldColumn {
  return col.dataType !== 'composite';
}

export function isCompositeColumn(col: ColumnConfig): col is CompositeColumnDef {
  return col.dataType === 'composite';
}

// ─── Data ─────────────────────────────────────────────────────────────────────

export interface SavedView {
  id: string;
  name: string;
  columnOrder: string[];
  columnVisibility: Record<string, boolean>;
  columnWidths: Record<string, number>;
  filters: Record<string, FilterValue>;
  sort: SortConfig[];
}

export interface DataRow {
  rowId: string;
  id?: string;
  version?: number;
  values: Record<string, unknown>;
  /**
   * Persisted cell values when `values` holds display labels
   * (assignee names, lookup labels). Editors must read this for save.
   */
  rawValues?: Record<string, unknown>;
  subRows?: DataRow[];
  pinnedDirection?: 'top' | 'bottom' | null;
}

export type RowData = {
  rowId?: string;
  id?: string;
  version?: number;
  values: Record<string, unknown>;
  rawValues?: Record<string, unknown>;
  subRows?: DataRow[];
  pinnedDirection?: 'top' | 'bottom' | null;
};

// ─── Table State ──────────────────────────────────────────────────────────────

export interface SortConfig {
  key: string;
  direction: 'asc' | 'desc';
}

export type FilterOp =
  | 'contains'
  | 'equals'
  | 'startsWith'
  | 'between'
  | 'in'
  | 'gte'
  | 'lte';

export interface TextFilterValue {
  op: 'contains' | 'equals' | 'startsWith';
  value: string;
}

export interface NumberFilterValue {
  op: 'between' | 'equals' | 'gte' | 'lte';
  value: number | null;
  value2?: number | null;
}

export interface SetFilterValue {
  op: 'in';
  value: string[];
}

export interface BooleanFilterValue {
  op: 'equals';
  value: boolean | null;
}

export type FilterValue =
  | TextFilterValue
  | NumberFilterValue
  | SetFilterValue
  | BooleanFilterValue;

// ─── Processed Result ─────────────────────────────────────────────────────────

export interface ProcessedResult {
  paginatedRows: DataRow[];
  filteredCount: number;
  totalCount: number;
  totalPages: number;
}

// ─── Component Props ──────────────────────────────────────────────────────────

export interface CellRendererProps {
  value: unknown;
  row: DataRow;
  column: ColumnConfig;
  allColumns: ColumnConfig[];
  isDarkMode: boolean;
  onDirectEdit?: (value: any) => void;
}

export interface CellEditorProps {
  value: unknown;
  row: DataRow;
  column: ColumnConfig;
  onSave: (newValue: unknown) => void;
  onSaveBatch?: (updates: Record<string, unknown>) => void;
  onCancel: () => void;
  isDarkMode: boolean;
  autoFocus?: boolean;
}

export interface FilterComponentProps {
  column: ColumnConfig;
  allColumns: ColumnConfig[];
  currentFilter: FilterValue | undefined;
  onFilterChange: (filter: FilterValue | null) => void;
  onClose: () => void;
  isDarkMode: boolean;
  /** Set/multi-select filters report live selected/total while the panel is open. */
  onDraftSelectionChange?: (selected: number, total: number) => void;
}

// ─── Pending Delete (for undo toast) ─────────────────────────────────────────

export interface PendingDelete {
  rowId: string;
  row: DataRow;
  timerId: ReturnType<typeof setTimeout>;
  index: number;
}

export interface PendingEdit {
  id: string; // unique ID for the edit batch
  originalRows: DataRow[];
  timerId: ReturnType<typeof setTimeout>;
}

// ─── Conditional Formatting ──────────────────────────────────────────────────

export type FormatScope = 'cell' | 'row';
export type FormatConditionMode = 'simple' | 'formula';
export type FormatOp =
  | 'equals'
  | 'contains'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'empty'
  | 'notEmpty';
export type FormatFontWeight = 'normal' | 'medium' | 'semibold' | 'bold';

export interface ConditionalFormatStyle {
  backgroundColor?: string;
  color?: string;
  fontWeight?: FormatFontWeight;
}

export interface ConditionalFormatRule {
  id: string;
  name?: string;
  scope: FormatScope;
  conditionMode: FormatConditionMode;
  whenColumnKey?: string;
  op?: FormatOp;
  value?: string | number | boolean;
  conditionFormula?: string;
  /** Columns to style when scope === 'cell' (one or many). */
  targetColumnKeys?: string[];
  /** @deprecated Prefer targetColumnKeys; kept for prefs migration. */
  targetColumnKey?: string;
  style: ConditionalFormatStyle;
  enabled: boolean;
}

// ─── Feature Flags & Modular Configuration ─────────────────────────────────────

export type DetailViewMode =
  | 'inline-subtable'
  | 'sidebar-drawer'
  | 'page-redirect'
  | 'open-modal'
  | 'copy-column-value'
  | 'filter-by-column'
  | 'toggle-column-vis'
  | 'sort-column';

export type SelectionColumnMode = 'checkbox' | 'checkbox-and-icon' | 'icon-only' | 'none';

export interface CustomIconElement {
  id: string;
  label: string;
  iconName: string;
  action: DetailViewMode;
  targetColumnKey?: string;
  showSubRowCount?: boolean;
  enabled: boolean;
}

export interface SelectionColumnConfig {
  mode?: SelectionColumnMode;
  width?: number;
  iconName?: string;
  renderIcon?: (row: DataRow, isExpanded?: boolean) => React.ReactNode;
  onIconClick?: (row: DataRow, e: React.MouseEvent) => void;
  renderHeaderIcon?: () => React.ReactNode;
  elementOrder?: string[];
  showSubRowCount?: boolean;
  expanderIcon?: string;
  expanderOperation?: DetailViewMode;
  detailViewMode?: DetailViewMode;
  customIconElements?: CustomIconElement[];
  onOpenDrawer?: (row: DataRow) => void;
  onRedirectPage?: (row: DataRow) => void;
  onOpenModal?: (row: DataRow) => void;
  onFilterColumn?: (key: string, value: any) => void;
  onToggleColumnVis?: (key: string) => void;
  onSortColumn?: (key: string) => void;
}

export type RowActionType = 'edit' | 'delete' | 'share' | 'open-modal' | 'sidebar-drawer' | 'copy-column-value';

export interface CustomRowActionButton {
  id: string;
  label: string;
  action: RowActionType;
  iconName: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  enabled: boolean;
  targetColumnKey?: string;
}

/** Feature Builder presets for the sticky Actions column width. */
export type ActionsColumnWidthPreset = 'compact' | 'default' | 'comfortable';

export const ACTIONS_COLUMN_WIDTH_PRESETS: Record<ActionsColumnWidthPreset, number> = {
  // Edit + Delete icons only — keep tight so the column doesn’t look empty-padded.
  compact: 72,
  default: 104,
  comfortable: 144,
};

export const ACTIONS_COLUMN_WIDTH_OPTIONS = [
  { value: 'compact' as const, label: 'Compact', hint: 'Tight — Edit + Delete only' },
  { value: 'default' as const, label: 'Default', hint: 'Balanced for typical action sets' },
  { value: 'comfortable' as const, label: 'Comfortable', hint: 'Room for Explore / Duplicate / extras' },
];

export const DEFAULT_ACTIONS_COLUMN_WIDTH_PRESET: ActionsColumnWidthPreset = 'default';

export const resolveActionsColumnWidthPreset = (value: unknown): ActionsColumnWidthPreset => {
  if (value === 'compact' || value === 'default' || value === 'comfortable') return value;
  return DEFAULT_ACTIONS_COLUMN_WIDTH_PRESET;
};

export interface RowActionsConfig {
  width?: number;
  /** Feature Builder size preset — preferred over freeform width. */
  widthPreset?: ActionsColumnWidthPreset;
  label?: string;
  showLabel?: boolean;
  showOnHover?: boolean;
  showEdit?: boolean;
  showDelete?: boolean;
  /** Explore / drill-into row (destination wired by page via onExploreRow) */
  showExplore?: boolean;
  /** Duplicate row (page creates a copy via onDuplicateRow) */
  showDuplicate?: boolean;
  /** Fallback "edit record in sidebar" icon. Defaults to shown. */
  showRecordSidebar?: boolean;
  iconName?: string;
  customButtons?: CustomRowActionButton[];
  renderCustomActions?: (row: DataRow) => React.ReactNode;
}

/** Resolve Actions column px from preset and optional explicit width. */
export const resolveActionsColumnWidthPx = (
  rowActions?: Pick<RowActionsConfig, 'width' | 'widthPreset'> | null,
): number => {
  const preset = resolveActionsColumnWidthPreset(rowActions?.widthPreset);
  const fromPreset = ACTIONS_COLUMN_WIDTH_PRESETS[preset];
  const explicit = Number(rowActions?.width);
  if (Number.isFinite(explicit) && explicit > 0) {
    // Prefer preset when width matches a known preset (Feature Builder sets both).
    const matched = (Object.keys(ACTIONS_COLUMN_WIDTH_PRESETS) as ActionsColumnWidthPreset[]).find(
      (k) => ACTIONS_COLUMN_WIDTH_PRESETS[k] === explicit,
    );
    if (matched) return ACTIONS_COLUMN_WIDTH_PRESETS[matched];
    // Legacy numeric width without preset.
    if (!rowActions?.widthPreset) {
      if (explicit >= 130) return ACTIONS_COLUMN_WIDTH_PRESETS.comfortable;
      if (explicit <= 88) return ACTIONS_COLUMN_WIDTH_PRESETS.compact;
      return ACTIONS_COLUMN_WIDTH_PRESETS.default;
    }
    return Math.max(40, Math.round(explicit));
  }
  return fromPreset;
};

export interface SummaryChipConfig {
  id: string;
  fieldKey: string;
  aggregations: AggregationType[];
}

export const MAX_AGGREGATIONS_PER_CHIP = 3;

/** One set of grid lines: horizontal (between rows) or vertical (between columns). */
export interface GridLineConfig {
  show?: boolean;
  /** Thickness in px (1–6). */
  width?: number;
  /** Hex colour like #13C296. Empty = the theme's default line colour. */
  color?: string;
  /** 0–100. */
  opacity?: number;
}

export interface GridLinesConfig {
  horizontal?: GridLineConfig;
  vertical?: GridLineConfig;
}

export const GRID_LINE_MIN_PX = 1;
export const GRID_LINE_MAX_PX = 6;

const clampLinePx = (n: unknown, fallback: number) => {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return fallback;
  return Math.min(GRID_LINE_MAX_PX, Math.max(GRID_LINE_MIN_PX, v));
};

/** Defaults: horizontal + vertical lines on (1px) with soft gray strokes. */
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
export const DEFAULT_GRID_LINE_HORIZONTAL_COLOR = '#D6D6D6';
export const DEFAULT_GRID_LINE_VERTICAL_COLOR = '#D6D6D6';

const resolveLine = (
  l: GridLineConfig | undefined,
  show: boolean,
  defaultColor: string,
): Required<GridLineConfig> => {
  const opacity = Math.round(Number(l?.opacity ?? 100));
  return {
    show: l?.show ?? show,
    width: clampLinePx(l?.width, 1),
    color: l?.color && HEX_COLOR.test(l.color) ? l.color : defaultColor,
    opacity: Number.isFinite(opacity) ? Math.min(100, Math.max(0, opacity)) : 100,
  };
};

export const resolveGridLines = (g?: GridLinesConfig): { horizontal: Required<GridLineConfig>; vertical: Required<GridLineConfig> } => ({
  horizontal: resolveLine(g?.horizontal, true, DEFAULT_GRID_LINE_HORIZONTAL_COLOR),
  vertical: resolveLine(g?.vertical, true, DEFAULT_GRID_LINE_VERTICAL_COLOR),
});

/** Colours for one theme mode. Empty = keep the built-in look. */
export interface TableColorSet {
  headerBg?: string;
  headerText?: string;
  /** Alternate (zebra) row colour. */
  stripeBg?: string;
  footerBg?: string;
  footerText?: string;
}

export interface TableColorsConfig {
  /** 'default' | a preset id | 'custom' (uses `light` / `dark` below). */
  preset?: string;
  /** Alternate row colours on/off. */
  stripe?: boolean;
  light?: TableColorSet;
  dark?: TableColorSet;
}

/** Rows-per-page choices shared by the footer picker and the Feature Builder default. */
export const PAGE_SIZE_OPTIONS = [10, 15, 20, 25, 50, 100, 200, 500] as const;
export const DEFAULT_PAGE_SIZE = 20;

export const ROW_HEIGHT_MIN_PX = 28;
export const ROW_HEIGHT_MAX_PX = 200;

/** How column header labels behave when text is wider than the column. */
export type HeaderTextWrap = 'ellipsis' | 'wrap2' | 'wrap3';

export const HEADER_TEXT_WRAP_OPTIONS = [
  { value: 'ellipsis' as const, label: 'Ellipsis', hint: 'One line; overflow shows …' },
  { value: 'wrap2' as const, label: '2 lines', hint: 'Wrap up to 2 lines, then clip' },
  { value: 'wrap3' as const, label: '3 lines', hint: 'Wrap up to 3 lines, then clip' },
];

export const DEFAULT_HEADER_TEXT_WRAP: HeaderTextWrap = 'wrap2';

export const resolveHeaderTextWrap = (value: unknown): HeaderTextWrap => {
  if (value === 'wrap2' || value === 'wrap3' || value === 'ellipsis') return value;
  return DEFAULT_HEADER_TEXT_WRAP;
};

/** Exam Day / status chip palette (completed · partial · pending). */
export interface StatusColorsConfig {
  /** Preset id from STATUS_COLOR_PRESETS (`classic`, `ocean`, …). */
  preset?: string;
}

export interface TableFeaturesConfig {
  gridLines?: GridLinesConfig;
  tableColors?: TableColorsConfig;
  /** Colored status dots (Male/Female/Max Status, etc.). */
  statusColors?: StatusColorsConfig;
  /** Fixed row height in px. 0 / unset = follow the Density setting. */
  rowHeight?: number;
  /** Rows shown per page when the table opens (users can still change it in the footer). */
  defaultPageSize?: number;
  /** Column header label overflow: ellipsis (1 line) or wrap 2 / 3 lines. */
  headerTextWrap?: HeaderTextWrap;
  enableRowSelection?: boolean;
  enableActionsColumn?: boolean;
  selectionColumn?: SelectionColumnConfig;
  rowActions?: RowActionsConfig;
  enableSearch?: boolean;
  enableAddRow?: boolean;
  enableRefresh?: boolean;
  enableDensity?: boolean;
  enableExport?: boolean;
  /** CSV import control in the table toolbar */
  enableImport?: boolean;
  enableSavedViews?: boolean;
  enableFullScreen?: boolean;
  enableSettings?: boolean;
  enableBulkActions?: boolean;
  /** Click anywhere on a row to toggle its selection. Off = checkbox only. Default on. */
  enableRowClickSelect?: boolean;
  enableColumnPinning?: boolean;
  enableColumnSorting?: boolean;
  enableColumnFiltering?: boolean;
  enableColumnResizing?: boolean;
  enableColumnReorder?: boolean;
  enableAddColumn?: boolean;
  enableCellEditing?: boolean;
  enableContextMenu?: boolean;
  enableFooter?: boolean;
  enableSummaryChips?: boolean;
  enableQuickFilters?: boolean;
  summaryChips?: SummaryChipConfig[];
  enableSidebar?: boolean;
  enableSubRows?: boolean;
  subRowsConfig?: SubRowsConfig;
}

export interface SubRowRenderProps {
  parentRow: DataRow;
  subRows: DataRow[];
  subRowColumns: ColumnConfig[];
  isDarkMode: boolean;
}

export interface SubRowsConfig {
  mode?: 'nested' | 'tree';
  subRowColumns?: ColumnConfig[];
  getSubRowColumns?: (parentRow: DataRow) => ColumnConfig[];
  renderSubRows?: (props: SubRowRenderProps) => React.ReactNode;
  getRenderSubRows?: (parentRow: DataRow) => ((props: SubRowRenderProps) => React.ReactNode) | undefined;
}

export const DEFAULT_FEATURES: Required<Omit<TableFeaturesConfig, 'rowActions' | 'selectionColumn' | 'subRowsConfig' | 'summaryChips' | 'gridLines' | 'tableColors' | 'statusColors'>> & {
  gridLines: GridLinesConfig;
  tableColors: TableColorsConfig;
  statusColors: StatusColorsConfig;
  selectionColumn: SelectionColumnConfig;
  rowActions: RowActionsConfig;
  subRowsConfig?: SubRowsConfig;
  summaryChips?: SummaryChipConfig[];
} = {
  gridLines: {
    horizontal: { show: true, width: 1, color: '#D6D6D6', opacity: 100 },
    vertical: { show: true, width: 1, color: '#D6D6D6', opacity: 100 },
  },
  rowHeight: 0,
  defaultPageSize: DEFAULT_PAGE_SIZE,
  headerTextWrap: DEFAULT_HEADER_TEXT_WRAP,
  tableColors: { preset: 'default', stripe: false, light: {}, dark: {} },
  statusColors: { preset: 'classic' },
  enableRowSelection: true,
  enableActionsColumn: true,
  selectionColumn: {
    mode: 'checkbox',
    renderIcon: undefined,
    onIconClick: undefined,
    renderHeaderIcon: undefined,
  },
  rowActions: {
    showOnHover: true,
    showEdit: true,
    showDelete: true,
    showExplore: false,
    showDuplicate: false,
    showLabel: true,
    label: 'Actions',
    widthPreset: DEFAULT_ACTIONS_COLUMN_WIDTH_PRESET,
    width: ACTIONS_COLUMN_WIDTH_PRESETS[DEFAULT_ACTIONS_COLUMN_WIDTH_PRESET],
    renderCustomActions: undefined,
  },
  enableSearch: true,
  enableAddRow: true,
  enableRefresh: true,
  enableDensity: true,
  enableExport: true,
  enableImport: true,
  enableSavedViews: true,
  enableFullScreen: true,
  enableSettings: true,
  enableBulkActions: true,
  enableRowClickSelect: false,
  enableColumnPinning: true,
  enableColumnSorting: true,
  enableColumnFiltering: true,
  enableColumnResizing: true,
  enableColumnReorder: true,
  enableAddColumn: false,
  enableCellEditing: true,
  enableContextMenu: true,
  enableFooter: true,
  enableSummaryChips: false,
  enableQuickFilters: false,
  summaryChips: [],
  enableSidebar: true,
  enableSubRows: true,
  subRowsConfig: undefined,
};



export interface ActiveTableUser {
  id: string;
  name: string;
  email?: string;
  role?: string;
  avatarUrl?: string;
}

/** CSS colour for a grid line: its hex (or the theme default) at the chosen opacity. */
/** Soft dark-mode stroke — visible without the shiny light-gray glare. */
export const DEFAULT_GRID_LINE_COLOR_DARK = 'rgba(255, 255, 255, 0.14)';

export const lineColorValue = (line: Required<GridLineConfig>, isDarkMode: boolean): string => {
  const raw = String(line.color || '').trim();
  const isDefaultLight =
    !raw ||
    raw.toUpperCase() === DEFAULT_GRID_LINE_HORIZONTAL_COLOR.toUpperCase() ||
    raw.toUpperCase() === DEFAULT_GRID_LINE_VERTICAL_COLOR.toUpperCase() ||
    raw.toUpperCase() === '#E5E7EB';
  const base = isDarkMode && isDefaultLight
    ? DEFAULT_GRID_LINE_COLOR_DARK
    : raw || (isDarkMode ? DEFAULT_GRID_LINE_COLOR_DARK : '#e5e7eb');
  return line.opacity >= 100 ? base : `color-mix(in srgb, ${base} ${line.opacity}%, transparent)`;
};
