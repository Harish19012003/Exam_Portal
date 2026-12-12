import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { OPERATOR_GUARD_CALLING_VIEW } from '@exam-view/shared';
import { queryKeys } from '../../api/queryKeys';
import { examRowsFiltersSig, listExamRows } from './examTableApi';
import {
  applyCallingStatusCountValues,
  callingStatusCountTargetKeys,
  CALLING_STATUS_FIELD_KEY,
} from './callingStatusCounts';
import { summaryMatchToken } from './examSummaryFields';


const asRows = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.rows)) return data.rows;
  return [];
};

const rowValues = (row) =>
  (row?.values && typeof row.values === 'object' ? row.values : row) || {};

/**
 * Paint Op List Calling-status tallies for the visible Unique-import page.
 * Scoped by state (or first unique key) on screen + optional exam date title.
 */
export const useCallingStatusCountRows = (
  rows,
  {
    examId,
    enabled = false,
    uniqueRowKeys = [],
    fields = [],
    focusDateTitle = '',
    /** Saved `features.callingStatusCounts` (undefined → built-in defaults). */
    callingStatusCounts = undefined,
  } = {},
) => {
  const targetKeys = useMemo(
    () => callingStatusCountTargetKeys(fields, callingStatusCounts),
    [fields, callingStatusCounts],
  );
  const active = Boolean(enabled && examId && uniqueRowKeys.length && targetKeys.size);

  const scopeFilters = useMemo(() => {
    if (!active) return null;
    const preferKeys = ['state', 'city_name', ...uniqueRowKeys];
    const byKey = {};
    preferKeys.forEach((k) => {
      byKey[k] = new Set();
    });
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      const vals = rowValues(row);
      preferKeys.forEach((k) => {
        const v = vals[k];
        if (v == null || v === '') return;
        byKey[k].add(String(v).trim());
      });
    });
    for (const key of preferKeys) {
      if (byKey[key]?.size) {
        return { [key]: { op: 'in', value: [...byKey[key]] } };
      }
    }
    return null;
  }, [active, rows, uniqueRowKeys]);

  const dateTitle = String(focusDateTitle || '').trim();
  const filters = useMemo(() => {
    if (!scopeFilters) return null;
    if (!dateTitle) return scopeFilters;
    return {
      ...scopeFilters,
      exam_date: { op: 'in', value: [dateTitle] },
    };
  }, [scopeFilters, dateTitle]);

  const filtersSig = examRowsFiltersSig(filters);
  const CALLING_CAP = 8000;

  const callingQuery = useQuery({
    queryKey: queryKeys.exams.rows(
      examId,
      1,
      CALLING_CAP,
      '',
      filtersSig,
      false,
      OPERATOR_GUARD_CALLING_VIEW,
      OPERATOR_GUARD_CALLING_VIEW,
    ),
    queryFn: () =>
      listExamRows(examId, {
        page: 1,
        limit: CALLING_CAP,
        view: OPERATOR_GUARD_CALLING_VIEW,
        slimForView: OPERATOR_GUARD_CALLING_VIEW,
        ...(filters ? { filters } : {}),
      }),
    enabled: active && Boolean(filtersSig),
  });

  const callingRows = asRows(callingQuery.data);
  const examDateToken = dateTitle ? summaryMatchToken(dateTitle) || dateTitle : '';

  return useMemo(() => {
    if (!active) return rows;
    return applyCallingStatusCountValues(rows, {
      callingRows,
      uniqueRowKeys,
      fields,
      callingStatusCounts,
      examDateToken,
    });
  }, [active, rows, callingRows, uniqueRowKeys, fields, callingStatusCounts, examDateToken]);
};

export { CALLING_STATUS_FIELD_KEY };
