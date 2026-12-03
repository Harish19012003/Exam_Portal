import React from 'react';
import { CalendarDays, Eye, Loader2, Plus, RefreshCw, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { IconButton } from '../../components/Button';
import { SearchableSelect } from './SearchableSelect';
import { CALLING_EXPAND_MODES, DEFAULT_EXAM_VIEW } from '@exam-view/shared';
import { hasDateShiftTemplate } from './dateShiftsConfig';

/**
 * PageHeading actions for ExamExplorePage when the table is ready.
 * Pure presentational — state and handlers from props.
 */
export const ExamExploreToolbar = ({
  canFocusExamDate,
  focusDateId,
  setFocusDateId,
  focusDateOptions,
  canFilterExamDayDate,
  examDayDateFilterId,
  setExamDayDateFilterId,
  setRowsPage,
  examDayDateFilterOptions,
  view,
  canToggleShiftColumns,
  shiftVisBarOpen,
  setShiftVisBarOpen,
  isAdmin,
  effectiveDateShifts,
  setIsDateShiftsOpen,
  viewPresets,
  openReloadPreset,
  creating,
  setIsBuilderOpen,
  examDayLive,
  handleRefreshExamDayView,
  importingExamDay,
  fields,
  callingLive,
  callingExpand,
  handleCallingExpandModeChange,
  handleSyncCalling,
  syncingCalling,
  canCreateRow,
  openCreate,
  createFields,
}) => (
  <>
    {canFocusExamDate && (
      <label className="exam-explore-focus-date">
        <CalendarDays size={16} strokeWidth={2} aria-hidden="true" />
        <span className="exam-explore-focus-date-label">Exam date</span>
        <SearchableSelect
          ariaLabel="Exam date — updates date Total Center and date Max All Day columns"
          value={focusDateId}
          onChange={setFocusDateId}
          options={focusDateOptions}
          searchThreshold={8}
          placeholder="Select date…"
        />
      </label>
    )}
    {canFilterExamDayDate && (
      <label className="exam-explore-focus-date">
        <CalendarDays size={16} strokeWidth={2} aria-hidden="true" />
        <span className="exam-explore-focus-date-label">Exam date</span>
        <SearchableSelect
          ariaLabel="Filter Exam Day by exam date"
          value={examDayDateFilterId}
          onChange={(v) => {
            setExamDayDateFilterId(v == null ? '' : String(v));
            setRowsPage(1);
          }}
          options={examDayDateFilterOptions}
          searchThreshold={8}
          placeholder="Show All"
        />
      </label>
    )}
    {view === DEFAULT_EXAM_VIEW && canToggleShiftColumns && (
      <IconButton
        label={shiftVisBarOpen ? 'Hide shift filters' : 'Show / hide shift columns'}
        onClick={() => setShiftVisBarOpen((v) => !v)}
        aria-pressed={shiftVisBarOpen}
      >
        <Eye size={16} strokeWidth={2} />
      </IconButton>
    )}
    {isAdmin && (
      <>
        {view === DEFAULT_EXAM_VIEW && (
          <IconButton
            label={
              hasDateShiftTemplate(effectiveDateShifts)
                ? 'Date shifts — select exam dates and create columns'
                : 'Date shifts — add shift format in Field builder → Bulk add first'
            }
            onClick={() => setIsDateShiftsOpen(true)}
          >
            <CalendarDays size={16} strokeWidth={2} />
          </IconButton>
        )}
        {viewPresets.length > 0 && (
          <IconButton
            label="Reload this page from a preset (replace fields)"
            onClick={() => openReloadPreset()}
            disabled={creating}
          >
            <RotateCcw size={16} strokeWidth={2} />
          </IconButton>
        )}
        <IconButton label="Field builder (admin)" onClick={() => setIsBuilderOpen(true)}>
          <SlidersHorizontal size={16} strokeWidth={2} />
        </IconButton>
        {examDayLive && (
          <IconButton
            label="Refresh Exam Day from Center list (live view)"
            onClick={handleRefreshExamDayView}
            disabled={importingExamDay || !fields.length}
          >
            {importingExamDay ? (
              <Loader2 size={16} strokeWidth={2} className="animate-spin" />
            ) : (
              <RefreshCw size={16} strokeWidth={2} />
            )}
          </IconButton>
        )}
        {callingLive && (
          <>
            <label className="exam-explore-focus-date">
              <span className="exam-explore-focus-date-label">Expand by</span>
              <SearchableSelect
                ariaLabel="Calling expand mode from Center list"
                value={callingExpand.mode}
                onChange={handleCallingExpandModeChange}
                options={[
                  {
                    value: CALLING_EXPAND_MODES.MAX_DAY_N,
                    label: 'Max Day N slots',
                  },
                  {
                    value: CALLING_EXPAND_MODES.PER_SHIFT,
                    label: 'Per shift',
                  },
                  {
                    value: CALLING_EXPAND_MODES.CATEGORY_COUNTS,
                    label: 'Category counts',
                  },
                ]}
                searchThreshold={99}
                placeholder="Expand mode…"
              />
            </label>
            <IconButton
              label="Sync Calling rows from Center list (add / soft-hide)"
              onClick={handleSyncCalling}
              disabled={syncingCalling || !fields.length}
            >
              {syncingCalling ? (
                <Loader2 size={16} strokeWidth={2} className="animate-spin" />
              ) : (
                <RefreshCw size={16} strokeWidth={2} />
              )}
            </IconButton>
          </>
        )}
      </>
    )}
    {canCreateRow && !examDayLive && (
      <IconButton
        variant="primary"
        label={callingLive ? 'Add calling row' : 'Add center'}
        onClick={openCreate}
        disabled={createFields.length === 0}
      >
        <Plus size={16} strokeWidth={2.5} />
      </IconButton>
    )}
  </>
);