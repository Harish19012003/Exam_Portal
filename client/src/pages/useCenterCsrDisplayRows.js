import { useMemo } from 'react';
import { applyCombinedDisplayValues } from './exams/examCombinedFields';
import { useAssigneeDisplayRows } from './exams/useAssigneeLabels';

/**
 * Center-CSR display rows. Lookup, shared, and summary columns are joined
 * on the server for the current page — do not download source exam tables.
 * Assignee user IDs (RM/AM/ZM/VC, etc.) are resolved to names via useAssigneeDisplayRows.
 */
export const useCenterCsrDisplayRows = (rows, fields) => {
  const combinedRows = useMemo(() => applyCombinedDisplayValues(rows, fields), [rows, fields]);
  return useAssigneeDisplayRows(combinedRows, fields);
};
