import { DEFAULT_EXAM_VIEW, isOwnRowSetView, isSharedImportedField } from '@exam-view/shared';

const isCombinedField = (field) =>
  field?.dataType === 'combined' && Array.isArray(field?.combine?.keys) && field.combine.keys.length >= 2;

const isSummaryField = (field) =>
  field?.dataType === 'summary' &&
  Array.isArray(field?.summary?.matchKeys) &&
  field.summary.matchKeys.length >= 1 &&
  Array.isArray(field?.summary?.valueKeys) &&
  field.summary.valueKeys.length >= 1;

/** Shared imports + combined are display-only on shared tabs. */
export const writableViewFields = (fields, view = DEFAULT_EXAM_VIEW) =>
  (fields || []).filter((f) => {
    if (isCombinedField(f) || isSummaryField(f)) return false;
    if (isOwnRowSetView(view)) return true;
    return !isSharedImportedField(f);
  });