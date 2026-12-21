import React, { useEffect, useMemo, useRef } from 'react';
import { formatDate } from '../../components/DynamicTable/utils';
import { useCenterCsrFacets } from '../../hooks/useCenterCsrMatchingQuery';
import { SearchableSelect } from './SearchableSelect';

const BLANK = '__dt_blank__';

const selectedValue = (filter) => {
  if (!filter || typeof filter !== 'object') return '';
  if (filter.op === 'in' && Array.isArray(filter.value) && filter.value.length === 1) {
    return String(filter.value[0] ?? '');
  }
  if (filter.op === 'equals' && filter.value != null && filter.value !== '') {
    return String(filter.value);
  }
  return '';
};

const withoutKeys = (filters, keys) => {
  const next = { ...(filters && typeof filters === 'object' ? filters : {}) };
  keys.forEach((key) => {
    delete next[key];
  });
  return next;
};

const facetOptions = (counts, { allLabel, formatLabel, sort }) => {
  const entries = Object.entries(counts && typeof counts === 'object' ? counts : {});
  entries.sort(sort);
  return [
    { value: '', label: allLabel },
    ...entries.map(([value]) => ({
      value,
      label: value === BLANK ? 'Blank' : formatLabel(value),
    })),
  ];
};

const dateSort = ([a], [b]) => {
  const left = Date.parse(a);
  const right = Date.parse(b);
  if (Number.isNaN(left) && Number.isNaN(right)) return String(a).localeCompare(String(b));
  if (Number.isNaN(left)) return 1;
  if (Number.isNaN(right)) return -1;
  return left - right;
};

const shiftSort = ([a], [b]) => String(a).localeCompare(String(b), undefined, { numeric: true });

/** Date and Exam Shift filters for the Center-CSR-Matching table. */
export const CenterCsrDateShiftFilters = ({
  examId,
  filters,
  onFiltersChange,
  disabled = false,
}) => {
  const dateValue = selectedValue(filters?.exam_date);
  const shiftValue = selectedValue(filters?.exam_shift);
  const dateFacets = useCenterCsrFacets(examId, {
    keys: ['exam_date'],
    filters: withoutKeys(filters, ['exam_date', 'exam_shift']),
    enabled: Boolean(examId) && !disabled,
  });
  const shiftFacets = useCenterCsrFacets(examId, {
    keys: ['exam_shift'],
    filters: {
      ...withoutKeys(filters, ['exam_shift']),
      ...(dateValue ? { exam_date: { op: 'in', value: [dateValue] } } : {}),
    },
    enabled: Boolean(examId) && !disabled && Boolean(dateValue),
  });
  const filtersRef = useRef(filters);
  const onFiltersChangeRef = useRef(onFiltersChange);
  filtersRef.current = filters;
  onFiltersChangeRef.current = onFiltersChange;

  const dateOptions = useMemo(
    () =>
      facetOptions(dateFacets.data?.exam_date, {
        allLabel: 'All dates',
        formatLabel: (value) => formatDate(value) || value,
        sort: dateSort,
      }),
    [dateFacets.data],
  );
  const shiftOptions = useMemo(
    () =>
      facetOptions(shiftFacets.data?.exam_shift, {
        allLabel: 'All shifts',
        formatLabel: (value) => value,
        sort: shiftSort,
      }),
    [shiftFacets.data],
  );

  useEffect(() => {
    if (!shiftValue || shiftFacets.isPending || !shiftFacets.data) return;
    if (shiftOptions.some((opt) => opt.value === shiftValue)) return;
    onFiltersChangeRef.current?.(withoutKeys(filtersRef.current, ['exam_shift']));
  }, [shiftFacets.data, shiftFacets.isPending, shiftOptions, shiftValue]);

  const apply = (key, value) => {
    const next = withoutKeys(filters, key === 'exam_date' ? ['exam_date', 'exam_shift'] : [key]);
    if (value) next[key] = { op: 'in', value: [value] };
    onFiltersChange?.(next);
  };

  const active = Boolean(dateValue || shiftValue);

  return (
    <div className="csr-date-shift-filters" role="group" aria-label="Date and Exam Shift filters">
      <label className="csr-date-shift-field">
        <span>Date</span>
        <SearchableSelect
          ariaLabel="Filter by Date"
          value={dateValue}
          onChange={(value) => apply('exam_date', value)}
          options={dateOptions}
          placeholder="All dates"
          searchThreshold={8}
          disabled={disabled || dateFacets.isPending}
          portal
          menuMinWidth={168}
        />
      </label>
      <label className="csr-date-shift-field">
        <span>Exam Shift</span>
        <SearchableSelect
          ariaLabel="Filter by Exam Shift"
          value={dateValue ? shiftValue : ''}
          onChange={(value) => apply('exam_shift', value)}
          options={dateValue ? shiftOptions : [{ value: '', label: 'Select date first' }]}
          placeholder="Select date first"
          searchThreshold={8}
          disabled={disabled || !dateValue || shiftFacets.isPending}
          portal
          menuMinWidth={176}
        />
      </label>
      {active ? (
        <button
          type="button"
          className="csr-date-shift-clear"
          onClick={() => onFiltersChange?.(withoutKeys(filters, ['exam_date', 'exam_shift']))}
        >
          Clear
        </button>
      ) : null}
    </div>
  );
};
