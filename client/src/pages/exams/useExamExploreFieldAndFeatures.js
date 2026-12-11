import { useCallback, useEffect, useRef } from 'react';
import { tableFeaturesFor } from './examExploreFeatures';
import { apiErrorMessage, getExamTable, saveExamTableConfig } from './examTableApi';
import { normalizeFeaturesDraft } from './examTableHelpers';
import {
  ensureFocusDateFields,
  mergeDateShiftFields,
  normalizeDateShiftsConfig,
} from './dateShiftsConfig';

export function useExamExploreFieldAndFeatures({
  confirm,
  examId,
  view,
  viewTitle,
  isAdmin,
  fields,
  uniqueImportActive,
  focusCountTargetKey,
  focusSumTargetKey,
  setFields,
  setFeatures,
  setFeaturesDirty,
  setMessage,
  setIsSavingFeatures,
  setIsSavingDateShifts,
  setIsDateShiftsOpen,
  applySnapshot,
  loadRows,
  fieldsRef,
  serverFieldsRef,
  featuresRef,
  lastSavedFeaturesRef,
  featuresSyncReadyRef,
  saveTimerRef,
  onResetLayoutToDefault,
  setColumnOrderOverride,
}) {
  const fieldsSaveLockRef = useRef(false);

  const saveFields = useCallback(async () => {
    if (fieldsSaveLockRef.current) return;
    const next = fieldsRef.current;
    const nextKeys = new Set(next.map((f) => f.key));
    const removed = serverFieldsRef.current.filter((f) => !nextKeys.has(f.key));
    if (removed.length) {
      fieldsSaveLockRef.current = true;
      const labels = removed.map((f) => f.label || f.key);
      const preview =
        labels.length <= 3
          ? labels.join(', ')
          : `${labels.slice(0, 3).join(', ')} and ${labels.length - 3} more`;
      try {
        const ok = await confirm({
          title: labels.length === 1 ? 'Remove column?' : `Remove ${labels.length} columns?`,
          message: `Remove ${preview}?`,
          tertiary:
            'This permanently deletes the column and all data stored in it on this page. This cannot be undone. Tip: to apply a preset, use “Reload from preset” instead of deleting fields one by one.',
          confirmLabel: labels.length === 1 ? 'Remove' : `Remove ${labels.length}`,
          destructive: true,
        });
        if (!ok) {
          setFields(serverFieldsRef.current);
          return;
        }
      } finally {
        fieldsSaveLockRef.current = false;
      }
    }
    fieldsSaveLockRef.current = true;
    try {
      setMessage(removed.length ? `Saving — removing ${removed.length} columns…` : 'Saving fields…');
      const snap = await saveExamTableConfig(examId, {
        fields: next,
        confirmDrops: removed.length > 0,
        view,
      });
      serverFieldsRef.current = snap.fields;
      setMessage(`${viewTitle} fields saved`);
      await loadRows();
    } catch (err) {
      setMessage(apiErrorMessage(err, 'Could not save the table columns'));
      try {
        applySnapshot(await getExamTable(examId, view));
      } catch {
        /* keep local state */
      }
    } finally {
      fieldsSaveLockRef.current = false;
    }
  }, [examId, view, viewTitle, applySnapshot, loadRows, confirm, fieldsRef, serverFieldsRef, setFields, setMessage]);

  const handleFieldsChange = useCallback(
    (nextFields) => {
      setFields(nextFields);
      fieldsRef.current = nextFields;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(saveFields, 700);
    },
    [saveFields, saveTimerRef, fieldsRef, setFields],
  );

  useEffect(() => {
    if (!isAdmin || !uniqueImportActive || !fields.length) return;
    if (!focusCountTargetKey && !focusSumTargetKey) return;
    const { fields: next, changed } = ensureFocusDateFields(fields, {
      countTargetKey: focusCountTargetKey,
      sumTargetKey: focusSumTargetKey,
    });
    if (!changed) return;
    handleFieldsChange(next);
  }, [
    isAdmin,
    uniqueImportActive,
    fields,
    focusCountTargetKey,
    focusSumTargetKey,
    handleFieldsChange,
  ]);

  const handleApplyDateShifts = useCallback(
    async (nextDateShifts) => {
      if (!isAdmin) return;
      const cfg = normalizeDateShiftsConfig(nextDateShifts);
      const nextFields = mergeDateShiftFields(fieldsRef.current, cfg);
      if (nextFields.length > 100) {
        setMessage('Too many columns (max 100). Remove some dates or shifts and try again.');
        return;
      }
      const nextFeatures = { ...featuresRef.current, dateShifts: cfg };
      setIsSavingDateShifts(true);
      try {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        const snap = await saveExamTableConfig(examId, {
          fields: nextFields,
          features: nextFeatures,
          confirmDrops: true,
          view,
        });
        serverFieldsRef.current = snap.fields;
        setFields(snap.fields);
        fieldsRef.current = snap.fields;
        const savedFeatures = tableFeaturesFor(snap.features);
        setFeatures(savedFeatures);
        featuresRef.current = savedFeatures;
        lastSavedFeaturesRef.current = savedFeatures;
        setFeaturesDirty(false);
        setIsDateShiftsOpen(false);
        const n = (cfg.dates || []).length;
        setMessage(
          n ? `Date shifts applied · ${n} date${n === 1 ? '' : 's'}` : 'Date-shift columns cleared',
        );
        await loadRows();
      } catch (err) {
        setMessage(apiErrorMessage(err, 'Could not apply date shifts'));
      } finally {
        setIsSavingDateShifts(false);
      }
    },
    [
      isAdmin,
      examId,
      view,
      loadRows,
      fieldsRef,
      featuresRef,
      lastSavedFeaturesRef,
      saveTimerRef,
      serverFieldsRef,
      setFields,
      setFeatures,
      setFeaturesDirty,
      setIsDateShiftsOpen,
      setIsSavingDateShifts,
      setMessage,
    ],
  );

  const handleFeaturesChange = useCallback(
    (draft) => {
      if (!isAdmin) return;
      const next = tableFeaturesFor(
        normalizeFeaturesDraft({
          ...featuresRef.current,
          ...(draft || {}),
          dateShifts: draft?.dateShifts ?? featuresRef.current?.dateShifts,
        }),
      );
      setFeatures(next);
      featuresRef.current = next;
      if (!featuresSyncReadyRef.current) {
        lastSavedFeaturesRef.current = next;
        setFeaturesDirty(false);
        return;
      }
      setFeaturesDirty(JSON.stringify(next) !== JSON.stringify(lastSavedFeaturesRef.current));
    },
    [isAdmin, featuresRef, featuresSyncReadyRef, lastSavedFeaturesRef, setFeatures, setFeaturesDirty],
  );

  const handleSaveFeatures = useCallback(
    async (draft) => {
      if (!isAdmin) return;
      const source = draft || featuresRef.current;
      const next = tableFeaturesFor(
        normalizeFeaturesDraft({
          ...featuresRef.current,
          ...(source || {}),
          dateShifts: source?.dateShifts ?? featuresRef.current?.dateShifts,
        }),
      );
      // Unique import: Write-to targets must already be real columns on this page.
      const pageKeys = new Set(
        (fieldsRef.current || []).map((f) => String(f?.key || '').trim()).filter(Boolean),
      );
      const aggregates = Array.isArray(next.uniqueRowAggregates) ? next.uniqueRowAggregates : [];
      const missingTargets = aggregates
        .map((r) => String(r?.targetKey || '').trim())
        .filter((k) => k && !pageKeys.has(k));
      if (missingTargets.length) {
        setMessage(
          `Unique import Write to needs columns on this page first: ${missingTargets.join(', ')}. Add them in Bulk add, then save Unique import again.`,
        );
        return;
      }
      setFeatures(next);
      featuresRef.current = next;
      setIsSavingFeatures(true);
      try {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        // Persist current fields + features together so Unique import never lands features-only.
        const snap = await saveExamTableConfig(examId, {
          fields: fieldsRef.current,
          features: next,
          confirmDrops: true,
          view,
        });
        serverFieldsRef.current = snap.fields;
        setFields(snap.fields);
        fieldsRef.current = snap.fields;
        const savedFeatures = tableFeaturesFor(snap.features);
        setFeatures(savedFeatures);
        featuresRef.current = savedFeatures;
        lastSavedFeaturesRef.current = savedFeatures;
        setFeaturesDirty(false);
        setMessage(`Feature Builder settings saved for ${viewTitle}`);
        // Slim keep-keys follow uniqueRowAggregates — reload so Sum/Count see source values.
        if (
          (Array.isArray(savedFeatures.uniqueRowKeys) && savedFeatures.uniqueRowKeys.length) ||
          (Array.isArray(savedFeatures.uniqueRowAggregates) &&
            savedFeatures.uniqueRowAggregates.length)
        ) {
          await loadRows?.();
        }
      } catch (err) {
        setFeaturesDirty(true);
        setMessage(apiErrorMessage(err, 'Could not save the settings'));
      } finally {
        setIsSavingFeatures(false);
      }
    },
    [
      isAdmin,
      examId,
      view,
      viewTitle,
      featuresRef,
      fieldsRef,
      serverFieldsRef,
      saveTimerRef,
      lastSavedFeaturesRef,
      setFields,
      setFeatures,
      setFeaturesDirty,
      setIsSavingFeatures,
      setMessage,
      loadRows,
    ],
  );

  const handleResetLayoutToDefault = useCallback(async () => {
    setColumnOrderOverride(null);
    const result = await onResetLayoutToDefault?.();
    if (result?.message) setMessage(result.message);
  }, [onResetLayoutToDefault, setColumnOrderOverride, setMessage]);

  return {
    saveFields,
    handleFieldsChange,
    handleApplyDateShifts,
    handleFeaturesChange,
    handleSaveFeatures,
    handleResetLayoutToDefault,
  };
}