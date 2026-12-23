/**
 * Preset load / reload / table creation handlers for ExamExplorePage.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DEFAULT_EXAM_VIEW } from '@exam-view/shared';
import { queryKeys } from '../../api/queryKeys';
import {
  apiErrorMessage,
  createExamTable,
  saveExamTableConfig,
} from './examTableApi';
import {
  updateExamPreset,
  fieldsFromPreset,
  mergePresetIntoFields,
} from './examPresetApi';
import { mergeDateShiftFields, resolveDateShiftsConfig } from './dateShiftsConfig';

export function useExamExplorePresetOps({
  confirm,
  examId,
  view,
  viewTitle,
  tableInfo,
  fields,
  matchedPreset,
  applySnapshot,
  syncColumnOrderFromPresetFields,
  loadRows,
  featuresRef,
  setPresets,
  setMessage,
  setTableError,
  /** When true, auto-apply the matched service preset if this tab still has no fields. */
  autoLoadMatchedPreset = false,
  pageReady = false,
}) {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [isReloadPresetOpen, setIsReloadPresetOpen] = useState(false);
  const [reloadPresetId, setReloadPresetId] = useState('');
  const autoLoadKeyRef = useRef('');

  const handleCreateTable = useCallback(
    async (presetId) => {
      setCreating(true);
      setTableError('');
      try {
        const snap = await createExamTable(examId, { presetId, view });
        applySnapshot(snap);
        await syncColumnOrderFromPresetFields(snap);
        await loadRows();
      } catch (err) {
        setTableError(apiErrorMessage(err, 'Could not create the table'));
      } finally {
        setCreating(false);
      }
    },
    [examId, view, applySnapshot, syncColumnOrderFromPresetFields, loadRows, setTableError],
  );

  // Existing exams (or create-time bootstrap miss): apply the matched preset once per tab.
  useEffect(() => {
    if (!autoLoadMatchedPreset || !pageReady || creating) return;
    if (!matchedPreset?.id) return;
    if (tableInfo && Array.isArray(fields) && fields.length > 0) return;
    const key = `${examId}|${view}|${matchedPreset.id}`;
    if (autoLoadKeyRef.current === key) return;
    autoLoadKeyRef.current = key;
    void handleCreateTable(matchedPreset.id);
  }, [
    autoLoadMatchedPreset,
    pageReady,
    creating,
    matchedPreset?.id,
    tableInfo,
    fields,
    examId,
    view,
    handleCreateTable,
  ]);

  const handleUpdateFromPreset = useCallback(
    async (preset) => {
      const ok = await confirm({
        title: 'Update fields from preset?',
        message: `Apply the current “${preset.name}” field settings to ${viewTitle}?`,
        tertiary:
          'Fields follow the preset’s order, matching fields take its type and options, and missing fields are added. Centers and their values are kept, and no field is removed.',
        confirmLabel: 'Update fields',
      });
      if (!ok) return;
      setCreating(true);
      setTableError('');
      try {
        const nextFeatures = {
          ...(featuresRef.current || {}),
          ...(preset.features && typeof preset.features === 'object' ? preset.features : {}),
          dateShifts: resolveDateShiftsConfig(
            {
              ...(preset.features?.dateShifts || {}),
              dates: featuresRef.current?.dateShifts?.dates,
            },
            preset.features?.dateShifts,
          ),
        };
        const mergedFields = mergePresetIntoFields(preset.fields, fields);
        const nextFields =
          nextFeatures.dateShifts?.dates?.length && view === DEFAULT_EXAM_VIEW
            ? mergeDateShiftFields(mergedFields, nextFeatures.dateShifts)
            : mergedFields;
        const snap = await saveExamTableConfig(examId, {
          fields: nextFields,
          features: nextFeatures,
          view,
        });
        applySnapshot(snap);
        await syncColumnOrderFromPresetFields(snap);
        setMessage('Fields updated from the preset');
        await loadRows();
      } catch (err) {
        setTableError(apiErrorMessage(err, 'Could not update the fields'));
      } finally {
        setCreating(false);
      }
    },
    [
      confirm,
      viewTitle,
      featuresRef,
      examId,
      fields,
      view,
      applySnapshot,
      syncColumnOrderFromPresetFields,
      loadRows,
      setMessage,
      setTableError,
    ],
  );

  const handleLoadPreset = useCallback(
    async (preset) => {
      if (!preset) return;
      setCreating(true);
      setTableError('');
      try {
        if (!tableInfo) await createExamTable(examId, { view });
        const snap = await saveExamTableConfig(examId, {
          fields: preset.fields,
          features: preset.features ?? undefined,
          view,
        });
        applySnapshot(snap);
        await syncColumnOrderFromPresetFields(snap);
        setMessage(`Loaded ${preset.fieldCount} fields from “${preset.name}”`);
        await loadRows();
      } catch (err) {
        setTableError(apiErrorMessage(err, 'Could not load the preset'));
      } finally {
        setCreating(false);
      }
    },
    [
      tableInfo,
      examId,
      view,
      applySnapshot,
      syncColumnOrderFromPresetFields,
      loadRows,
      setMessage,
      setTableError,
    ],
  );

  const openReloadPreset = useCallback(
    (presetId = '', viewPresets = []) => {
      const preferred =
        String(presetId || '').trim() ||
        matchedPreset?.id ||
        viewPresets[0]?.id ||
        '';
      setReloadPresetId(preferred);
      setIsReloadPresetOpen(true);
    },
    [matchedPreset],
  );

  const handleReloadFromPreset = useCallback(
    async (preset) => {
      if (!preset) return;
      const ok = await confirm({
        title: 'Reload this page from preset?',
        message: `Replace everything on ${viewTitle} with “${preset.name}”?`,
        tertiary:
          'All current fields on this page are removed and replaced with the preset. Unique import and Feature Builder settings reset from the preset. Center rows stay; values for removed fields are no longer shown. Exam dates on Center list are kept.',
        confirmLabel: 'Reload from start',
        destructive: true,
      });
      if (!ok) return;
      setCreating(true);
      setTableError('');
      setIsReloadPresetOpen(false);
      try {
        const nextFeatures = {
          ...(preset.features && typeof preset.features === 'object' ? { ...preset.features } : {}),
        };
        const keepDates = featuresRef.current?.dateShifts?.dates;
        if (keepDates?.length || view === DEFAULT_EXAM_VIEW) {
          nextFeatures.dateShifts = resolveDateShiftsConfig(
            {
              ...(preset.features?.dateShifts || {}),
              dates: keepDates,
            },
            preset.features?.dateShifts,
          );
        }
        const presetFields = fieldsFromPreset(preset.fields);
        const nextFields =
          nextFeatures.dateShifts?.dates?.length && view === DEFAULT_EXAM_VIEW
            ? mergeDateShiftFields(presetFields, nextFeatures.dateShifts)
            : presetFields;
        const snap = await saveExamTableConfig(examId, {
          fields: nextFields,
          features: nextFeatures,
          confirmDrops: true,
          view,
        });
        applySnapshot(snap);
        await syncColumnOrderFromPresetFields(snap);
        setMessage(`Reloaded ${viewTitle} from “${preset.name}”`);
        await loadRows();
      } catch (err) {
        setTableError(apiErrorMessage(err, 'Could not reload from the preset'));
      } finally {
        setCreating(false);
      }
    },
    [
      confirm,
      viewTitle,
      view,
      featuresRef,
      examId,
      applySnapshot,
      syncColumnOrderFromPresetFields,
      loadRows,
      setMessage,
      setTableError,
    ],
  );

  const handleSaveLayoutAsDefault = useCallback(
    async (prefs, { onSaveLayoutAsDefault }) => {
      const result = await onSaveLayoutAsDefault?.(prefs);
      if (result?.message) setMessage(result.message);
      if (!result?.ok || !matchedPreset) return;
      const ok = await confirm({
        title: 'Also save to the preset?',
        message: `Use this table layout for every exam on “${matchedPreset.name}” (${matchedPreset.serviceValue} · ${viewTitle})?`,
        tertiary:
          'Live table layout is already shared across exams of this service on this tab. Saving to the preset also covers lists that still have no personal/org layout.',
        confirmLabel: 'Save to preset',
      });
      if (!ok) return;
      try {
        const saved = await updateExamPreset(matchedPreset.id, {
          name: matchedPreset.name,
          serviceValue: matchedPreset.serviceValue,
          view: matchedPreset.view,
          fields: matchedPreset.fields,
          features: matchedPreset.features ?? undefined,
          layout: prefs,
        });
        setPresets((list) => list.map((p) => (p.id === matchedPreset.id ? { ...p, ...saved } : p)));
        queryClient.setQueryData(queryKeys.exams.presets(), (list) =>
          Array.isArray(list) ? list.map((p) => (p.id === matchedPreset.id ? { ...p, ...saved } : p)) : list,
        );
        setMessage(`Layout saved to the “${matchedPreset.name}” preset`);
      } catch {
        setMessage('Could not save the layout to the preset');
      }
    },
    [matchedPreset, confirm, queryClient, viewTitle, setPresets, setMessage],
  );

  return {
    creating,
    isReloadPresetOpen,
    setIsReloadPresetOpen,
    reloadPresetId,
    setReloadPresetId,
    handleCreateTable,
    handleUpdateFromPreset,
    handleLoadPreset,
    openReloadPreset,
    handleReloadFromPreset,
    handleSaveLayoutAsDefault,
  };
}