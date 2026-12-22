import { useState } from 'react';
import {
  FeatureBuilderPanel,
  FeatureCategoryTabs,
  SectionLabel,
  ToggleRow,
} from '../../../DynamicData/FeatureBuilderParts';
import { Check, Palette, Table, Type, Rows3, SlidersHorizontal, Layers, Columns, Plus, Trash2 } from 'lucide-react';
import type { FirstColumnElementKey } from '../../hooks/useTableFeatureConfig';
import type { FeatureScope } from '../../../DynamicData/viewFeatures';
import type { TableFeaturesConfig } from '../../types';
import {
  ACTIONS_COLUMN_WIDTH_OPTIONS,
  ACTIONS_COLUMN_WIDTH_PRESETS,
  DEFAULT_PAGE_SIZE,
  HEADER_TEXT_WRAP_OPTIONS,
  PAGE_SIZE_OPTIONS,
  ROW_HEIGHT_MAX_PX,
  ROW_HEIGHT_MIN_PX,
  resolveActionsColumnWidthPreset,
  resolveGridLines,
  resolveHeaderTextWrap,
} from '../../types';
import {
  getTableFeatureItemsForSection,
  FEATURE_SECTION_FIND,
  FEATURE_SECTION_CHROME,
  FEATURE_SECTION_STRUCTURE,
} from '../../../DynamicData/viewFeatures';
import { SummaryChipsEditor } from '../../../DynamicData/SummaryChipsEditor';
import { QuickFiltersEditor } from '../../../DynamicData/QuickFiltersEditor';
import { LabelWithInfo } from '../../../DynamicData/RecordDesignSidebar';
import {
  BUILDER_CATEGORIES,
  ROW_ACTION_SELECT_OPTIONS,
  TRIGGER_ACTION_OPTIONS,
  EXPANDER_ACTION_OPTIONS,
  formatRowHeightOption,
  ROW_HEIGHT_DROPDOWN_PRESETS,
  type BuilderCategoryId,
} from './builderConstants';
import {
  FeatureSelectRow,
  ActionSelect,
  ColumnSelect,
  ActionColorButton,
  ConfigurableToggleRow,
  DraggableToggleCard,
  TableColorsEditor,
  StatusColorsEditor,
  LineStyleFields,
} from './parts';
import type { ConstructionSidebarProps } from './types';

export function ConstructionSidebar({
  onClose,
  isDarkMode,
  columns = [],
  customIconElements = [],
  onAddCustomIconElement,
  onRemoveCustomIconElement,
  onUpdateCustomIconElement,
  firstColOrder: _firstColOrder = ['checkbox'],
  onReorderFirstCol: _onReorderFirstCol,
  onOpenIconPickerForElement,
  enableTriggerIcon = false,
  onToggleTriggerIcon: _onToggleTriggerIcon,
  orderedElementKeys = ['expander', 'checkbox', 'icon'],
  onReorderFirstColumnElements,
  customFeatures,
  onToggleFeature,
  onUpdateSummaryChips: _onUpdateSummaryChips,
  actionsAlwaysVisible,
  onToggleActionsAlwaysVisible,
  onOpenIconPicker: _onOpenIconPicker,
  detailViewMode: _detailViewMode = 'sidebar-drawer',
  onDetailViewModeChange: _onDetailViewModeChange,
  customDetailIcon = 'external-link',
  expanderIcon: _expanderIcon = 'chevron',
  onOpenExpanderIconPicker: _onOpenExpanderIconPicker,
  expanderOperation: _expanderOperation = 'inline-subtable',
  onExpanderOperationChange: _onExpanderOperationChange,
  showSubRowCount: _showSubRowCount = true,
  onToggleSubRowCount: _onToggleSubRowCount,
  customRowActionButtons = [],
  onAddCustomRowActionButton,
  onRemoveCustomRowActionButton,
  onUpdateCustomRowActionButton,
  onOpenIconPickerForActionButton,
  onOpenColorPickerForActionButton: _onOpenColorPickerForActionButton,
  onSaveFeatures,
  isSavingFeatures = false,
  featuresDirty = false,
  onPatchRowActions,
  onPatchGridLines,
  onSetRowHeight,
  onSetDefaultPageSize,
  onSetHeaderTextWrap,
  onPatchTableColors,
  onPatchStatusColors,
}: ConstructionSidebarProps) {
  const [builderCategory, setBuilderCategory] = useState<BuilderCategoryId>('general');
  const headerTextWrap = resolveHeaderTextWrap(customFeatures.headerTextWrap);
  const currentRowHeightPx = Number(customFeatures.rowHeight) > 0 ? Number(customFeatures.rowHeight) : 0;
  const rowHeightOptions = (() => {
    const presetSet = new Set<number>(ROW_HEIGHT_DROPDOWN_PRESETS);
    if (currentRowHeightPx > 0 && !presetSet.has(currentRowHeightPx)) presetSet.add(currentRowHeightPx);
    return Array.from(presetSet).sort((a, b) => a - b).map(formatRowHeightOption);
  })();
  const actionsWidthPreset = resolveActionsColumnWidthPreset(
    customFeatures.rowActions?.widthPreset ??
      (Number(customFeatures.rowActions?.width) >= 130
        ? 'comfortable'
        : Number(customFeatures.rowActions?.width) <= 88
          ? 'compact'
          : 'default'),
  );
  const [draggedKey, setDraggedKey] = useState<FirstColumnElementKey | null>(null);

  const hasCheckbox = Boolean(customFeatures.enableRowSelection);
  const hasSubRows = Boolean(customFeatures.enableSubRows);
  const hasIcon = Boolean(enableTriggerIcon);

  const activeElements: string[] = [];

  orderedElementKeys.forEach(seqItem => {
    if (seqItem === 'expander' && hasSubRows) {
      activeElements.push(`[ > ] Expander`);
    }
    if (seqItem === 'checkbox' && hasCheckbox) {
      activeElements.push('[ ✓ ] Checkbox');
    }
    if (seqItem === 'icon' && hasIcon) {
      activeElements.push(`[ ↗ ] ${customDetailIcon}`);
    }
  });

  const handleDragStart = (key: FirstColumnElementKey) => (e: React.DragEvent) => {
    setDraggedKey(key);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = (targetKey: FirstColumnElementKey) => (e: React.DragEvent) => {
    e.preventDefault();
    if (!draggedKey || draggedKey === targetKey) return;

    const newOrder = [...orderedElementKeys];
    const dragIdx = newOrder.indexOf(draggedKey);
    const dropIdx = newOrder.indexOf(targetKey);

    if (dragIdx !== -1 && dropIdx !== -1) {
      newOrder.splice(dragIdx, 1);
      newOrder.splice(dropIdx, 0, draggedKey);
      onReorderFirstColumnElements?.(newOrder);
    }
    setDraggedKey(null);
  };

  // Intent-grouped catalog rows (table-supported).
  const findItems = getTableFeatureItemsForSection(FEATURE_SECTION_FIND) as {
    key: keyof TableFeaturesConfig;
    label: string;
    subtitle?: string;
    scope: FeatureScope;
  }[];
  const chromeItems = getTableFeatureItemsForSection(FEATURE_SECTION_CHROME) as {
    key: keyof TableFeaturesConfig;
    label: string;
    subtitle?: string;
    scope: FeatureScope;
  }[];
  const structureItems = getTableFeatureItemsForSection(FEATURE_SECTION_STRUCTURE) as {
    key: keyof TableFeaturesConfig;
    label: string;
    subtitle?: string;
    scope: FeatureScope;
  }[];

  const interactExtras: { key: keyof TableFeaturesConfig; label: string; subtitle?: string; scope: FeatureScope }[] = [
    { key: 'enableCellEditing', label: 'Inline Cell Editing', subtitle: 'Click a cell to edit its value', scope: 'view' },
    { key: 'enableBulkActions', label: 'Bulk Edit', subtitle: 'Select rows with the checkbox, then edit one field for all of them at once (also shows bulk delete)', scope: 'view' },
    { key: 'enableRowClickSelect', label: 'Click Row to Select', subtitle: 'Click anywhere on a row to check it. When off, rows are selected with the checkbox only', scope: 'view' },
  ];
  const summarizeExtras: { key: keyof TableFeaturesConfig; label: string; subtitle?: string; scope: FeatureScope }[] = [
    { key: 'enableFooter', label: 'Aggregation Footer', subtitle: 'Sum, average, count at the bottom of the grid', scope: 'view' },
  ];

  return (
    <FeatureBuilderPanel
      isDarkMode={isDarkMode}
      onClose={onClose}
      subtitle={
        onSaveFeatures
          ? featuresDirty
            ? 'Unsaved changes · Publish from the bar at the bottom'
            : 'Saved for all portal members'
          : 'Grouped by intent · Shared = every supporting view'
      }
      tabs={
        <FeatureCategoryTabs
          tabs={BUILDER_CATEGORIES}
          activeId={builderCategory}
          onChange={id => setBuilderCategory(id as BuilderCategoryId)}
          isDarkMode={isDarkMode}
        />
      }
    >
          {builderCategory === 'general' ? (
          <>
          {/* Find & Filter */}
          <section className="space-y-2">
            <SectionLabel icon={SlidersHorizontal} isDarkMode={isDarkMode}>Find & Filter</SectionLabel>
            <div className="space-y-2">
              {findItems
                .filter(i => i.key !== 'enableQuickFilters')
                .map(({ key, label, subtitle, scope }) => (
                  <ToggleRow
                    key={key}
                    label={label}
                    subtitle={subtitle}
                    scope={scope}
                    isActive={Boolean(customFeatures[key])}
                    onClick={() => onToggleFeature(key)}
                    isDarkMode={isDarkMode}
                  />
                ))}
              <ConfigurableToggleRow
                label="Quick Filters"
                subtitle="Filter bar under chips — choose fields (synced with header on matching fields)"
                isActive={Boolean(customFeatures.enableQuickFilters)}
                onToggle={() => onToggleFeature('enableQuickFilters')}
                isDarkMode={isDarkMode}
              >
                <QuickFiltersEditor isDarkMode={isDarkMode} columns={columns} compact />
              </ConfigurableToggleRow>
            </div>
          </section>

          {/* Summarize */}
          <section className="space-y-2">
            <SectionLabel icon={Table} isDarkMode={isDarkMode}>Summarize</SectionLabel>
            <div className="space-y-2">
              <ConfigurableToggleRow
                label="Summary Chips"
                subtitle="Headline field totals above every view — up to 3 aggregations per chip"
                isActive={Boolean(customFeatures.enableSummaryChips)}
                onToggle={() => onToggleFeature('enableSummaryChips')}
                isDarkMode={isDarkMode}
              >
                <SummaryChipsEditor isDarkMode={isDarkMode} columns={columns} compact />
              </ConfigurableToggleRow>
              {summarizeExtras.map(({ key, label, subtitle, scope }) => (
                <ToggleRow
                  key={key}
                  label={label}
                  subtitle={subtitle}
                  scope={scope}
                  isActive={Boolean(customFeatures[key])}
                  onClick={() => onToggleFeature(key)}
                  isDarkMode={isDarkMode}
                />
              ))}
            </div>
          </section>

          {/* View Chrome */}
          <section className="space-y-2">
            <SectionLabel icon={SlidersHorizontal} isDarkMode={isDarkMode}>View Chrome</SectionLabel>
            <div className="space-y-2">
              {chromeItems.map(({ key, label, subtitle, scope }) => (
                <ToggleRow
                  key={key}
                  label={label}
                  subtitle={subtitle}
                  scope={scope}
                  isActive={Boolean(customFeatures[key])}
                  onClick={() => onToggleFeature(key)}
                  isDarkMode={isDarkMode}
                />
              ))}
            </div>
          </section>

          {/* Interact */}
          <section className="space-y-2">
            <SectionLabel icon={Layers} isDarkMode={isDarkMode}>Interact</SectionLabel>
            <div className="space-y-2">
              {interactExtras.map(({ key, label, subtitle, scope }) => (
                <ToggleRow
                  key={key}
                  label={label}
                  subtitle={subtitle}
                  scope={scope}
                  isActive={Boolean(customFeatures[key])}
                  onClick={() => onToggleFeature(key)}
                  isDarkMode={isDarkMode}
                />
              ))}
            </div>
          </section>

          {/* Default rows per page — same card language as Interact / Grid Lines */}
          <section className="space-y-2">
            <SectionLabel icon={Rows3} isDarkMode={isDarkMode}>Default Rows Visible</SectionLabel>
            <FeatureSelectRow
              label="Rows shown per page"
              subtitle="How many rows the table shows when it opens. Users can still change it in the footer."
              value={String(Number(customFeatures.defaultPageSize) || DEFAULT_PAGE_SIZE)}
              options={PAGE_SIZE_OPTIONS.map(String)}
              isDarkMode={isDarkMode}
              menuWidth={88}
              onChange={v => {
                const next = Number(v);
                if (!next) return;
                onSetDefaultPageSize?.(next);
              }}
            />
          </section>
          </>
          ) : null}

          {builderCategory === 'structure' ? (
          <>
          {/* First Column Interactive Drag & Drop Controls */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-1 mb-2">
              <SectionLabel icon={Columns} isDarkMode={isDarkMode}>First Column Controls</SectionLabel>
              <span className="text-[10px] font-semibold text-[#13C296] bg-[#13C296]/15 px-2 py-0.5 rounded-full">
                Drag ⠿ to Reorder
              </span>
            </div>

            <div className="space-y-2">
              {/* Checkbox (Default First Element) */}
              <DraggableToggleCard
                label="Row Selection Checkbox"
                isActive={hasCheckbox}
                onToggle={() => onToggleFeature('enableRowSelection')}
                isDarkMode={isDarkMode}
                onDragStart={handleDragStart('checkbox')}
                onDragOver={handleDragOver}
                onDrop={handleDrop('checkbox')}
                isDragging={draggedKey === 'checkbox'}
              >
                <div className="flex items-center justify-between gap-2">
                  <LabelWithInfo
                    label="Bulk Selection Action Bar"
                    info="Batch toolbar when one or more rows are selected"
                    isDarkMode={isDarkMode}
                    labelClassName="text-xs font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() => onToggleFeature('enableBulkActions')}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider transition-colors flex-shrink-0 ${customFeatures.enableBulkActions
                        ? 'bg-[#13C296]/20 text-[#0f9f7a]'
                        : isDarkMode
                          ? 'bg-gray-700 text-gray-200'
                          : 'bg-slate-200 text-slate-700 border border-slate-300/70'
                      }`}
                  >
                    {customFeatures.enableBulkActions ? 'ON' : 'OFF'}
                  </button>
                </div>
              </DraggableToggleCard>

              {/* Dynamically Created Custom Action Icon Elements */}
              {customIconElements?.map(item => (
                <DraggableToggleCard
                  key={item.id}
                  label={item.label}
                  onLabelChange={newLabel => onUpdateCustomIconElement?.(item.id, { label: newLabel })}
                  isActive={item.enabled}
                  onToggle={() => onUpdateCustomIconElement?.(item.id, { enabled: !item.enabled })}
                  onDelete={() => onRemoveCustomIconElement?.(item.id)}
                  isDarkMode={isDarkMode}
                  onDragStart={handleDragStart(item.id as any)}
                  onDragOver={handleDragOver}
                  onDrop={handleDrop(item.id as any)}
                  isDragging={draggedKey === item.id}
                >
                  <div className="flex flex-col gap-2 pt-0.5">
                    <div className="flex items-center gap-2">
                      <ActionSelect
                        value={item.action}
                        options={item.action === 'inline-subtable' ? EXPANDER_ACTION_OPTIONS : TRIGGER_ACTION_OPTIONS}
                        onChange={val => onUpdateCustomIconElement?.(item.id, { action: val })}
                        isDarkMode={isDarkMode}
                      />

                      <button
                        type="button"
                        onClick={() => onOpenIconPickerForElement?.(item.id)}
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors flex-shrink-0 ${isDarkMode
                            ? 'border-gray-700 bg-gray-800/80 text-gray-200 hover:border-[#13C296]'
                            : 'border-gray-300 bg-white text-gray-700 hover:border-[#13C296]'
                          }`}
                        title="Change icon"
                      >
                        <Palette className="h-3.5 w-3.5 text-[#13C296]" />
                        <span className="font-mono text-[#13C296] text-[11px] font-bold">{item.iconName}</span>
                      </button>
                    </div>

                    {['copy-column-value', 'filter-by-column', 'sort-column'].includes(item.action) && (
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-dashed border-gray-700/30">
                        <span className="text-[11px] text-gray-400 font-medium flex-shrink-0">Target Column</span>
                        <ColumnSelect
                          value={item.targetColumnKey || columns[0]?.key || ''}
                          columns={columns}
                          onChange={val => onUpdateCustomIconElement?.(item.id, { targetColumnKey: val })}
                          isDarkMode={isDarkMode}
                        />
                      </div>
                    )}

                    {item.action === 'inline-subtable' && (
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-dashed border-gray-700/30">
                        <span className="text-[11px] text-gray-400">Show Sub-Row Count Badge</span>
                        <button
                          type="button"
                          onClick={() => onUpdateCustomIconElement?.(item.id, { showSubRowCount: !item.showSubRowCount })}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider transition-colors ${item.showSubRowCount !== false
                              ? 'bg-[#13C296]/20 text-[#0f9f7a]'
                              : isDarkMode
                                ? 'bg-gray-700 text-gray-200'
                                : 'bg-slate-200 text-slate-700 border border-slate-300/70'
                            }`}
                        >
                          {item.showSubRowCount !== false ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    )}
                  </div>
                </DraggableToggleCard>
              ))}
            </div>

            {/* + Add Custom Action Icon Button */}
            <button
              type="button"
              onClick={() => onAddCustomIconElement?.()}
              className={`w-full mt-2.5 flex items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-2.5 text-xs font-bold transition-all ${isDarkMode
                  ? 'border-[#13C296]/40 text-[#13C296] hover:bg-[#13C296]/15 hover:border-[#13C296]'
                  : 'border-[#13C296]/50 text-[#13C296] hover:bg-[#13C296]/10 hover:border-[#13C296]'
                }`}
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Add Custom Action Icon</span>
            </button>

            <div className="mt-2.5 px-3 py-2 rounded-xl bg-[#13C296]/10 text-[11.5px] text-[#13C296] font-semibold leading-snug flex items-center justify-between">
              <span>Active 1st Column:</span>
              <span className="font-mono text-xs">
                {activeElements.length > 0 ? activeElements.join(' + ') : 'Row Selection Checkbox'}
              </span>
            </div>
          </section>

          {/* Row & Column Features */}
          <section className="space-y-2">
            <SectionLabel icon={Layers} isDarkMode={isDarkMode}>Row & Action Features</SectionLabel>

            <div className="space-y-2">
              <ConfigurableToggleRow
                label="Row Actions Column"
                subtitle="Inline action buttons (edit, delete, share, modal)"
                isActive={Boolean(customFeatures.enableActionsColumn)}
                onToggle={() => onToggleFeature('enableActionsColumn')}
                isDarkMode={isDarkMode}
              >
                <div className="flex flex-col gap-3 py-1">
                  {/* Actions column width */}
                  <div className="flex flex-col gap-2 pb-2 border-b border-dashed border-gray-700/30">
                    <LabelWithInfo
                      label="Actions column width"
                      info="Width of the sticky Actions column. Compact saves space when only Edit and Delete are shown."
                      isDarkMode={isDarkMode}
                      labelClassName="text-xs font-semibold"
                    />
                    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Actions column width">
                      {ACTIONS_COLUMN_WIDTH_OPTIONS.map((opt) => {
                        const active = actionsWidthPreset === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            title={opt.hint}
                            onClick={() =>
                              onPatchRowActions?.({
                                widthPreset: opt.value,
                                width: ACTIONS_COLUMN_WIDTH_PRESETS[opt.value],
                              })
                            }
                            className={`min-h-[32px] min-w-[44px] rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                              active
                                ? 'border-[#13C296] bg-[#13C296] text-white'
                                : isDarkMode
                                  ? 'border-gray-700 bg-gray-800/80 text-gray-200 hover:border-[#13C296]'
                                  : 'border-gray-300 bg-white text-gray-700 hover:border-[#13C296]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Always Visible Toggle */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-dashed border-gray-700/30">
                    <LabelWithInfo
                      label="Action Buttons Always Visible"
                      info={
                        actionsAlwaysVisible
                          ? 'Buttons stay visible on all rows'
                          : 'Buttons appear on row hover'
                      }
                      isDarkMode={isDarkMode}
                      labelClassName="text-xs font-semibold"
                    />
                    <button
                      type="button"
                      onClick={onToggleActionsAlwaysVisible}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider transition-colors flex-shrink-0 ${actionsAlwaysVisible
                          ? 'bg-[#13C296]/20 text-[#0f9f7a]'
                          : isDarkMode
                            ? 'bg-gray-700 text-gray-200'
                            : 'bg-slate-200 text-slate-700 border border-slate-300/70'
                        }`}
                    >
                      {actionsAlwaysVisible ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* Built-in Explore action */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-dashed border-gray-700/30">
                    <LabelWithInfo
                      label="Explore action"
                      info="Redirect-style button on each row — page defines what opens on click"
                      isDarkMode={isDarkMode}
                      labelClassName="text-xs font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onPatchRowActions?.({
                          showExplore: !customFeatures.rowActions?.showExplore,
                        })
                      }
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider transition-colors flex-shrink-0 ${
                        customFeatures.rowActions?.showExplore
                          ? 'bg-[#13C296]/20 text-[#0f9f7a]'
                          : isDarkMode
                            ? 'bg-gray-700 text-gray-200'
                            : 'bg-slate-200 text-slate-700 border border-slate-300/70'
                      }`}
                    >
                      {customFeatures.rowActions?.showExplore ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* Built-in Duplicate action */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-dashed border-gray-700/30">
                    <LabelWithInfo
                      label="Duplicate action"
                      info="Copy button — duplicates the row without auto-generated values"
                      isDarkMode={isDarkMode}
                      labelClassName="text-xs font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onPatchRowActions?.({
                          showDuplicate: !customFeatures.rowActions?.showDuplicate,
                        })
                      }
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider transition-colors flex-shrink-0 ${
                        customFeatures.rowActions?.showDuplicate
                          ? 'bg-[#13C296]/20 text-[#0f9f7a]'
                          : isDarkMode
                            ? 'bg-gray-700 text-gray-200'
                            : 'bg-slate-200 text-slate-700 border border-slate-300/70'
                      }`}
                    >
                      {customFeatures.rowActions?.showDuplicate ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* Action Buttons List */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                      <span>Action Buttons</span>
                      <span className="text-[10px] font-mono text-[#13C296]">{customRowActionButtons.length} Active</span>
                    </div>

                    {customRowActionButtons.length === 0 ? (
                      <div className={`p-3 rounded-xl border border-dashed text-center text-xs ${isDarkMode ? 'border-gray-800 text-gray-400 bg-gray-900/30' : 'border-gray-200 text-gray-500 bg-gray-50'
                        }`}>
                        No custom action buttons added yet. Click <span className="font-semibold text-[#13C296]">"+ Add Action Button"</span> below to create one.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {customRowActionButtons.map(btn => (
                          <div
                            key={btn.id}
                            className={`flex flex-col gap-2 p-2.5 rounded-xl border transition-all ${btn.enabled
                                ? isDarkMode ? 'border-[#13C296]/40 bg-[#182d27]/70' : 'border-[#13C296]/30 bg-teal-50/40'
                                : isDarkMode ? 'border-gray-800 bg-gray-800/30 opacity-60' : 'border-gray-200 bg-gray-50 opacity-60'
                              }`}
                          >
                            {/* Row 1: Check, Label, Color Palette, Delete */}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onUpdateCustomRowActionButton?.(btn.id, { enabled: !btn.enabled })}
                                className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full transition-colors ${btn.enabled ? 'bg-[#13C296] text-[#111c18]' : isDarkMode ? 'bg-gray-700' : 'bg-gray-200'
                                  }`}
                              >
                                {btn.enabled && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                              </button>

                              <input
                                type="text"
                                value={btn.label}
                                onChange={e => onUpdateCustomRowActionButton?.(btn.id, { label: e.target.value })}
                                placeholder="Button label..."
                                className="bg-transparent border-0 outline-none p-0 text-xs font-semibold text-inherit min-w-0 flex-1"
                              />

                              {/* Relative 5x5 Color Picker Popover */}
                              <ActionColorButton
                                color={btn.color || '#13C296'}
                                onChangeColor={c => onUpdateCustomRowActionButton?.(btn.id, { color: c })}
                                isDarkMode={isDarkMode}
                              />

                              <button
                                type="button"
                                onClick={() => onRemoveCustomRowActionButton?.(btn.id)}
                                className="p-1 rounded text-rose-400 hover:bg-rose-500/20 transition-colors flex-shrink-0 ml-1"
                                title="Delete action button"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Row 2: Action Type select & Icon Picker */}
                            <div className="flex items-center gap-2 pt-1 border-t border-dashed border-gray-700/20">
                              <ActionSelect
                                value={btn.action as any}
                                options={ROW_ACTION_SELECT_OPTIONS}
                                onChange={val => onUpdateCustomRowActionButton?.(btn.id, { action: val as any })}
                                isDarkMode={isDarkMode}
                              />

                              <button
                                type="button"
                                onClick={() => onOpenIconPickerForActionButton?.(btn.id)}
                                className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-semibold transition-colors flex-shrink-0 ${isDarkMode
                                    ? 'border-gray-700 bg-gray-800/80 text-gray-200 hover:border-[#13C296]'
                                    : 'border-gray-300 bg-white text-gray-700 hover:border-[#13C296]'
                                  }`}
                                title="Change icon"
                              >
                                <Palette className="h-3.5 w-3.5 text-[#13C296]" />
                                <span className="font-mono text-[#13C296] text-[11px] font-bold">{btn.iconName}</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onAddCustomRowActionButton?.()}
                      className={`w-full mt-1 flex items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-2 text-xs font-bold transition-all ${isDarkMode
                          ? 'border-[#13C296]/40 text-[#13C296] hover:bg-[#13C296]/15 hover:border-[#13C296]'
                          : 'border-[#13C296]/50 text-[#13C296] hover:bg-[#13C296]/10 hover:border-[#13C296]'
                        }`}
                    >
                      <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                      <span>Add Action Button</span>
                    </button>
                  </div>
                </div>
              </ConfigurableToggleRow>
            </div>
          </section>

          {/* Table Structure — add column / row */}
          <section className="space-y-2">
            <SectionLabel icon={Table} isDarkMode={isDarkMode}>Table Structure</SectionLabel>
            <div className="space-y-2">
              {structureItems.map(({ key, label, subtitle, scope }) => (
                <ToggleRow
                  key={key}
                  label={label}
                  subtitle={subtitle}
                  scope={scope}
                  isActive={Boolean(customFeatures[key])}
                  onClick={() => onToggleFeature(key)}
                  isDarkMode={isDarkMode}
                />
              ))}
            </div>
          </section>
          </>
          ) : null}

          {builderCategory === 'formatting' ? (
          <>
          {/* Grid lines — row / column separators */}
          <section className="space-y-2">
            <SectionLabel icon={Table} isDarkMode={isDarkMode}>Grid Lines</SectionLabel>
            <div className="space-y-2">
              {([
                { axis: 'horizontal', label: 'Horizontal Lines', info: 'Lines between rows' },
                { axis: 'vertical', label: 'Vertical Lines', info: 'Lines between columns' },
              ] as const).map(({ axis, label, info }) => {
                const line = resolveGridLines(customFeatures.gridLines)[axis];
                return (
                  <ToggleRow
                    key={axis}
                    label={label}
                    subtitle={info}
                    scope="view"
                    isActive={line.show}
                    onClick={() => onPatchGridLines?.({ [axis]: { show: !line.show } })}
                    isDarkMode={isDarkMode}
                    config={
                      <LineStyleFields
                        line={line}
                        isDarkMode={isDarkMode}
                        onChange={patch => onPatchGridLines?.({ [axis]: patch })}
                      />
                    }
                  />
                );
              })}
            </div>
          </section>

          {/* Row height — overrides the Density presets */}
          <section className="space-y-2">
            <SectionLabel icon={Table} isDarkMode={isDarkMode}>Row Height</SectionLabel>
            <FeatureSelectRow
              label="Height of every row"
              subtitle="Applies to the Actions column too. Leave on Auto to follow Density."
              value={formatRowHeightOption(currentRowHeightPx)}
              options={rowHeightOptions}
              isDarkMode={isDarkMode}
              menuWidth={108}
              onChange={v => {
                if (v === 'Auto') return onSetRowHeight?.(0);
                const n = Math.round(Number(String(v).replace(/\s*px$/i, '')));
                if (!Number.isFinite(n)) return;
                onSetRowHeight?.(Math.min(ROW_HEIGHT_MAX_PX, Math.max(ROW_HEIGHT_MIN_PX, n)));
              }}
            />
          </section>

          {/* Header label overflow — ellipsis or wrap 2 / 3 lines */}
          <section className="space-y-2">
            <SectionLabel icon={Type} isDarkMode={isDarkMode}>Header Text</SectionLabel>
            <FeatureSelectRow
              label="Column header labels"
              subtitle="When a header is wider than its column: ellipsis on one line, or wrap then clip."
              value={HEADER_TEXT_WRAP_OPTIONS.find(o => o.value === headerTextWrap)?.label || '2 lines'}
              options={HEADER_TEXT_WRAP_OPTIONS.map(o => o.label)}
              isDarkMode={isDarkMode}
              menuWidth={108}
              onChange={v => {
                const next = HEADER_TEXT_WRAP_OPTIONS.find(o => o.label === v)?.value;
                if (next) onSetHeaderTextWrap?.(next);
              }}
            />
          </section>

          {/* Table colors — header, alternate rows, footer (light + dark) */}
          <section className="space-y-2">
            <SectionLabel icon={Palette} isDarkMode={isDarkMode}>Table Colors</SectionLabel>
            <TableColorsEditor
              config={customFeatures.tableColors}
              onPatch={patch => onPatchTableColors?.(patch)}
              isDarkMode={isDarkMode}
            />
          </section>
          <section className="space-y-2">
            <SectionLabel icon={Palette} isDarkMode={isDarkMode}>Status Colors</SectionLabel>
            <StatusColorsEditor
              config={customFeatures.statusColors}
              onPatch={patch => onPatchStatusColors?.(patch)}
              isDarkMode={isDarkMode}
            />
          </section>
          </>
          ) : null}
    </FeatureBuilderPanel>
  );
}
