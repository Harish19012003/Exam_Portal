import type { FirstColumnElementKey } from '../../hooks/useTableFeatureConfig';
import type {
  ActionsColumnWidthPreset,
  ColumnConfig,
  CustomIconElement,
  CustomRowActionButton,
  DetailViewMode,
  GridLinesConfig,
  HeaderTextWrap,
  RowActionType,
  SummaryChipConfig,
  TableColorsConfig,
  TableFeaturesConfig,
} from '../../types';

export interface ConstructionSidebarProps {
  onClose: () => void;
  isDarkMode: boolean;
  columns?: ColumnConfig[];
  customIconElements?: CustomIconElement[];
  onAddCustomIconElement?: (presetAction?: DetailViewMode) => void;
  onRemoveCustomIconElement?: (id: string) => void;
  onUpdateCustomIconElement?: (id: string, updates: Partial<CustomIconElement>) => void;
  firstColOrder?: string[];
  onReorderFirstCol?: (newOrder: string[]) => void;
  onOpenIconPickerForElement?: (id: string) => void;
  enableTriggerIcon?: boolean;
  onToggleTriggerIcon?: () => void;
  orderedElementKeys?: FirstColumnElementKey[];
  onReorderFirstColumnElements?: (newOrder: FirstColumnElementKey[]) => void;
  customFeatures: TableFeaturesConfig;
  onToggleFeature: (key: keyof TableFeaturesConfig) => void;
  onUpdateSummaryChips?: (chips: SummaryChipConfig[]) => void;
  actionsAlwaysVisible: boolean;
  onToggleActionsAlwaysVisible: () => void;
  onOpenIconPicker: () => void;
  detailViewMode?: DetailViewMode;
  onDetailViewModeChange?: (mode: DetailViewMode) => void;
  customDetailIcon?: string;
  expanderIcon?: string;
  onOpenExpanderIconPicker?: () => void;
  expanderOperation?: DetailViewMode;
  onExpanderOperationChange?: (mode: DetailViewMode) => void;
  showSubRowCount?: boolean;
  onToggleSubRowCount?: () => void;
  customRowActionButtons?: CustomRowActionButton[];
  onAddCustomRowActionButton?: (presetAction?: RowActionType) => void;
  onRemoveCustomRowActionButton?: (id: string) => void;
  onUpdateCustomRowActionButton?: (id: string, updates: Partial<CustomRowActionButton>) => void;
  onOpenIconPickerForActionButton?: (id: string) => void;
  onOpenColorPickerForActionButton?: (id: string) => void;
  /** Portal admin: persist Feature Builder for all members */
  onSaveFeatures?: () => void | Promise<void>;
  isSavingFeatures?: boolean;
  featuresDirty?: boolean;
  onPatchGridLines?: (patch: GridLinesConfig) => void;
  onSetRowHeight?: (px: number) => void;
  onSetDefaultPageSize?: (rows: number) => void;
  onSetHeaderTextWrap?: (mode: HeaderTextWrap) => void;
  onPatchTableColors?: (patch: TableColorsConfig) => void;
  onPatchStatusColors?: (patch: import('../../types').StatusColorsConfig) => void;
  onPatchRowActions?: (patch: {
    showExplore?: boolean;
    showDuplicate?: boolean;
    showEdit?: boolean;
    showDelete?: boolean;
    widthPreset?: ActionsColumnWidthPreset;
    width?: number;
  }) => void;
}