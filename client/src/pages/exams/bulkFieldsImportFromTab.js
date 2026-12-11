import { examViewLabel } from '@exam-view/shared';
import {
  normalizeUniqueRowAggregates,
  normalizeUniqueRowKeys,
  uniqueRowKeysLabel,
} from './examUniqueRows';
import { newRow, rowFromField } from './bulkFieldsFormModel';

/**
 * Apply Import from tab / preset into the bulk fields grid.
 */
export function runBulkFieldsImportFromTab({
  result,
  rows,
  examId,
  setPendingUniqueRowKeys,
  setPendingUniqueRowAggregates,
  onUniqueImportChange,
  setNotice,
  insertBulkRows,
  setTab,
}) {
  const home = String(result?.sourceView || '').trim();
  const sourceLabel = String(result?.sourceLabel || '').trim() || (home ? examViewLabel(home) : '');
  const sourceNotice = sourceLabel || examViewLabel(home);
  const haveKeys = new Set(rows.map((r) => String(r.key || '').trim()).filter(Boolean));
  const nextUniqueKeys = normalizeUniqueRowKeys(result?.uniqueRowKeys);
  const aggregatesProvided = Object.prototype.hasOwnProperty.call(result || {}, 'uniqueRowAggregates');
  const nextUniqueAggregates = aggregatesProvided
    ? normalizeUniqueRowAggregates(result.uniqueRowAggregates)
    : null;
  const aggregatesForFocus = Array.isArray(nextUniqueAggregates) ? nextUniqueAggregates : [];
  // Stage Unique import on the Bulk draft only. Persist on Bulk “Save changes” so
  // fields + uniqueRowKeys/Aggregates land together (never features-only mid-import).
  if (nextUniqueKeys.length) setPendingUniqueRowKeys(nextUniqueKeys);
  if (aggregatesProvided) {
    setPendingUniqueRowAggregates(nextUniqueAggregates);
  }
  void onUniqueImportChange; // applied from Bulk Save via meta → onUniqueImportChange
  const uniqueLabel = nextUniqueKeys.length
    ? uniqueRowKeysLabel(
        [
          ...rows.map((r) => ({ key: r.key, label: r.label })),
          ...(Array.isArray(result?.fields) ? result.fields : []),
        ],
        nextUniqueKeys,
      )
    : '';
  const skippedIncomplete = Number(result?.skippedIncompleteAggregates) || 0;
  const aggNotice = Array.isArray(nextUniqueAggregates) && nextUniqueAggregates.length
    ? ` · ${nextUniqueAggregates.length} result field${nextUniqueAggregates.length === 1 ? '' : 's'}${
        skippedIncomplete ? ` (skipped ${skippedIncomplete} incomplete)` : ''
      }`
    : skippedIncomplete
      ? ` · skipped ${skippedIncomplete} incomplete calculation${skippedIncomplete === 1 ? '' : 's'}`
      : '';

  if (result?.combinedField) {
    const f = result.combinedField;
    if (haveKeys.has(f.key)) {
      setNotice(`“${f.label || f.key}” is already in this list.`);
      return;
    }
    const sharedFromLabel = String(f.sharedFromLabel || sourceLabel || '').trim();
    const row = rowFromField({ ...f, id: undefined });
    insertBulkRows(
      [
        {
          ...row,
          rid: newRow().rid,
          existingId: null,
          orig: null,
          keyTouched: true,
          sharedFromView: f.sharedFromView || home,
          sharedFromLabel,
          combineKeys: f.combine?.keys || [],
          combineSeparator: f.combine?.separator ?? ', ',
        },
      ],
      `Added combined column “${f.label}” from ${sourceNotice}. Save to keep it.`,
    );
    return;
  }

  const pickedFields = Array.isArray(result?.fields) ? result.fields : Array.isArray(result) ? result : [];
  const renamedCount = Number(result?.renamedCount) || 0;
  const additions = pickedFields
    .filter((f) => f?.key && !haveKeys.has(f.key))
    .map((f) => {
      const sharedFromLabel = String(f.sharedFromLabel || sourceLabel || '').trim();
      const isCopy = Boolean(f.importRenamedFrom);
      const sharedFromView = isCopy ? '' : String(f.sharedFromView || home || '').trim();
      const { importRenamedFrom: _renamed, ...fieldRest } = f;
      const row = rowFromField({
        ...fieldRest,
        id: undefined,
        sharedFromView: sharedFromView || undefined,
        sharedFromLabel,
      });
      return {
        ...row,
        rid: newRow().rid,
        existingId: null,
        orig: null,
        sharedFromView,
        sharedFromLabel,
        keyTouched: true,
      };
    });

  if (!additions.length) {
    if (nextUniqueKeys.length || aggregatesForFocus.length || skippedIncomplete) {
      setNotice(
        examId
          ? `Unique import ready: ${uniqueLabel || nextUniqueKeys.join(' · ')}${aggNotice}. Click Save changes to apply.`
          : `Unique import ready: ${uniqueLabel || nextUniqueKeys.join(' · ')}${aggNotice}. Save the preset to keep it.`,
      );
      setTab('fields');
      return;
    }
    setNotice('Those fields are already in this list.');
    return;
  }

  const renameNotice =
    renamedCount > 0 ? ` · ${renamedCount} key${renamedCount === 1 ? '' : 's'} prefixed (edit labels as you like)` : '';
  insertBulkRows(
    additions,
    nextUniqueKeys.length
      ? examId
        ? `Imported ${additions.length} field${additions.length === 1 ? '' : 's'} from ${sourceNotice} with unique key ${uniqueLabel || nextUniqueKeys.join(' · ')}${aggNotice}${renameNotice}. Save changes to apply.`
        : `Imported ${additions.length} field${additions.length === 1 ? '' : 's'} from ${sourceNotice} with unique key ${uniqueLabel || nextUniqueKeys.join(' · ')}${aggNotice}${renameNotice}. Save the preset to keep them.`
      : `Imported ${additions.length} field${additions.length === 1 ? '' : 's'} from ${sourceNotice}${renameNotice}. Save to keep them.`,
  );
}