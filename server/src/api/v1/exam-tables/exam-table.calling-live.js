/**
 * Live paint for Op/Guard Calling: shared imported columns (BCL / BOL / …) and
 * combined-part keys are read from the linked Center spreadsheet row, not the
 * stale snapshot copied at last Sync.
 */
import {
  CALLING_CENTER_ROW_ID_KEY,
  CENTER_CODE_KEY,
  OPERATOR_GUARD_CALLING_VIEW,
  isSharedImportedField,
} from '@exam-view/shared';
import { collectDisplayDependencyKeys } from './exam-table.display-deps.js';
import * as repo from './exam-table.repository.js';

/** Keys that should always mirror the linked Center list / shared exam_rows bag. */
export const collectCallingLiveKeys = (callingFields = []) => {
  const keys = new Set([CENTER_CODE_KEY]);
  (Array.isArray(callingFields) ? callingFields : []).forEach((f) => {
    if (!f?.key) return;
    const home = String(f.sharedFromView || '').trim();
    const labeled = Boolean(String(f.sharedFromLabel || '').trim());
    // Imported from another tab (BCL / BOL / …), including label-only badges.
    if (home === OPERATOR_GUARD_CALLING_VIEW) return;
    if (isSharedImportedField(f) || labeled) keys.add(String(f.key).trim());
  });
  collectDisplayDependencyKeys(callingFields).forEach((k) => keys.add(k));
  return keys;
};

/**
 * @param {Array<{ id: string, values?: object, centerRowId?: string|null }>} rows
 * @param {Map<string, object>} centerValuesById
 * @param {Set<string>} liveKeys
 */
export const overlayCallingRowsFromCenters = (rows, centerValuesById, liveKeys) => {
  if (!liveKeys?.size || !centerValuesById?.size) return rows;
  return (rows || []).map((row) => {
    const centerId = String(
      row.centerRowId || row.values?.[CALLING_CENTER_ROW_ID_KEY] || '',
    ).trim();
    if (!centerId) return row;
    const centerValues = centerValuesById.get(centerId);
    if (!centerValues || typeof centerValues !== 'object') return row;

    const values = { ...(row.values || {}) };
    let changed = false;
    liveKeys.forEach((key) => {
      if (!Object.prototype.hasOwnProperty.call(centerValues, key)) return;
      values[key] = centerValues[key];
      changed = true;
    });
    return changed ? { ...row, values } : row;
  });
};

/** Batch-load linked Center rows and overlay live shared / combined-part values. */
export const applyCallingLiveOverlay = async (tableId, callingFields, rows) => {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return list;
  const liveKeys = collectCallingLiveKeys(callingFields);
  if (!liveKeys.size) return list;

  const centerIds = [
    ...new Set(
      list
        .map((r) =>
          String(r.centerRowId || r.values?.[CALLING_CENTER_ROW_ID_KEY] || '').trim(),
        )
        .filter(Boolean),
    ),
  ];
  if (!centerIds.length) return list;

  const centerValuesById = await repo.listRowValuesByIds(tableId, centerIds);
  return overlayCallingRowsFromCenters(list, centerValuesById, liveKeys);
};
