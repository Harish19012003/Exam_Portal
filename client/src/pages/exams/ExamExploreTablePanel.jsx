import React from 'react';
import { useParams } from 'react-router-dom';
import { DEFAULT_EXAM_VIEW } from '@exam-view/shared';
import { Table2 } from 'lucide-react';
import { DynamicTable, TableSkeleton } from '../../components/DynamicTable';
import { PresetActions } from './PresetActions';
import { examIdFromUrl } from './examUrl';
import { createExamRow } from './examTableApi';

/**
 * Main table area: skeleton, empty states, or DynamicTable.
 */
export const ExamExploreTablePanel = ({
  pageLoading,
  showTableSkeleton,
  showPresetEmpty = false,
  showNoFieldsEmpty = false,
  hasTable,
  fields,
  rowsLoading,
  rowsFetching = false,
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
  importMatchCompositeKeys,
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
  filterFacets,
  onCenterInfoOpen = null,
  activeUsers = [],
  currentUserId = '',
}) => {
  const params = useParams();
  const examId = examIdFromUrl(params.examId) || exam?.id || exam?.examId || '';

  return (
  <div className="exams-table-panel">
    {pageLoading ||
    showTableSkeleton ||
    (creating && (!hasTable || fields.length === 0)) ? (
      <TableSkeleton isDarkMode={isDarkMode} columns={Math.max(4, fields.length || 6)} rows={14} />
    ) : showPresetEmpty ? (
      <div className="exam-explore-state">
        <div className="exam-explore-empty-icon" aria-hidden="true">
          <Table2 size={22} strokeWidth={1.75} />
        </div>
        <p className="exam-explore-empty-title">No {viewTitle.toLowerCase()} yet</p>
        <p className="exam-explore-empty-hint">
          {!isAdmin
            ? `An admin needs to set up ${viewTitle.toLowerCase()} for this exam first.`
            : examDayLive
              ? 'No Exam Day preset matches this service. Pick a preset for columns — rows expand live from Center list.'
              : callingLive
                ? 'No Op/Guard Calling preset matches this service. Pick a preset (set Expand by), then Sync from Center list.'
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
    ) : showNoFieldsEmpty ? (
      <div className="exams-list-empty exam-explore-state">
        <div className="exam-explore-empty-icon" aria-hidden="true">
          <Table2 size={22} strokeWidth={1.75} />
        </div>
        <p className="exam-explore-empty-title">No fields yet</p>
        <p className="exam-explore-empty-hint">
          {isAdmin
            ? examDayLive
              ? 'No Exam Day preset for this service. Pick a preset — rows expand live from Center list.'
              : 'No matching preset for this tab. Pick a preset or start blank.'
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
          onLayoutPrefsChange={handleLayoutPrefsChange}
          canSaveLayoutAsDefault={canSaveLayoutAsDefault}
          hasUserLayoutOverride={hasUserLayoutOverride}
          onSaveLayoutAsDefault={canSaveLayoutAsDefault ? handleSaveLayoutAsDefault : undefined}
          onResetLayoutToDefault={hasUserLayoutOverride ? handleResetLayoutToDefault : undefined}
          onRowUpdate={handleRowUpdate}
          onBulkUpdate={handleBulkUpdate}
          onBulkUpdateByScope={handleBulkUpdateByScope}
          onRowDelete={examDayLive ? undefined : handleRowDelete}
          onInsertRow={
            examDayLive || !examId
              ? undefined
              : async () => {
                  await createExamRow(examId, {}, view);
                  await loadRows?.();
                }
          }
          onRowDeleteByScope={examDayLive ? undefined : handleRowDeleteByScope}
          onDuplicateRow={examDayLive ? undefined : handleDuplicateRow}
          onImportRows={examDayLive ? undefined : handleImportRows}
          importMatchKeys={importMatchKeys}
          importDefaultMatchKey={importDefaultMatchKey}
          importMatchCompositeKeys={importMatchCompositeKeys}
          importExistingRows={importExistingRows}
          importAllowReplaceAll={!examDayLive}
          permissions={tablePerms}
          enableFeatureBuilder={isAdmin}
          onFeaturesChange={isAdmin ? handleFeaturesChange : undefined}
          onSaveFeatures={isAdmin ? handleSaveFeatures : undefined}
          isSavingFeatures={isSavingFeatures}
          featuresDirty={featuresDirty}
          features={features}
          rowsFetching={rowsFetching}
          activeUsers={activeUsers}
          currentUserId={currentUserId}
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
            filterFacets:
              filterFacets && typeof filterFacets === 'object' ? filterFacets : undefined,
            isFetching: rowsFetching,
          }}
          onCenterInfoOpen={onCenterInfoOpen || undefined}
        />
      </div>
    )}
  </div>
  );
};