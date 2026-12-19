import { FilterPanel } from './components/FilterPanel';
import { ConstructionSidebar } from './components/ConstructionSidebar';
import { SidebarManager } from './components/SidebarManager';
import { TableChangesBar } from './components/TableChangesBar';
import { ContextMenu } from './components/ContextMenu';
import { BulkUpdateModal } from './components/BulkUpdateModal';
import { BulkDeleteModal } from './components/BulkDeleteModal';
import { RecordModal } from './components/RecordModal';
import { RecordDetail as RecordEditSidebar } from '../DynamicData';
import { IconPickerModal } from '../IconPicker';
import { ImportDataModal } from './components/ImportDataModal';
import { DynamicTableImportProgressChip } from './components/DynamicTableImportProgressChip';
import { diffAggregations } from './utils/layoutDraft';
import { pickLayoutSlice } from './utils/prefsStorage';
import { isSharedViewFeatureKey, toggleSharedViewFeature } from '../DynamicData/sharedViewFeaturesStore';
import type { SetFilterKnown } from '../DynamicData/filterOptions';
import type { DataRow, FilterValue, TableFeaturesConfig } from './types';

export type DynamicTableOverlaysProps = Record<string, unknown>;

export function DynamicTableOverlays(props: DynamicTableOverlaysProps) {
  const {
    state,
    currentFilterCol,
    filterAnchorRect,
    displayFilters,
    handleSyncedFilterChange,
    setFilterKnownByKey,
    isDarkMode,
    enableFeatureBuilder,
    featureConfig,
    sharedToolbarFlags,
    summaryChipsStore,
    quickFiltersStore,
    iconPickerTarget,
    setIconPickerTarget,
    onSaveFeatures,
    baseFeatures,
    isSavingFeatures,
    featuresDirty,
    handlePatchRowActions,
    detailModalRow,
    setDetailModalRow,
    canSaveLayoutAsDefault,
    hasUserLayoutOverride,
    onSaveLayoutAsDefault,
    onResetLayoutToDefault,
    effectiveColumnWidths,
    resolvedInitialColumns,
    serverPagination,
    handleContextEdit,
    filteredRows,
    toolbarSearch,
    onRowDeleteByScope,
    onBulkUpdateByScope,
    importModalOpen,
    onImportRows,
    importColumns,
    importModalColumns,
    visibleColumns,
    tableId,
    importMatchKeys,
    importDefaultMatchKey,
    importMatchCompositeKeys,
    importExistingRows,
    importAllowReplaceAll,
    importScopeLabel,
    importScopeHint,
    importScopeHelp,
    setImportModalOpen,
    setImportBgJob,
    importBgJob,
    editingRecordSidebarRow,
    setEditingRecordSidebarRow,
    activeFeatures,
    showSuccess,
  } = props as Record<string, any>;

  return (
    <>
      {state.openFilterKey && currentFilterCol && filterAnchorRect && (
        <FilterPanel
          column={currentFilterCol}
          allColumns={state.columns}
          rows={state.rows}
          known={
            setFilterKnownByKey && typeof setFilterKnownByKey === 'object'
              ? (setFilterKnownByKey as Record<string, SetFilterKnown>)[String(state.openFilterKey || '')]
              : undefined
          }
          currentFilter={displayFilters[state.openFilterKey]}
          anchorRect={filterAnchorRect}
          onFilterChange={filter => handleSyncedFilterChange(state.openFilterKey!, filter)}
          onClose={() => state.setOpenFilterKey(null)}
          isDarkMode={isDarkMode}
        />
      )}

      {enableFeatureBuilder && state.activeSidebar === 'construction' && (
        <ConstructionSidebar
          onClose={() => state.setActiveSidebar(null)}
          isDarkMode={isDarkMode}
          columns={state.columns}
          customIconElements={featureConfig.customIconElements}
          onAddCustomIconElement={featureConfig.addCustomIconElement}
          onRemoveCustomIconElement={featureConfig.removeCustomIconElement}
          onUpdateCustomIconElement={featureConfig.updateCustomIconElement}
          firstColOrder={featureConfig.firstColOrder}
          onReorderFirstCol={featureConfig.setFirstColOrder}
          onOpenIconPickerForElement={(id) => setIconPickerTarget(id)}
          enableTriggerIcon={featureConfig.enableTriggerIcon}
          onToggleTriggerIcon={featureConfig.toggleTriggerIcon}
          orderedElementKeys={featureConfig.orderedElementKeys}
          onReorderFirstColumnElements={featureConfig.reorderFirstColumnElements}
          customFeatures={{
            ...featureConfig.customFeatures,
            ...sharedToolbarFlags,
            enableSummaryChips: summaryChipsStore.enabled,
            enableQuickFilters: quickFiltersStore.enabled,
            summaryChips: summaryChipsStore.chips,
          }}
          onToggleFeature={key => {
            if (key === 'enableSummaryChips') {
              summaryChipsStore.toggleEnabled();
              return;
            }
            if (key === 'enableQuickFilters') {
              quickFiltersStore.toggleEnabled();
              return;
            }
            if (isSharedViewFeatureKey(key)) {
              toggleSharedViewFeature(key);
              return;
            }
            featureConfig.toggleFeature(key);
          }}
          onUpdateSummaryChips={summaryChipsStore.setChips}
          actionsAlwaysVisible={featureConfig.actionsAlwaysVisible}
          onToggleActionsAlwaysVisible={featureConfig.toggleActionsAlwaysVisible}
          onOpenIconPicker={() => setIconPickerTarget('trigger')}
          detailViewMode={featureConfig.detailViewMode}
          onDetailViewModeChange={featureConfig.changeDetailViewMode}
          customDetailIcon={featureConfig.customDetailIcon}
          expanderIcon={featureConfig.expanderIcon}
          onOpenExpanderIconPicker={() => setIconPickerTarget('expander')}
          expanderOperation={featureConfig.expanderOperation}
          onExpanderOperationChange={featureConfig.setExpanderOperation}
          showSubRowCount={featureConfig.showSubRowCount}
          onToggleSubRowCount={featureConfig.toggleSubRowCount}
          customRowActionButtons={featureConfig.customRowActionButtons}
          onAddCustomRowActionButton={featureConfig.addCustomRowActionButton}
          onRemoveCustomRowActionButton={featureConfig.removeCustomRowActionButton}
          onUpdateCustomRowActionButton={featureConfig.updateCustomRowActionButton}
          onOpenIconPickerForActionButton={(id) => setIconPickerTarget(`btn_${id}`)}
          onSaveFeatures={
            onSaveFeatures
              ? () =>
                  onSaveFeatures({
                    ...baseFeatures,
                    quickFilterFieldKeys: quickFiltersStore.fieldKeys,
                  } as TableFeaturesConfig)
              : undefined
          }
          isSavingFeatures={isSavingFeatures}
          featuresDirty={featuresDirty}
          onPatchRowActions={handlePatchRowActions}
          onPatchGridLines={featureConfig.patchGridLines}
          onSetRowHeight={featureConfig.setRowHeight}
          onSetDefaultPageSize={featureConfig.setDefaultPageSize}
          onSetHeaderTextWrap={featureConfig.setHeaderTextWrap}
          onPatchTableColors={featureConfig.patchTableColors}
          onPatchStatusColors={featureConfig.patchStatusColors}
        />
      )}

      {enableFeatureBuilder && (
        <IconPickerModal
          isOpen={Boolean(iconPickerTarget)}
          currentIconName={
            iconPickerTarget
              ? iconPickerTarget.startsWith('btn_')
                ? featureConfig.customRowActionButtons?.find(b => b.id === iconPickerTarget.replace('btn_', ''))?.iconName || 'star'
                : featureConfig.customIconElements?.find(e => e.id === iconPickerTarget)?.iconName ||
                  (iconPickerTarget === 'expander' ? featureConfig.expanderIcon : featureConfig.chosenIconName)
              : 'external-link'
          }
          isDarkMode={isDarkMode}
          title="Choose Action Icon"
          onClose={() => setIconPickerTarget(null)}
          onSelectIcon={iconName => {
            if (iconPickerTarget) {
              if (iconPickerTarget.startsWith('btn_')) {
                const btnId = iconPickerTarget.replace('btn_', '');
                featureConfig.updateCustomRowActionButton(btnId, { iconName });
              } else {
                const customElem = featureConfig.customIconElements?.find(e => e.id === iconPickerTarget);
                if (customElem) {
                  featureConfig.updateCustomIconElement(customElem.id, { iconName });
                } else if (iconPickerTarget === 'expander') {
                  featureConfig.selectExpanderIcon(iconName);
                } else {
                  featureConfig.selectIcon(iconName);
                }
              }
            }
            setIconPickerTarget(null);
          }}
        />
      )}

      {detailModalRow && (
        <RecordModal
          row={detailModalRow}
          columns={state.columns}
          isDarkMode={isDarkMode}
          onSave={updatedRow => {
            state.setRows(prev => prev.map(r => (r.rowId === updatedRow.rowId ? updatedRow : r)));
            setDetailModalRow(null);
          }}
          onClose={() => setDetailModalRow(null)}
        />
      )}

      {state.activeSidebar === 'columns' && (
        <SidebarManager
          columns={state.columns}
          columnOrder={state.columnOrder}
          columnVisibility={state.columnVisibility}
          rows={state.rows}
          onUpdateColumnProp={state.handleUpdateColumnProp}
          onToggleVisibility={state.handleToggleColumnVisibility}
          onReorderColumn={state.handleColumnReorder}
          onAddComposite={col => {
            state.handleAddCompositeColumn(col);
            showSuccess('Group created successfully');
          }}
          onAddFormula={col => {
            state.handleAddFormulaColumn(col);
            showSuccess('Formula created successfully');
          }}
          onUpdateFormula={(oldKey, col) => {
            state.handleUpdateFormulaColumn(oldKey, col);
            showSuccess('Formula updated successfully');
          }}
          onUpdateComposite={(oldKey, col) => {
            state.handleUpdateCompositeColumn(oldKey, col);
            showSuccess('Group updated successfully');
          }}
          conditionalFormats={state.conditionalFormats}
          recentFormatColors={state.recentFormatColors}
          onAddConditionalFormat={rule => {
            state.handleAddConditionalFormat(rule);
            showSuccess('Format rule created');
          }}
          onUpdateConditionalFormat={rule => {
            state.handleUpdateConditionalFormat(rule);
            showSuccess('Format rule updated');
          }}
          onDeleteConditionalFormat={state.handleDeleteConditionalFormat}
          onToggleConditionalFormat={state.handleToggleConditionalFormat}
          onPushRecentFormatColor={state.handlePushRecentFormatColor}
          onClose={() => state.setActiveSidebar(null)}
          isDarkMode={isDarkMode}
          canSaveLayoutAsDefault={canSaveLayoutAsDefault}
          hasUserLayoutOverride={hasUserLayoutOverride}
          onSaveLayoutAsDefault={
            onSaveLayoutAsDefault
              ? () =>
                  onSaveLayoutAsDefault(
                    pickLayoutSlice({
                      columnOrder: state.columnOrder,
                      columnVisibility: state.columnVisibility,
                      columnWidths: effectiveColumnWidths,
                      density: state.density,
                      columnAggregations: diffAggregations(state.columns, resolvedInitialColumns),
                      conditionalFormats: state.conditionalFormats,
                      pageSize: state.pageSize,
                    }),
                  )
              : undefined
          }
          onResetLayoutToDefault={onResetLayoutToDefault}
        />
      )}

      <TableChangesBar
        isDarkMode={isDarkMode}
        summary={state.layoutChangeSummary}
        layoutDirty={state.layoutDirty}
        layoutSaving={state.layoutSaving}
        layoutError={state.layoutSaveError}
        onSaveLayout={() => void state.saveLayoutChanges()}
        onDiscardLayout={() => {
          const restored = state.discardLayoutChanges();
          if (typeof restored === 'number' && serverPagination?.onPageSizeChange) {
            serverPagination.onPageSizeChange(restored);
          }
        }}
        featuresDirty={featuresDirty}
        featuresSaving={isSavingFeatures}
        onPublishFeatures={
          onSaveFeatures
            ? () =>
                void onSaveFeatures({
                  ...baseFeatures,
                  quickFilterFieldKeys: quickFiltersStore.fieldKeys,
                } as TableFeaturesConfig)
            : undefined
        }
      />

      {state.contextMenu && (
        <ContextMenu
          x={state.contextMenu.x}
          y={state.contextMenu.y}
          rowId={state.contextMenu.rowId}
          hasMultipleSelected={state.selectedRows.size > 1}
          selectedCount={state.selectedRows.size}
          isDarkMode={isDarkMode}
          onEdit={handleContextEdit}
          onEditSelected={() => {
            state.handleEditSelectedRows();
            state.setContextMenu(null);
          }}
          onBulkUpdate={() => {
            state.setContextMenu(null);
            state.setShowBulkUpdate(true);
          }}
          onDelete={() => state.handleDeleteRow(state.contextMenu!.rowId)}
          onDeleteSelected={() => state.setShowBulkConfirm(true)}
          onClose={() => state.setContextMenu(null)}
        />
      )}

      {state.showBulkConfirm && (
        <BulkDeleteModal
          selectedCount={state.selectedRows.size}
          filteredCount={
            serverPagination
              ? Object.keys(state.filters || {}).length || toolbarSearch
                ? filteredRows.length
                : serverPagination.totalRowCount
              : filteredRows.length
          }
          totalCount={serverPagination ? serverPagination.totalRowCount : state.rows.length}
          serverPaginated={Boolean(serverPagination)}
          dbScoped={Boolean(onRowDeleteByScope)}
          isDarkMode={isDarkMode}
          onClose={() => state.setShowBulkConfirm(false)}
          onConfirm={(scope) => {
            const selectedRowIds = Array.from(state.selectedRows);
            if (onRowDeleteByScope) {
              // Close modal immediately — progress continues on the top-right chip over the normal table.
              const visibleTargets =
                scope === 'selected'
                  ? state.rows.filter((r) => selectedRowIds.includes(r.rowId))
                  : scope === 'filtered'
                    ? filteredRows
                    : state.rows;
              const visibleIds = new Set(visibleTargets.map((r) => r.rowId));
              if (visibleIds.size) {
                state.setRows((prev) => prev.filter((r) => !visibleIds.has(r.rowId)));
              }
              state.handleClearSelection();
              state.setShowBulkConfirm(false);
              void Promise.resolve(
                onRowDeleteByScope({
                  scope,
                  selectedRowIds,
                  /** Rows the modal intends to delete (Selected / Filtered / All loaded). */
                  targetRowIds: visibleTargets.map((r) => r.rowId),
                  filters: state.filters || {},
                  search: toolbarSearch || '',
                  columns: state.columns,
                  columnVisibility: state.columnVisibility || {},
                }),
              );
              return;
            }
            const targets =
              scope === 'all'
                ? state.rows
                : scope === 'filtered'
                  ? filteredRows
                  : state.rows.filter((r) => state.selectedRows.has(r.rowId));
            state.handleDeleteSelected(targets.map((r) => r.rowId));
          }}
        />
      )}

      {state.showBulkUpdate && (
        <BulkUpdateModal
          columns={state.columns}
          selectedCount={state.selectedRows.size}
          filteredCount={
            serverPagination
              ? // No client filter → Filtered = whole table; else unknown until scan (show page matches as hint).
                Object.keys(state.filters || {}).length || toolbarSearch
                  ? filteredRows.length
                  : serverPagination.totalRowCount
              : filteredRows.length
          }
          totalCount={serverPagination ? serverPagination.totalRowCount : state.rows.length}
          serverPaginated={Boolean(serverPagination)}
          dbScoped={Boolean(onBulkUpdateByScope)}
          onApply={(updates, picks, scope = 'selected', assigneePicks) => {
            if (onBulkUpdateByScope) {
              // Page writes to the DB (Selected / Filtered / All). Only paint locally here —
              // do not call handleBulkUpdate (that would fire onBulkUpdate again per loaded row).
              const selectedRowIds = Array.from(state.selectedRows);
              const visibleTargets =
                scope === 'selected'
                  ? state.rows.filter((r) => selectedRowIds.includes(r.rowId))
                  : scope === 'filtered'
                    ? filteredRows
                    : state.rows;
              const visibleIds = new Set(visibleTargets.map((r) => r.rowId));
              const displayUpdates: Record<string, unknown> = { ...updates };
              (assigneePicks || []).forEach((pick) => {
                const labelList = (pick.ids || []).map((id) => pick.labels?.[id] || id);
                displayUpdates[pick.columnKey] =
                  labelList.length > 1 || Array.isArray(updates[pick.columnKey])
                    ? labelList
                    : labelList[0] || '';
              });
              if (visibleIds.size) {
                state.setRows((prev) =>
                  prev.map((r) =>
                    visibleIds.has(r.rowId) ? { ...r, values: { ...r.values, ...displayUpdates } } : r,
                  ),
                );
              }
              state.setShowBulkUpdate(false);
              state.handleClearSelection();
              void Promise.resolve(
                onBulkUpdateByScope({
                  updates,
                  scope,
                  selectedRowIds,
                  filters: state.filters || {},
                  search: toolbarSearch || '',
                  columns: state.columns,
                  columnVisibility: state.columnVisibility || {},
                  lookupPicks: picks,
                  assigneePicks,
                }),
              );
              return;
            }
            const targets =
              scope === 'all'
                ? state.rows
                : scope === 'filtered'
                  ? filteredRows
                  : state.rows.filter((r) => state.selectedRows.has(r.rowId));
            state.handleBulkUpdate(updates, picks, targets, assigneePicks);
          }}
          onClose={() => state.setShowBulkUpdate(false)}
          isDarkMode={isDarkMode}
        />
      )}

      {importModalOpen && onImportRows && (
        <ImportDataModal
          columns={importColumns}
          visibleKeys={
            Array.isArray(importModalColumns) && importModalColumns.length
              ? importModalColumns.map((c) => c.key)
              : visibleColumns.map((c) => c.key)
          }
          isDarkMode={isDarkMode}
          title="Bulk Import"
          draftKey={tableId}
          subtitle="Upload CSV, Excel, or JSON — or paste table data to add or update rows."
          matchKeyOptions={importMatchKeys}
          defaultMatchKey={importDefaultMatchKey}
          matchCompositeKeys={importMatchCompositeKeys}
          existingRows={importExistingRows}
          allowReplaceAll={importAllowReplaceAll}
          scopeLabel={importScopeLabel}
          scopeHint={importScopeHint}
          scopeHelp={importScopeHelp}
          onClose={() => setImportModalOpen(false)}
          onMinimize={({ done, total, mode }) => {
            setImportBgJob({
              done,
              total,
              label:
                mode === 'update'
                  ? 'Updating rows'
                  : mode === 'replace'
                    ? 'Replacing rows'
                    : mode === 'upsert'
                      ? 'Upserting rows'
                      : 'Importing rows',
            });
          }}
          onImportProgress={(done, total) => {
            setImportBgJob((prev) => (prev ? { ...prev, done, total } : prev));
          }}
          onImport={async (rows, handlers) => {
            try {
              await onImportRows(rows, handlers);
              const mode = handlers?.mode || 'add';
              const n = rows.length;
              const scopeBit = importScopeLabel ? ` in “${importScopeLabel}”` : '';
              showSuccess(
                mode === 'update'
                  ? `Updated matching rows from ${n} pasted row${n === 1 ? '' : 's'}${scopeBit}`
                  : mode === 'upsert'
                    ? `Upserted ${n} row${n === 1 ? '' : 's'}${scopeBit}`
                    : mode === 'replace'
                      ? `Replaced all${scopeBit} with ${n} incoming row${n === 1 ? '' : 's'}`
                      : `Imported ${n} row${n === 1 ? '' : 's'}${scopeBit}`,
              );
            } finally {
              setImportBgJob(null);
            }
          }}
        />
      )}

      {importBgJob ? (
        <DynamicTableImportProgressChip importBgJob={importBgJob} isDarkMode={isDarkMode} />
      ) : null}


      {editingRecordSidebarRow && (
        <RecordEditSidebar
          row={editingRecordSidebarRow}
          columns={state.columns}
          isDarkMode={isDarkMode}
          enableSubRows={activeFeatures.enableSubRows}
          subRowsConfig={activeFeatures.subRowsConfig}
          onSave={updatedRow => {
            state.setRows(prev => prev.map(r => (r.rowId === updatedRow.rowId ? updatedRow : r)));
            setEditingRecordSidebarRow(null);
          }}
          onClose={() => setEditingRecordSidebarRow(null)}
        />
      )}
    </>
  );
}
