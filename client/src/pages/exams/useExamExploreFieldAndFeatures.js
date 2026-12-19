import { useCallback, useEffect, useRef } from 'react';
import { tableFeaturesFor } from './examExploreFeatures';
import { apiErrorMessage, getExamTable, saveExamTableConfig } from './examTableApi';
import { normalizeFeaturesDraft } from './examTableHelpers';
import { DEFAULT_EXAM_VIEW } from '@exam-view/shared';
import {
  ensureFocusDateFields,
  hasDateShiftTemplate,
  isDateShiftField,
  mergeDateShiftFields,
  normalizeDateShiftsConfig,
} from './dateShiftsConfig';

/** True when `next` matches `prev` except quick-filter keys were pruned to a subset. */
const isQuickFilterKeyPruneOnly = (prev, next) => {
  if (!prev || !next) return false;
  const prevKeys = Array.isArray(prev.quickFilterFieldKeys) ? prev.quickFilterFieldKeys : [];
  const nextKeys = Array.isArray(next.quickFilterFieldKeys) ? next.quickFilterFieldKeys : [];
  if (nextKeys.length > prevKeys.length) return false;
  const prevSet = new Set(prevKeys);
  if (!nextKeys.every((k) => prevSet.has(k))) return false;
  const { quickFilterFieldKeys: _a, ...prevRest } = prev;
  const { quickFilterFieldKeys: _b, ...nextRest } = next;
  return JSON.stringify(prevRest) === JSON.stringify(nextRest);
};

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
  appliedView = null,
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
  /** Bumped on every tab switch / snapshot so in-flight saves and confirms abort. */
  const saveGenRef = useRef(0);
  /** Avoid re-running date-shift column remesh in a loop for the same exam+view. */
  const dateShiftRemeshKeyRef = useRef('');
  const viewRef = useRef(view);
  viewRef.current = view;

  // Invalidate debounced / in-flight field saves when the route view changes.
  useEffect(() => {
    saveGenRef.current += 1;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    // Fast tab switches used to leave a stale "Remove N columns?" dialog open.
    confirm.cancel?.();
  }, [examId, view, saveTimerRef, confirm]);

  const saveFields = useCallback(async () => {
    if (fieldsSaveLockRef.current) return;
    const gen = saveGenRef.current;
    const saveView = viewRef.current;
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
        // Tab switched (or another snapshot applied) while the dialog was open.
        if (gen !== saveGenRef.current || viewRef.current !== saveView) {
          return;
        }
        if (!ok) {
          setFields(serverFieldsRef.current);
          fieldsRef.current = serverFieldsRef.current;
          return;
        }
      } finally {
        fieldsSaveLockRef.current = false;
      }
    }
    if (gen !== saveGenRef.current || viewRef.current !== saveView) return;
    fieldsSaveLockRef.current = true;
    try {
      setMessage(removed.length ? `Saving — removing ${removed.length} columns…` : 'Saving fields…');
      const snap = await saveExamTableConfig(examId, {
        fields: next,
        confirmDrops: removed.length > 0,
        view: saveView,
      });
      if (gen !== saveGenRef.current || viewRef.current !== saveView) return;
      serverFieldsRef.current = snap.fields;
      fieldsRef.current = snap.fields;
      setMessage(`${viewTitle} fields saved`);
      await loadRows();
    } catch (err) {
      if (gen !== saveGenRef.current || viewRef.current !== saveView) return;
      setMessage(apiErrorMessage(err, 'Could not save the table columns'));
      try {
        applySnapshot(await getExamTable(examId, saveView));
      } catch {
        /* keep local state */
      }
    } finally {
      fieldsSaveLockRef.current = false;
    }
  }, [examId, viewTitle, applySnapshot, loadRows, confirm, fieldsRef, serverFieldsRef, setFields, setMessage]);

  const handleFieldsChange = useCallback(
    (nextFields) => {
      // Ignore builder / ensure-focus writes while this route view is still settling.
      if (appliedView != null && appliedView !== viewRef.current) return;
      setFields(nextFields);
      fieldsRef.current = nextFields;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      const gen = saveGenRef.current;
      const forView = viewRef.current;
      saveTimerRef.current = setTimeout(() => {
        if (gen !== saveGenRef.current || viewRef.current !== forView) return;
        saveFields();
      }, 700);
    },
    [saveFields, saveTimerRef, fieldsRef, setFields, appliedView],
  );

  useEffect(() => {
    if (!isAdmin || !uniqueImportActive || !fields.length) return;
    // Wait until this tab's snapshot is painted — otherwise Unique-import ensure
    // runs on the previous tab's columns and schedules a false "Remove columns" save.
    if (appliedView !== view) return;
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
    appliedView,
    view,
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

  /**
   * Date-shifts template can remain in features while the generated count columns
   * (Max All Day / date · OP S1…) were dropped from fields — remesh once for admins.
   */
  useEffect(() => {
    if (!isAdmin) return;
    if (String(view || '') !== DEFAULT_EXAM_VIEW) return;
    if (appliedView !== view) return;
    if (!fields.length) return;
    const cfg = normalizeDateShiftsConfig(featuresRef.current?.dateShifts);
    if (!hasDateShiftTemplate(cfg) || !(cfg.dates || []).length) return;
    if ((fields || []).some(isDateShiftField)) return;
    const remeshKey = `${examId}::${view}::dateshift-remesh`;
    if (dateShiftRemeshKeyRef.current === remeshKey) return;
    dateShiftRemeshKeyRef.current = remeshKey;
    void handleApplyDateShifts(cfg);
  }, [
    isAdmin,
    examId,
    view,
    appliedView,
    fields,
    featuresRef,
    handleApplyDateShifts,
  ]);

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
      const prev = lastSavedFeaturesRef.current;
      const prevJson = JSON.stringify(prev);
      const nextJson = JSON.stringify(next);
      if (prevJson === nextJson) {
        setFeaturesDirty(false);
        return;
      }
      // Column prune can drop dead quick-filter keys after load — treat as baseline, not a publish.
      if (isQuickFilterKeyPruneOnly(prev, next)) {
        lastSavedFeaturesRef.current = next;
        setFeaturesDirty(false);
        return;
      }
      setFeaturesDirty(true);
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