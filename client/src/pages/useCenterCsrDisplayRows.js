import { useMemo } from 'react';
import { applyCombinedDisplayValues } from './exams/examCombinedFields';

/**
 * Center-CSR display rows. Lookup, shared, and summary columns are joined
 * on the server for the current page — do not download source exam tables.
 */
export const useCenterCsrDisplayRows = (rows, fields) =>
  useMemo(() => applyCombinedDisplayValues(rows, fields), [rows, fields]);
