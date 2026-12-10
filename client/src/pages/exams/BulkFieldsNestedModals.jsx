import React from 'react';
import { ImportFieldsFromTabModal } from './ImportFieldsFromTabModal';
import { SummaryColumnModal } from './SummaryColumnModal';
import { LookupColumnModal } from './LookupColumnModal';
import { CombinedColumnModal } from './CombinedColumnModal';

/**
 * Import / summary / lookup dialogs rendered beside the bulk fields modal.
 */
export const BulkFieldsNestedModals = ({
  canImportShared,
  canImportFromExam,
  examId,
  currentView,
  canImportFromPreset,
  presetSources,
  sourcesEmptyHint,
  importOpen,
  initialImportPresetId,
  pendingUniqueRowKeys,
  uniqueRowKeys,
  pendingUniqueRowAggregates,
  uniqueRowAggregates,
  importFocusUnique,
  fields,
  rows,
  onCloseImport,
  onImportFromTab,
  summaryOpen,
  summaryPageFields,
  summaryTakenKeys,
  summaryEditRow,
  onCloseSummary,
  onSummarySave,
  lookupOpen,
  lookupInitial,
  onCloseLookup,
  onLookupSave,
  combinedOpen = false,
  combinedInitial = null,
  combinedPartChoices = [],
  requireCombinedPartsOnPage = true,
  onCloseCombined,
  onCombinedSave,
}) => (
  <>
    {canImportShared && (
      <ImportFieldsFromTabModal
        open={importOpen}
        examId={canImportFromExam ? examId : null}
        currentView={currentView}
        presetSources={canImportFromPreset ? presetSources : null}
        sourcesEmptyHint={sourcesEmptyHint}
        initialPresetId={initialImportPresetId}
        existingUniqueRowKeys={pendingUniqueRowKeys || uniqueRowKeys}
        existingUniqueRowAggregates={pendingUniqueRowAggregates || uniqueRowAggregates}
        focusUnique={importFocusUnique}
        currentFields={[
          ...(fields || []),
          ...rows
            .filter((r) => String(r.key || '').trim())
            .map((r) => ({ key: String(r.key).trim(), label: r.label || r.key })),
        ]}
        onClose={onCloseImport}
        onImport={onImportFromTab}
      />
    )}
    <SummaryColumnModal
      open={summaryOpen}
      examId={examId || null}
      currentView={currentView || ''}
      pageFields={summaryPageFields}
      presetSources={canImportFromPreset ? presetSources : null}
      takenKeys={summaryTakenKeys}
      initial={
        summaryEditRow ? { label: summaryEditRow.label, key: summaryEditRow.key, summary: summaryEditRow.summary } : null
      }
      onClose={onCloseSummary}
      onSave={onSummarySave}
    />
    <LookupColumnModal open={lookupOpen} initial={lookupInitial} onClose={onCloseLookup} onSave={onLookupSave} />
    <CombinedColumnModal
      open={combinedOpen}
      initial={combinedInitial}
      partChoices={combinedPartChoices}
      requirePartsOnPage={requireCombinedPartsOnPage}
      onClose={onCloseCombined}
      onSave={onCombinedSave}
    />
  </>
);