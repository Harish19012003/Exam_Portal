import { normalizeDateShiftsConfig } from './dateShiftsConfig';
import { rowToItem, changedField } from './bulkFieldsFormModel';
import { toFieldDefinition } from './examBulkFields';

/**
 * Build Bulk add fields submit payload (field defs, updates, order, meta).
 */
export function buildBulkFieldsSubmitPayload({
  pending,
  removedIds = [],
  orderDirty,
  fieldPending,
  errorCount,
  resolvedRows,
  validation,
  allowUnique,
  enableApiHeader,
  fields,
  dateShiftsDirty,
  shiftDraft,
  initialDateShifts,
  uniqueKeysDirty,
  pendingUniqueRowKeys,
  uniqueImportDirty,
  pendingUniqueRowAggregates,
}) {
  const metaOnly =
    fieldPending === 0 &&
    removedIds.length === 0 &&
    (dateShiftsDirty || uniqueImportDirty) &&
    !orderDirty;
  const orderOnly = orderDirty && fieldPending === 0 && removedIds.length === 0;
  if (!pending) return null;
  const skipFieldPayload = metaOnly || orderOnly;
  const apiHeaderOpts = { seedApiHeader: Boolean(enableApiHeader) };
  const items = skipFieldPayload
    ? []
    : resolvedRows
        .filter((r, i) => !r.existingId && !validation[i].blank)
        .map((r) => rowToItem(r, allowUnique, apiHeaderOpts));
  const updated = skipFieldPayload
    ? []
    : resolvedRows
        .filter((r) => r.existingId)
        .map((r) => changedField(r, allowUnique, apiHeaderOpts))
        .filter(Boolean);
  const newDefs = items.map((item, i) => toFieldDefinition(item, fields.length + i + 1));
  const order =
    metaOnly && !orderDirty
      ? []
      : resolvedRows
          .filter((r, i) => r.existingId || !validation[i].blank)
          .map((r) => (r.existingId ? `id:${r.existingId}` : `key:${r.key.trim()}`));
  const meta = {
    ...(dateShiftsDirty
      ? {
          dateShifts: normalizeDateShiftsConfig({
            summaryColumn: shiftDraft.summaryColumn,
            allDayColumn: shiftDraft.allDayColumn,
            columnWidths: shiftDraft.columnWidths,
            shifts: shiftDraft.shifts,
            dates: initialDateShifts.dates,
          }),
        }
      : {}),
    ...(uniqueKeysDirty ? { uniqueRowKeys: pendingUniqueRowKeys } : {}),
    ...(uniqueImportDirty
      ? {
          uniqueRowAggregates: Array.isArray(pendingUniqueRowAggregates)
            ? pendingUniqueRowAggregates
            : [],
        }
      : {}),
  };
  return { skipFieldPayload, newDefs, updated, order, meta, errorBlocked: errorCount && !metaOnly && !orderOnly };
}