import { Fragment, type MutableRefObject, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Copy } from 'lucide-react';
import { TableHeader } from './components/TableHeader';
import { TableFooter } from './components/TableFooter';
import { TableDataRow } from './components/TableDataRow';
import { AggregationFooterCell } from './components/AggregationFooterCell';
import { TableFloatingSidebarTrigger } from './components/TableFloatingSidebarTrigger';
import { SubRowNestedPanel } from './components/SubRowNestedPanel';
import { usesNestedSubRowPanel } from './utils/subRowDisplay';
import { lineColorValue, resolveHeaderTextWrap } from './types';
import type { ColumnConfig, DataRow, FilterValue, RowActionsConfig, TableFeaturesConfig } from './types';

export type DynamicTableGridProps = Record<string, unknown>;

export function DynamicTableGrid(props: DynamicTableGridProps) {
  const {
    scrollWrapperRef,
    handleScroll,
    handlePaste,
    selectCell,
    onCellMouseEnter,
    startDrag,
    cellRange,
    clipRange,
    clipMode,
    gridLines,
    isDarkMode,
    totalWidth,
    actionsSpacerWidth,
    CHECKBOX_WIDTH,
    displayColumns,
    effectiveColumnWidths,
    activeFeatures,
    showActionsCol,
    ACTIONS_WIDTH,
    state,
    displayFilters,
    handleOpenFilter,
    allRowIds,
    allSelected,
    someSelected,
    handlePinColumn,
    handlePinColumnsUntil,
    stickyOffsets,
    colSpan,
    paddingTop,
    displayRows,
    rowHeight,
    paddingBottom,
    paginatedRows,
    theme,
    onEditRow,
    handleContextMenu,
    onExploreRow,
    onDuplicateRow,
    visibleColumns,
    aggregations,
    activeFooterDropdown,
    setActiveFooterDropdown,
    isFooterExpanded,
    handleCopyCalculations,
    onToggleFooterExpanded,
    page,
    pageSize,
    totalPages,
    filteredCount,
    totalCount,
    handlePageChange,
    handlePageSizeChange,
    enableFeatureBuilder,
    setEditingRecordSidebarRow,
  } = props as any;

  const paginatedRowIndex = new Map<string, number>(
    (paginatedRows as DataRow[]).map((row, index) => [row.rowId, index]),
  );

  return (
    <>
        <div
          ref={scrollWrapperRef}
          className="flex-1 overflow-auto overscroll-x-none print:overflow-visible min-h-0 print:min-h-auto relative outline-none print:block"
          onScroll={handleScroll}
          tabIndex={0}
          onPaste={handlePaste}
        >
          <table
            className="dt-grid"
            data-h-custom={gridLines.horizontal.color || gridLines.horizontal.opacity < 100 ? '' : undefined}
            style={{
              ['--dt-h-width' as string]: `${gridLines.horizontal.show ? gridLines.horizontal.width : 0}px`,
              ['--dt-v-width' as string]: `${gridLines.vertical.show ? gridLines.vertical.width : 0}px`,
              ['--dt-h-color' as string]: lineColorValue(gridLines.horizontal, isDarkMode),
              ['--dt-v-color' as string]: lineColorValue(gridLines.vertical, isDarkMode),
              // Exact column widths + optional spacer before Actions so the sticky
              // Actions column docks to the far right when the viewport is wider.
              width: totalWidth + actionsSpacerWidth,
              minWidth: totalWidth + actionsSpacerWidth,
              height: '100%',
              borderCollapse: 'separate',
              borderSpacing: 0,
              tableLayout: 'fixed',
            }}
            role="grid"
            aria-label="Data table"
          >
            <colgroup>
              {CHECKBOX_WIDTH > 0 ? (
                <col data-col-key="__checkbox" style={{ width: CHECKBOX_WIDTH }} />
              ) : null}
              {displayColumns.map((col) => {
                const w = effectiveColumnWidths[col.key] ?? col.width ?? 180;
                return <col key={`col-${col.key}`} data-col-key={col.key} style={{ width: w }} />;
              })}
              {activeFeatures.enableAddColumn ? (
                <col data-col-key="__add_column" style={{ width: 44 }} />
              ) : null}
              {showActionsCol ? (
                <col
                  data-col-key="__actions_spacer"
                  style={{ width: Math.max(actionsSpacerWidth, 0) }}
                />
              ) : null}
              {showActionsCol ? (
                <col data-col-key="__actions" style={{ width: ACTIONS_WIDTH }} />
              ) : null}
            </colgroup>
            <TableHeader
              columns={displayColumns}
              columnWidths={effectiveColumnWidths}
              stickyOffsets={stickyOffsets}
              sort={state.sort}
              filters={displayFilters}
              allColumnsSelected={allSelected}
              someRowsSelected={someSelected}
              onSelectAll={() => state.handleSelectAll(allRowIds)}
              onSort={state.handleSort}
              onSetSortDirection={state.handleSetSortDirection}
              onOpenFilter={handleOpenFilter}
              onColumnWidthChange={state.handleColumnWidthChange}
              onColumnWidthsChange={state.handleColumnWidthsChange}
              onColumnReorder={state.handleColumnReorder}
              onPinColumn={handlePinColumn}
              onPinColumnsUntil={handlePinColumnsUntil}
              onDeleteCompositeColumn={state.handleDeleteCompositeColumn}
              onHideColumn={(key) => state.handlePatchColumnVisibility({ [key]: false })}
              dragColKey={state.dragColKey}
              setDragColKey={state.setDragColKey}
              highlightedColKey={state.highlightedColKey}
              transitioningCols={state.transitioningCols}
              isDarkMode={isDarkMode}
              enableRowSelection={activeFeatures.enableRowSelection}
              enableActionsColumn={activeFeatures.enableActionsColumn}
              enableAddColumn={activeFeatures.enableAddColumn}
              enableSubRows={activeFeatures.enableSubRows}
              selectionColumn={activeFeatures.selectionColumn}
              rowActions={activeFeatures.rowActions}
              checkboxWidth={CHECKBOX_WIDTH}
              actionsWidth={ACTIONS_WIDTH}
              actionsSpacerWidth={actionsSpacerWidth}
              rows={state.rows}
              headerTextWrap={resolveHeaderTextWrap(activeFeatures.headerTextWrap)}
              onAddColumn={() => {
                state.setActiveSidebar('columns');
                state.setOpenFilterKey(null);
              }}
            />

            <tbody>
              {paddingTop > 0 && (
                <tr aria-hidden="true">
                  <td colSpan={colSpan} style={{ height: paddingTop, padding: 0, border: 'none' }} />
                </tr>
              )}

              {displayRows.map((row, rowIdx) => {
                const rowHasSubRows = usesNestedSubRowPanel(row, activeFeatures.subRowsConfig);

                const isExpanded = state.expandedRowIds.has(row.rowId);
                const pageIndex = paginatedRowIndex.get(row.rowId) ?? -1;
                const rowInRange = Boolean(cellRange && pageIndex >= cellRange.r1 && pageIndex <= cellRange.r2);
                const focusedColKey = state.focusedCell?.rowId === row.rowId ? state.focusedCell.colKey : null;
                const rangeC1 = rowInRange ? cellRange.c1 : -1;
                const rangeC2 = rowInRange ? cellRange.c2 : -1;
                const rowInClip = Boolean(clipRange && pageIndex >= clipRange.r1 && pageIndex <= clipRange.r2);

                return (
                  <Fragment key={row.rowId}>
                    <TableDataRow
                      row={row}
                      stripe={(rowIdx + (rowHeight > 0 ? Math.round(paddingTop / rowHeight) : 0)) % 2 === 1}
                      rowHeight={rowHeight}
                      visibleColumns={displayColumns}
                      allColumns={state.columns}
                      columnWidths={effectiveColumnWidths}
                      stickyOffsets={stickyOffsets}
                      transitioningCols={state.transitioningCols}
                      highlightedColKey={state.highlightedColKey}
                      checkboxWidth={CHECKBOX_WIDTH}
                      actionsWidth={ACTIONS_WIDTH}
                      actionsSpacerWidth={actionsSpacerWidth}
                      isSelected={state.selectedRows.has(row.rowId)}
                      hasSubRows={rowHasSubRows}
                      isExpanded={isExpanded}
                      onToggleExpand={() => state.handleToggleExpandRow(row.rowId)}
                      isEditingCellRow={state.editingCell?.rowId === row.rowId}
                      isEditingThisRow={state.editingRowIds.has(row.rowId)}
                      editingCellColKey={state.editingCell?.colKey ?? null}
                      focusedColKey={focusedColKey}
                      rangeC1={rangeC1}
                      rangeC2={rangeC2}
                      clipC1={rowInClip ? clipRange.c1 : -1}
                      clipC2={rowInClip ? clipRange.c2 : -1}
                      clipTop={rowInClip && pageIndex === clipRange.r1}
                      clipBottom={rowInClip && pageIndex === clipRange.r2}
                      clipCut={clipMode === 'cut'}
                      editSeed={focusedColKey ? state.editSeed : null}
                      rowDraft={state.rowDrafts[row.rowId]}
                      theme={theme}
                      isDarkMode={isDarkMode}
                      conditionalFormats={state.conditionalFormats}
                      scrollWrapperRef={scrollWrapperRef}
                      onToggleSelect={() => state.handleToggleRowSelect(row.rowId)}
                      onContextMenu={e => handleContextMenu(e, row.rowId)}
                      onSetFocusedCell={state.setFocusedCell}
                      onSelectCell={selectCell}
                      onCellMouseEnter={onCellMouseEnter}
                      onStartDrag={startDrag}
                      onSetEditingCell={state.setEditingCell}
                      onOpenRecordSidebar={target => setEditingRecordSidebarRow(target ?? row)}
                      onStartRowEdit={() => {
                        if (onEditRow) {
                          onEditRow(row);
                          return;
                        }
                        state.setEditingRowIds(prev => {
                          const next = new Set(prev);
                          next.add(row.rowId);
                          return next;
                        });
                        state.setEditingCell(null);
                      }}
                      onCancelRowDraft={() => state.cancelRowDraft(row.rowId)}
                      onCommitRowDraft={() => state.commitRowDraft(row.rowId)}
                      onExploreRow={onExploreRow}
                      onDuplicateRow={onDuplicateRow}
                      onDeleteRow={(targetRowId) => {
                        if (targetRowId) {
                          state.handleDeleteRow(targetRowId);
                          return;
                        }
                        state.handleDeleteRow(row.rowId);
                      }}
                      onCellSave={(colKey, value) => {
                        state.handleCellSave(row.rowId, colKey, value);
                      }}
                      onRowDraftChange={(colKey, value) => {
                        state.handleRowDraftChange(row.rowId, colKey, value);
                      }}
                      onSaveBatch={updates => {
                        const editingRow = state.editingRowIds.has(row.rowId);
                        if (editingRow) {
                          Object.entries(updates).forEach(([k, v]) => state.handleRowDraftChange(row.rowId, k, v));
                          state.setEditingCell(null);
                          return;
                        }
                        state.handleCellsSave(row.rowId, updates);
                      }}
                      enableRowSelection={activeFeatures.enableRowSelection}
                      enableRowClickSelect={activeFeatures.enableRowClickSelect}
                      enableActionsColumn={activeFeatures.enableActionsColumn}
                      enableAddColumn={activeFeatures.enableAddColumn}
                      enableSubRows={activeFeatures.enableSubRows}
                      topOffset={41}
                      selectionColumn={activeFeatures.selectionColumn}
                      rowActions={activeFeatures.rowActions}
                      enableCellEditing={activeFeatures.enableCellEditing}
                      enableContextMenu={activeFeatures.enableContextMenu}
                    />
                    {isExpanded && rowHasSubRows && (
                      <SubRowNestedPanel
                        parentRow={row}
                        subRows={row.subRows || []}
                        colSpan={colSpan}
                        subRowsConfig={activeFeatures.subRowsConfig}
                        isDarkMode={isDarkMode}
                        allColumns={state.columns}
                        checkboxWidth={CHECKBOX_WIDTH}
                        rowHeight={rowHeight}
                        enableRowSelection={activeFeatures.enableRowSelection}
                        scrollWrapperRef={scrollWrapperRef}
                      />
                    )}

                  </Fragment>
                );
              })}

              {paddingBottom > 0 && (
                <tr aria-hidden="true">
                  <td
                    colSpan={colSpan}
                    style={{ height: paddingBottom, padding: 0, border: 'none' }}
                  />
                </tr>
              )}

              {paginatedRows.length === 0 && (
                <tr>
                  <td colSpan={colSpan} className="p-0 border-none">
                    <div className="py-24 w-full">
                      <div className="sticky left-1/2 -translate-x-1/2 w-max flex flex-col items-center gap-3">
                        <div
                          className={`w-16 h-16 rounded-2xl flex items-center justify-center ${isDarkMode ? 'bg-gray-800' : 'bg-gray-100'}`}
                        >
                          <svg
                            className={`w-8 h-8 ${isDarkMode ? 'text-gray-600' : 'text-gray-300'}`}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            aria-hidden="true"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={1.5}
                              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                            />
                          </svg>
                        </div>
                        <p
                          className={`text-[15px] font-bold ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`}
                        >
                          No results found
                        </p>
                        <p
                          className={`text-[13px] ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}
                        >
                          Try adjusting your search or filter criteria
                        </p>
                      </div>
                    </div>
                  </td>
                </tr>
              )}

              {paginatedRows.length > 0 && (
                <tr className="h-full">
                  <td
                    colSpan={colSpan}
                    className="border-0 bg-transparent p-0 m-0 pointer-events-none"
                  />
                </tr>
              )}
            </tbody>

            {activeFeatures.enableFooter && isFooterExpanded && (
              <tfoot
                data-dt-agg-footer
                className={`sticky bottom-0 z-20 ${isDarkMode ? 'bg-[var(--bg-app,#030712)] border-t border-white/10' : 'bg-gray-50 border-t border-gray-200'} ${isDarkMode ? '' : 'shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]'}`}
              >
                <tr className="group">
                  {activeFeatures.enableRowSelection && (
                    <td
                      data-col-key="__checkbox"
                      style={{
                        width: CHECKBOX_WIDTH,
                        minWidth: CHECKBOX_WIDTH,
                        maxWidth: CHECKBOX_WIDTH,
                      }}
                      className={`px-2 py-3 border-r ${theme.borderRow}`}
                    />
                  )}
                  {visibleColumns.map(col => {
                    const isLeftPinned = col.pinned === 'left';
                    const isRightPinned = col.pinned === 'right';
                    const offset = stickyOffsets[col.key];
                    const stickyStyle: React.CSSProperties = isLeftPinned
                      ? { left: offset?.left, position: 'sticky', zIndex: 21 }
                      : isRightPinned
                        ? { right: offset?.right, position: 'sticky', zIndex: 21 }
                        : {};

                    return (
                      <AggregationFooterCell
                        key={`footer-${col.key}`}
                        col={col}
                        columnWidth={effectiveColumnWidths[col.key] ?? col.width}
                        stickyStyle={stickyStyle}
                        pinnedBg={theme.bgPinnedFooter}
                        isPinned={isLeftPinned || isRightPinned}
                        isDarkMode={isDarkMode}
                        aggValue={aggregations[col.key]}
                        isDropdownOpen={activeFooterDropdown === col.key}
                        onToggleDropdown={() =>
                          setActiveFooterDropdown(
                            activeFooterDropdown === col.key ? null : col.key,
                          )
                        }
                        onSelectAggregation={agg => {
                          state.handleUpdateColumnAggregation(col.key, agg);
                          setActiveFooterDropdown(null);
                        }}
                      />
                    );
                  })}
                  {activeFeatures.enableAddColumn && (
                    <td
                      style={{ width: 44, minWidth: 44, maxWidth: 44 }}
                      className={`px-3 py-3 border-r ${theme.borderRow}`}
                    />
                  )}
                  {showActionsCol && (
                    <td
                      data-col-key="__actions_spacer"
                      aria-hidden="true"
                      style={{
                        width: Math.max(0, actionsSpacerWidth),
                        minWidth: Math.max(0, actionsSpacerWidth),
                        maxWidth: Math.max(0, actionsSpacerWidth),
                      }}
                      className={`px-0 py-3 ${theme.borderRow}`}
                    />
                  )}
                  {activeFeatures.enableActionsColumn && (
                    <td
                      data-col-key="__actions"
                      style={{
                        width: ACTIONS_WIDTH,
                        minWidth: ACTIONS_WIDTH,
                        maxWidth: ACTIONS_WIDTH,
                        right: 0,
                        position: 'sticky',
                        zIndex: 30,
                      }}
                      className={`px-2 py-3 dt-sticky-th dt-sticky-th--right dt-sticky-cell--actions ${theme.bgPinnedFooter}`}
                    >
                      {Object.keys(aggregations).length > 0 && (
                        <div className="flex items-center justify-center w-full h-full">
                          <button
                            type="button"
                            onClick={handleCopyCalculations}
                            className={`p-1.5 rounded transition-all opacity-0 group-hover:opacity-100 hover:opacity-100 ${isDarkMode ? 'text-gray-400 hover:text-gray-200 hover:bg-gray-800' : 'text-gray-400 hover:text-gray-700 hover:bg-gray-200'}`}
                            title="Copy all calculations"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {activeFeatures.enableFooter && (
          <div className="absolute bottom-[52px] left-1/2 -translate-x-1/2 translate-y-1/2 z-30 pointer-events-none">
            <button
              type="button"
              onClick={() => onToggleFooterExpanded?.()}
              className={`pointer-events-auto p-1 rounded-full shadow-sm transition-all opacity-50 hover:opacity-100 ${isDarkMode ? 'bg-gray-800 border border-gray-700 text-gray-500 hover:text-gray-300 hover:bg-gray-700 hover:shadow-md' : 'bg-white border border-gray-100 text-gray-400 hover:text-gray-600 hover:bg-gray-50 hover:shadow-md'}`}
              aria-label={isFooterExpanded ? 'Collapse Footer' : 'Expand Footer'}
              title={isFooterExpanded ? 'Collapse Footer' : 'Expand Footer'}
            >
              {isFooterExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>
        )}

        <TableFooter
          page={page}
          pageSize={pageSize}
          totalPages={totalPages}
          filteredCount={filteredCount}
          totalCount={totalCount}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
          isDarkMode={isDarkMode}
          selectedCount={state.selectedRows.size}
        />

        {enableFeatureBuilder && activeFeatures.enableSidebar && (
          <TableFloatingSidebarTrigger
            isOpen={state.activeSidebar === 'construction'}
            onToggle={() => {
              if (state.activeSidebar === 'construction') {
                state.setActiveSidebar(null);
              } else {
                state.setActiveSidebar('construction');
                state.setOpenFilterKey(null);
              }
            }}
            isDarkMode={isDarkMode}
          />
        )}
    </>
  );
}
