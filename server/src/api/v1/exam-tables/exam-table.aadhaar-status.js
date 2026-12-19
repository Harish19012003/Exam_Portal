import { applyAadhaarStatusToPatch, applyAadhaarStatusToValues } from '@exam-view/shared';

export const withAadhaarStatusValues = (fields, values) =>
  applyAadhaarStatusToValues(fields, values);

export const withAadhaarStatusPatch = (fields, currentValues, patch) =>
  applyAadhaarStatusToPatch(fields, currentValues, patch);
