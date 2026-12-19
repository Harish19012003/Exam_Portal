/**
 * Explain why Exam Day shows no rows (live expand from Center list × exam dates).
 */

import { CENTER_CODE_KEY } from '@exam-view/shared';
import { hasDateShiftTemplate, normalizeDateShiftsConfig } from './dateShiftsConfig';

/**
 * @returns {null | { code: string, title: string, reason: string, fix: string }}
 */
export const diagnoseExamDayBlank = ({
  hasTable = false,
  fieldsCount = 0,
  centerRows = [],
  rowsTotal = 0,
  dateShiftsConfig = null,
  dateFilterId = '',
  rowsSearch = '',
  rowsFilters = null,
  expandSkipped = 0,
  displayRowCount = 0,
} = {}) => {
  if (displayRowCount > 0) return null;

  if (!hasTable) {
    return {
      code: 'no_table',
      title: 'Exam Day is blank',
      reason: 'This exam has no Exam Day table yet (no matching Exam Day preset was applied).',
      fix: 'Ask an admin to load an Exam Day preset for this service, then open Exam Day again.',
    };
  }

  if (!fieldsCount) {
    return {
      code: 'no_fields',
      title: 'Exam Day is blank',
      reason: 'Exam Day has a table shell but no columns/fields configured.',
      fix: 'Load an Exam Day field preset (or add fields), then refresh.',
    };
  }

  const cfg = normalizeDateShiftsConfig(dateShiftsConfig);
  const dates = cfg.dates || [];
  const shifts = cfg.shifts || [];

  if (!hasDateShiftTemplate(cfg) || !shifts.length) {
    return {
      code: 'no_shifts',
      title: 'Exam Day is blank',
      reason:
        'Exam Day expands from Center list date×shift columns, but this exam has no shift template yet.',
      fix: 'Open Center list → Date shifts, add shifts (and exam dates), save, then return to Exam Day.',
    };
  }

  if (!dates.length) {
    return {
      code: 'no_dates',
      title: 'Exam Day is blank',
      reason:
        'Exam Day needs exam dates from Center list Date shifts. Shifts exist, but no exam dates are selected yet.',
      fix: 'Open Center list → Date shifts, select exam dates, save, then open Exam Day again.',
    };
  }

  const centers = Array.isArray(centerRows) ? centerRows : [];
  const total = Number(rowsTotal) || 0;
  const hasSearch = Boolean(String(rowsSearch || '').trim());
  const hasFilters =
    rowsFilters && typeof rowsFilters === 'object' && Object.keys(rowsFilters).some((k) => {
      const v = rowsFilters[k];
      return v != null && v !== '';
    });

  if (total === 0 && centers.length === 0 && !hasSearch && !hasFilters) {
    return {
      code: 'no_centers',
      title: 'Exam Day is blank',
      reason:
        'Exam Day is a live view of Center list. This exam has no center rows yet, so there is nothing to expand.',
      fix: 'Add or import centers on Center list first, fill shift counts, then open Exam Day.',
    };
  }

  const withCode = centers.filter((row) => {
    const bag = row?.values && typeof row.values === 'object' ? row.values : row || {};
    return bag[CENTER_CODE_KEY] != null && String(bag[CENTER_CODE_KEY]).trim() !== '';
  });

  if (centers.length > 0 && withCode.length === 0) {
    return {
      code: 'no_center_code',
      title: 'Exam Day is blank',
      reason:
        'Center rows on this page have no Center Code. Exam Day skips rows without a center code.',
      fix: 'Fill Center Code on Center list, then refresh Exam Day.',
    };
  }

  if (hasSearch || hasFilters) {
    return {
      code: 'filters',
      title: 'Exam Day is blank',
      reason:
        'Search or column filters are active, so the current Center list page has no matching centers to expand into Exam Day rows.',
      fix: 'Clear search and filters, or choose a different exam date filter, then try again.',
    };
  }

  if (dateFilterId) {
    return {
      code: 'date_filter_no_activity',
      title: 'Exam Day is blank',
      reason:
        'The selected exam date has no centers with Max Day N / shift activity on this page. Exam Day only shows center×date rows where that day’s capacity is greater than 0.',
      fix: 'Switch the date filter to Show All, fill shift counts on Center list for this date, or go to another page of centers.',
    };
  }

  if (expandSkipped > 0 || withCode.length > 0) {
    return {
      code: 'all_zero_max_day',
      title: 'Exam Day is blank',
      reason:
        expandSkipped > 0
          ? `Centers were found, but every center×date on this page was skipped because Max Day N is empty or 0 (${expandSkipped} skipped). Exam Day only shows rows with activity.`
          : 'Centers and exam dates exist, but none of the centers on this page have shift activity (Max Day N > 0) for those dates.',
      fix: 'On Center list, enter shift counts for the exam dates, then refresh Exam Day. Or browse to another page of centers that already have counts.',
    };
  }

  return {
    code: 'unknown',
    title: 'Exam Day is blank',
    reason:
      'No Exam Day rows could be built from the current Center list page and date shifts. Exam Day does not store its own rows — it expands live from Center list.',
    fix: 'Check Center list for centers, exam dates (Date shifts), and non-zero shift counts, then refresh Exam Day.',
  };
};
