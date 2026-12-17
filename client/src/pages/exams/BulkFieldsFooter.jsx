import React from 'react';
import { ListPlus } from 'lucide-react';

/**
 * Footer bar for BulkFieldsModal — status text, Cancel, and Save buttons.
 * Pure presentational; all state/handlers come from BulkFieldsModal as props.
 */
export function BulkFieldsFooter({
  tab,
  error,
  // date-shifts status
  filledShiftCount,
  shiftMaxCount,
  allDayOn,
  allDayHeader,
  summaryOn,
  summaryHeader,
  dateShiftsDirty,
  // fields status
  errorCount,
  firstErrorSummary,
  fieldPending,
  orderDirty,
  newCount,
  updateCount,
  removedIdsCount,
  uniqueImportDirty,
  fieldSearchQ,
  visibleRowCount,
  totalRowCount,
  // save state
  pending,
  saving,
  // callbacks
  jumpToFirstError,
  onCancel,
}) {
  return (
    <div className="exams-bulk-footer">
      <span className={`exams-bulk-status${errorCount || error ? ' has-error' : ''}`}>
        {error ? `${error} ` : ''}
        {tab === 'dateShifts'
          ? `${filledShiftCount} shift column${filledShiftCount === 1 ? '' : 's'}${
              shiftMaxCount
                ? ` · ${shiftMaxCount} Max`
                : ''
            }${allDayOn ? ` · ${allDayHeader}` : ''}${
              summaryOn ? ` · ${summaryHeader}` : ''
            }${dateShiftsDirty ? ' · unsaved' : ''}`
          : fieldSearchQ
            ? `${visibleRowCount} of ${totalRowCount} rows · `
            : `${totalRowCount} rows · `}
        {tab !== 'dateShifts' &&
          (errorCount ? (
            <>
              {`${errorCount} row${errorCount === 1 ? '' : 's'} need fixing`}
              {firstErrorSummary ? ` · ${firstErrorSummary}` : ''}
              {' · '}
              <button
                type="button"
                className="exams-bulk-status-link"
                onClick={jumpToFirstError}
              >
                Go to row
              </button>
            </>
          ) : fieldPending || orderDirty
              ? [
                  newCount && `${newCount} new`,
                  updateCount && `${updateCount} to update`,
                  removedIdsCount && `${removedIdsCount} to remove`,
                  orderDirty && !fieldPending && 'order changed',
                  orderDirty && fieldPending && 'reordered',
                  dateShiftsDirty && 'date shifts',
                  uniqueImportDirty && 'unique import',
                ]
                  .filter(Boolean)
                  .join(' · ')
              : dateShiftsDirty || uniqueImportDirty
                ? [
                    dateShiftsDirty && 'Date shifts changed',
                    uniqueImportDirty && 'Unique import updated',
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : 'Edit a field or fill a new row')}
      </span>
      <div className="exams-bulk-footer-actions">
        <button type="button" className="exams-btn secondary compact" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className="exams-btn primary compact"
          disabled={
            !pending ||
            saving ||
            (errorCount > 0 &&
              !(
                (dateShiftsDirty || uniqueImportDirty || orderDirty) &&
                fieldPending === 0 &&
                removedIdsCount === 0
              ))
          }
        >
          <ListPlus size={14} />
          <span>
            {saving
              ? 'Saving…'
              : pending
                ? `Save ${pending} change${pending === 1 ? '' : 's'}`
                : 'Save changes'}
          </span>
        </button>
      </div>
    </div>
  );
}
