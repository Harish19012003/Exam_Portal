import React from 'react';
import { DEFAULT_EXAM_VIEW, isAiCallingView } from '@exam-view/shared';
import { AiCallingPortalModal } from './AiCallingPortalModal';
import { ExamExploreCreateDrawer } from './ExamExploreCreateDrawer';
import { ExamExploreReloadPresetDialog } from './ExamExploreReloadPresetDialog';
import { ExamFieldBuilder } from './ExamFieldBuilder';
import { DateShiftsSelectModal } from './DateShiftsSelectModal';
import {
  applyDateShiftColumnColors,
  applyDateShiftColumnWidths,
  hasDateShiftTemplate,
  mergeDateShiftFields,
  normalizeDateShiftsConfig,
} from './dateShiftsConfig';
import {
  normalizeUniqueRowAggregates,
  normalizeUniqueRowKeys,
} from './examUniqueRows';
import { CenterInfoPopupPanel } from './CenterInfoPopupPanel';
import { normalizeCenterInfoPopup } from './centerInfoPopup';

export function ExamExploreAuxiliaryModals({
  isCreateOpen,
  setIsCreateOpen,
  label,
  formError,
  createFields,
  renderFieldInput,
  submitting,
  handleSubmit,
  isReloadPresetOpen,
  setIsReloadPresetOpen,
  creating,
  viewTitle,
  viewPresets,
  reloadPresetId,
  setReloadPresetId,
  handleReloadFromPreset,
  isBuilderOpen,
  setIsBuilderOpen,
  isAiPortalOpen,
  setIsAiPortalOpen,
  fields,
  examSourceFields,
  examId,
  view,
  hiddenExamDayShiftIds,
  examDayLive,
  handleFieldsChange,
  effectiveDateShifts,
  features,
  featuresRef,
  fieldsRef,
  handleSaveFeatures,
  setDateShiftLayoutEpoch,
  uniqueRowKeys,
  uniqueRowAggregates,
  isDateShiftsOpen,
  presetWithDateShifts,
  tableVisibilityApiRef,
  isSavingDateShifts,
  setIsDateShiftsOpen,
  handleApplyDateShifts,
}) {
  return (
    <>
      <ExamExploreCreateDrawer
        open={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        label={label}
        formError={formError}
        createFields={createFields}
        renderFieldInput={renderFieldInput}
        submitting={submitting}
        onSubmit={handleSubmit}
      />

      <ExamExploreReloadPresetDialog
        isOpen={isReloadPresetOpen}
        onClose={() => setIsReloadPresetOpen(false)}
        creating={creating}
        viewTitle={viewTitle}
        viewPresets={viewPresets}
        reloadPresetId={reloadPresetId}
        onReloadPresetIdChange={setReloadPresetId}
        onReload={handleReloadFromPreset}
      />

      <ExamFieldBuilder
        open={isBuilderOpen}
        fields={fields}
        examSourceFields={examSourceFields}
        enableFromExam
        examId={examId}
        currentView={view}
        hiddenExamDayShiftIds={examDayLive ? hiddenExamDayShiftIds : null}
        bulkWorkingContext={[label || 'Exam', viewTitle].filter(Boolean).join(' · ')}
        onClose={() => setIsBuilderOpen?.(false)}
        onChange={handleFieldsChange}
        topSlot={
          <CenterInfoPopupPanel
            fields={fields}
            value={features?.centerInfoPopup}
            onChange={(centerInfoPopup) => {
              handleSaveFeatures({
                ...featuresRef.current,
                centerInfoPopup: normalizeCenterInfoPopup(centerInfoPopup),
              });
            }}
          />
        }
        dateShifts={view === DEFAULT_EXAM_VIEW ? effectiveDateShifts : null}
        onDateShiftsChange={
          view === DEFAULT_EXAM_VIEW
            ? (dateShifts) => {
                const merged = normalizeDateShiftsConfig({
                  ...dateShifts,
                  dates: featuresRef.current?.dateShifts?.dates ?? dateShifts?.dates ?? [],
                });
                const nextFeatures = { ...featuresRef.current, dateShifts: merged };
                let nextFields = applyDateShiftColumnWidths(
                  applyDateShiftColumnColors(fieldsRef.current, merged),
                  merged,
                );
                if ((merged.dates || []).length && hasDateShiftTemplate(merged)) {
                  const remeshed = mergeDateShiftFields(nextFields, merged);
                  if (remeshed.length <= 100) nextFields = remeshed;
                }
                if (nextFields !== fieldsRef.current) {
                  handleFieldsChange(nextFields);
                }
                setDateShiftLayoutEpoch((n) => n + 1);
                handleSaveFeatures(nextFeatures);
              }
            : null
        }
        uniqueRowKeys={features?.uniqueRowKeys}
        uniqueRowAggregates={features?.uniqueRowAggregates}
        onUniqueImportChange={(payload) => {
          handleSaveFeatures({
            ...featuresRef.current,
            ...(payload?.uniqueRowKeys !== undefined
              ? { uniqueRowKeys: normalizeUniqueRowKeys(payload.uniqueRowKeys) }
              : {}),
            ...(payload?.uniqueRowAggregates !== undefined
              ? {
                  uniqueRowAggregates: normalizeUniqueRowAggregates(payload.uniqueRowAggregates),
                }
              : {}),
          });
        }}
        callingStatusCounts={features?.callingStatusCounts}
        onCallingStatusCountsChange={(next) => {
          handleSaveFeatures({
            ...featuresRef.current,
            callingStatusCounts: Array.isArray(next) ? next : [],
          });
        }}
      />

      <AiCallingPortalModal
        open={Boolean(isAiPortalOpen) && isAiCallingView(view)}
        examId={examId}
        fields={fields}
        onClose={() => setIsAiPortalOpen?.(false)}
      />

      {view === DEFAULT_EXAM_VIEW && isDateShiftsOpen && (
        <DateShiftsSelectModal
          dateShifts={effectiveDateShifts}
          presets={viewPresets}
          fields={fields}
          visibilityApiRef={tableVisibilityApiRef}
          templateSource={
            hasDateShiftTemplate(features?.dateShifts)
              ? 'this exam'
              : presetWithDateShifts
                ? `preset · ${presetWithDateShifts.name}`
                : null
          }
          saving={isSavingDateShifts}
          onClose={() => !isSavingDateShifts && setIsDateShiftsOpen(false)}
          onSave={handleApplyDateShifts}
        />
      )}
    </>
  );
}