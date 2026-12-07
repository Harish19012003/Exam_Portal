import React from 'react';
import { DEFAULT_EXAM_VIEW } from '@exam-view/shared';
import { Table2 } from 'lucide-react';
import { DynamicTable, TableSkeleton } from '../../components/DynamicTable';
import { PresetActions } from './PresetActions';

/**
 * Main table area: skeleton, empty states, or DynamicTable.
 */
export const ExamExploreTablePanel = ({
  pageLoading,
  hasTable,
  fields,
  rowsLoading,
  layoutReady,
  isDarkMode,
  viewTitle,
  isAdmin,
  examDayLive,
  callingLive,
  matchedPreset,
  exam,
  tableError,
  viewPresets,
  creating,
  onCreateTable,
  onStartBlank,
  onLoadPreset,
  layoutEpoch,
  presetOrderEpoch,
  savedLayoutPrefs,
  presetLayout,
  dateShiftLayoutEpoch,
  configVersion,
  layoutTableId,
  tableColumns,
  displayTableRows,
  getExportRows,
  handleRefreshExamDayView,
  loadRows,
  layoutPrefs,
  resolvedRowsPageSize,
  rowsPageSize,
  tableVisibilityApiRef,
  view,
  setShiftVisApiEpoch,
  handleLayoutPrefsChange,
  canSaveLayoutAsDefault,
  hasUserLayoutOverride,
  handleSaveLayoutAsDefault,
  handleResetLayoutToDefault,
  handleRowUpdate,
  handleBulkUpdate,
  handleBulkUpdateByScope,
  handleRowDelete,
  handleRowDeleteByScope,
  handleDuplicateRow,
  handleImportRows,
  importMatchKeys,
  importDefaultMatchKey,
  importExistingRows,
  tablePerms,
  handleFeaturesChange,
  handleSaveFeatures,
  isSavingFeatures,
  featuresDirty,
  features,
  displayTotal,
  rowsPage,
  ALLOWED_PAGE_SIZES,
  setUserPageSize,
  setRowsPageSize,
  setRowsPage,
  rowsSearchInput,
  setRowsSearchInput,
  rowsFilters,
  setRowsFilters,
}) => (
  <div className="exams-table-panel">
    {pageLoading || (hasTable && fields.length > 0 && (rowsLoading || !layoutReady)) ? (
      <TableSkeleton isDarkMode={isDarkMode} columns={Math.max(4, fields.length || 6)} rows={14} />
    ) : !hasTable ? (
      <div className="exam-explore-state">
        <div className="exam-explore-empty-icon" aria-hidden="true">
          <Table2 size={22} strokeWidth={1.75} />
        </div>
        <p className="exam-explore-empty-title">No {viewTitle.toLowerCase()} yet</p>
        <p className="exam-explore-empty-hint">
          {!isAdmin
            ? `An admin needs to set up ${viewTitle.toLowerCase()} for this exam first.`
            : examDayLive
              ? 'Load the Exam Day preset for columns. Data comes live from Center list (one row per center × exam date).'
              : callingLive
                ? 'Load an Op/Guard Calling preset (set Expand by: Max Day N or Per shift), then Sync from Center list.'
                : matchedPreset
                  ? "Use the recommended preset for this exam's service, pick another, or start blank."
                  : `${exam?.values?.service ? `No preset matches “${exam.values.service}”. ` : ''}Pick a preset to start from, or build the fields yourself.`}
        </p>
        {tableError && (
          <p className="exam-explore-error" role="alert">
            {tableError}
          </p>
        )}
        {isAdmin && (
          <PresetActions
            presets={viewPresets}
            matched={matchedPreset}
            busy={creating}
            onLoad={(preset) => onCreateTable(preset.id)}
            onStartBlank={() => onCreateTable()}
          />
        )}
      </div>
    ) : fields.length === 0 ? (
      <div className="exams-list-empty exam-explore-state">
        <div className="exam-explore-empty-icon" aria-hidden="true">
          <Table2 size={22} strokeWidth={1.75} />
        </div>
        <p className="exam-explore-empty-title">No fields yet</p>
        <p className="exam-explore-empty-hint">
          {isAdmin
            ? examDayLive
              ? 'Load the Exam Day preset. Rows expand live from Center list — no separate import.'
              : 'Load a preset to get started.'
            : `Ask an admin to build the fields for this exam's ${viewTitle.toLowerCase()}.`}
        </p>
        {tableError && (
          <p className="exam-explore-error" role="alert">
            {tableError}
          </p>
        )}
        {isAdmin && (
          <PresetActions presets={viewPresets} matched={matchedPreset} busy={creating} onLoad={onLoadPreset} />
        )}
      </div>
    ) : (
      <div className="exams-dynamic-table-wrap">
        <DynamicTable
          key={`exam_table_${layoutEpoch}_${presetOrderEpoch}_${savedLayoutPrefs || !presetLayout ? 0 : 1}_${dateShiftLayoutEpoch}_${configVersion}_${fields.map((f) => f.key).join('|')}`}
          tableId={layoutTableId}
          shareState={false}
          usePortalFeatures
          isDarkMode={isDarkMode}
          initialColumns={tableColumns}
          initialRows={displayTableRows}
          getExportRows={getExportRows}
          onRefresh={examDayLive ? handleRefreshExamDayView : loadRows}
          layoutPrefs={
            layoutPrefs || resolvedRowsPageSize
              ? {
                  ...(layoutPrefs && typeof layoutPrefs === 'object' ? layoutPrefs : {}),
                  pageSize:
                    Number(layoutPrefs?.pageSize) > 0 ? Number(layoutPrefs.pageSize) : resolvedRowsPageSize || rowsPageSize,
                }
              : layoutPrefs
          }
          defaultDensity="extra-compact"
          visibilityApiRef={view === DEFAULT_EXAM_VIEW ? tableVisibilityApiRef : undefined}
          onVisibilityApiReady={
            view === DEFAULT_EXAM_VIEW ? () => setShiftVisApiEpoch((n) => n + 1) : undefined
          }
          onLayoutPrefsChange={handleLayoutPrefsChange}
          canSaveLayoutAsDefault={canSaveLayoutAsDefault}
          hasUserLayoutOverride={hasUserLayoutOverride}
          onSaveLayoutAsDefault={canSaveLayoutAsDefault ? handleSaveLayoutAsDefault : undefined}
          onResetLayoutToDefault={hasUserLayoutOverride ? handleResetLayoutToDefault : undefined}
          onRowUpdate={handleRowUpdate}
          onBulkUpdate={handleBulkUpdate}
          onBulkUpdateByScope={handleBulkUpdateByScope}
          onRowDelete={examDayLive ? undefined : handleRowDelete}
          onRowDeleteByScope={examDayLive ? undefined : handleRowDeleteByScope}
          onDuplicateRow={examDayLive ? undefined : handleDuplicateRow}
          onImportRows={examDayLive ? undefined : handleImportRows}
          importMatchKeys={importMatchKeys}
          importDefaultMatchKey={importDefaultMatchKey}
          importExistingRows={importExistingRows}
          importAllowReplaceAll={!examDayLive}
          permissions={tablePerms}
          enableFeatureBuilder={isAdmin}
          onFeaturesChange={isAdmin ? handleFeaturesChange : undefined}
          onSaveFeatures={isAdmin ? handleSaveFeatures : undefined}
          isSavingFeatures={isSavingFeatures}
          featuresDirty={featuresDirty}
          features={features}
          serverPagination={{
            totalRowCount: displayTotal,
            page: rowsPage,
            pageSize: resolvedRowsPageSize || rowsPageSize,
            onPageChange: setRowsPage,
            onPageSizeChange: (size) => {
              const n = Number(size);
              if (!Number.isFinite(n) || n <= 0) return;
              if (!ALLOWED_PAGE_SIZES.includes(n)) return;
              if (n === (resolvedRowsPageSize || rowsPageSize)) return;
              setUserPageSize(n);
              setRowsPageSize(n);
              setRowsPage(1);
            },
            search: rowsSearchInput,
            onSearchChange: setRowsSearchInput,
            filters: rowsFilters,
            onFiltersChange: (next) => {
              setRowsFilters(next && typeof next === 'object' ? next : {});
              setRowsPage(1);
            },
          }}
        />
      </div>
    )}
  </div>
);