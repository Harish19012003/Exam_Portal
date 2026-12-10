import { useCallback, useEffect, useRef } from 'react';
import { queryKeys } from '../../api/queryKeys';
import { getExam } from './examApi';
import { apiErrorMessage, getExamTable } from './examTableApi';
import { listExamPresets } from './examPresetApi';
import { tableFeaturesFor } from './examExploreFeatures';
import {
  hydrateFeatureStores,
  restoreFeatureStores,
  snapshotFeatureStores,
} from './examTableHelpers';
/**
 * Exam / table load, route resets, theme sync, and related bootstrap effects for ExamExplorePage.
 */
export function useExamExploreBootstrap({
  examId,
  view,
  label,
  queryClient,
  setBreadcrumbTail,
  setExam,
  setStatus,
  setTableError,
  setTableInfo,
  fields,
  setFields,
  setFeatures,
  setFeaturesDirty,
  setPresets,
  setMessage,
  message,
  rowsSearchInput,
  setIsDarkMode,
  setUserPageSize,
  setRowsPageSize,
  resolvedRowsPageSize,
  setRowsPage,
  setRowsFilters,
  setRowsSearchInput,
  setRowsSearch,
  setFocusDateId,
  setExamDayDateFilterId,
  setColumnOrderOverride,
  uniqueImportActive,
  uniqueRowKeysSig,
  canFocusExamDate,
  focusDateOptions,
  focusDateId,
  canFilterExamDayDate,
  examDayDateFilterId,
  layoutTableId,
  viewTitle,
  invalidateRows,
  featuresRef,
}) {
  const serverFieldsRef = useRef([]);
  const fieldsRef = useRef([]);
  const lastSavedFeaturesRef = useRef(null);
  const featuresSyncReadyRef = useRef(false);
  const saveTimerRef = useRef(null);

  fieldsRef.current = fields;

  const applySnapshot = useCallback(
    (snap) => {
      const nextFields = Array.isArray(snap?.fields) ? snap.fields : [];
      const nextFeatures = tableFeaturesFor(snap?.features);
      serverFieldsRef.current = nextFields;
      if (snap) queryClient.setQueryData(queryKeys.exams.table(examId, view), snap);
      setTableInfo(snap?.exists ? snap.table : null);
      setFields(nextFields);
      setFeatures(nextFeatures);
      featuresRef.current = nextFeatures;
      lastSavedFeaturesRef.current = nextFeatures;
      setFeaturesDirty(false);
      hydrateFeatureStores(nextFeatures);
    },
    [queryClient, examId, view, setTableInfo, setFields, setFeatures, setFeaturesDirty, featuresRef],
  );

  const loadRows = useCallback(async () => {
    try {
      await invalidateRows(examId);
    } catch (err) {
      setMessage(apiErrorMessage(err, `Could not load ${viewTitle.toLowerCase()}`));
    }
  }, [examId, invalidateRows, viewTitle, setMessage]);

  useEffect(() => {
    setUserPageSize(null);
  }, [examId, layoutTableId, setUserPageSize]);

  useEffect(() => {
    if (resolvedRowsPageSize == null) return;
    setRowsPageSize((prev) => (prev === resolvedRowsPageSize ? prev : resolvedRowsPageSize));
  }, [resolvedRowsPageSize, setRowsPageSize]);

  useEffect(() => {
    setRowsPage(1);
    setRowsFilters({});
    setRowsSearchInput('');
    setRowsSearch('');
    setFocusDateId('');
    setExamDayDateFilterId('');
    setColumnOrderOverride(null);
  }, [examId, setRowsPage, setRowsFilters, setRowsSearchInput, setRowsSearch, setFocusDateId, setExamDayDateFilterId, setColumnOrderOverride]);

  useEffect(() => {
    setRowsPage(1);
    setExamDayDateFilterId('');
  }, [view, setRowsPage, setExamDayDateFilterId]);

  useEffect(() => {
    if (uniqueImportActive) setRowsPage(1);
  }, [uniqueImportActive, uniqueRowKeysSig, setRowsPage]);

  useEffect(() => {
    const t = setTimeout(() => {
      const next = String(rowsSearchInput ?? '').trim();
      setRowsSearch((prev) => {
        if (prev === next) return prev;
        setRowsPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [rowsSearchInput, setRowsSearch, setRowsPage]);

  useEffect(() => {
    if (!canFocusExamDate) {
      if (focusDateId) setFocusDateId('');
      return;
    }
    const stillValid = focusDateOptions.some((o) => o.value === focusDateId);
    if (!stillValid) setFocusDateId(focusDateOptions[0].value);
  }, [canFocusExamDate, focusDateOptions, focusDateId, setFocusDateId]);

  useEffect(() => {
    if (!canFilterExamDayDate) {
      if (examDayDateFilterId) setExamDayDateFilterId('');
      return;
    }
    const stillValid = focusDateOptions.some((o) => o.value === examDayDateFilterId);
    if (!stillValid) {
      setExamDayDateFilterId(String(focusDateOptions[0]?.value || ''));
    }
  }, [canFilterExamDayDate, focusDateOptions, examDayDateFilterId, setExamDayDateFilterId]);

  useEffect(() => {
    let cancelled = false;
    const snapshot = snapshotFeatureStores();
    featuresSyncReadyRef.current = false;
    setStatus('loading');
    setTableError('');

    (async () => {
      let examData;
      try {
        examData = await queryClient.fetchQuery({
          queryKey: queryKeys.exams.detail(examId),
          queryFn: () => getExam(examId),
        });
      } catch (err) {
        if (!cancelled) setStatus(err?.response?.status === 404 ? 'missing' : 'error');
        return;
      }
      let snap = null;
      try {
        snap = await queryClient.fetchQuery({
          queryKey: queryKeys.exams.table(examId, view),
          queryFn: () => getExamTable(examId, view),
        });
      } catch (err) {
        if (!cancelled) setTableError(apiErrorMessage(err, 'Could not load the exam table'));
      }
      if (cancelled) return;
      setExam(examData);
      applySnapshot(snap);
      // Presets before ready so matched service presets can auto-apply without a Load-preset flash.
      try {
        const list = await queryClient.fetchQuery({
          queryKey: queryKeys.exams.presets(),
          queryFn: listExamPresets,
        });
        if (!cancelled) setPresets(Array.isArray(list) ? list : []);
      } catch {
        if (!cancelled) setPresets([]);
      }
      if (cancelled) return;
      setStatus('ready');
      window.setTimeout(() => {
        if (!cancelled) featuresSyncReadyRef.current = true;
      }, 1200);
    })();

    return () => {
      cancelled = true;
      featuresSyncReadyRef.current = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      restoreFeatureStores(snapshot);
    };
  }, [examId, view, applySnapshot, queryClient, setExam, setStatus, setTableError, setPresets]);

  useEffect(() => {
    if (label) setBreadcrumbTail?.(label, examId);
  }, [label, examId, setBreadcrumbTail]);

  useEffect(() => {
    const syncTheme = () => {
      const root = document.documentElement;
      setIsDarkMode(root.getAttribute('data-theme') === 'dark' || root.classList.contains('dark'));
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    return () => observer.disconnect();
  }, [setIsDarkMode]);

  useEffect(() => {
    if (!message) return undefined;
    const t = setTimeout(() => setMessage(''), 4200);
    return () => clearTimeout(t);
  }, [message, setMessage]);

  return {
    applySnapshot,
    loadRows,
    serverFieldsRef,
    fieldsRef,
    lastSavedFeaturesRef,
    featuresSyncReadyRef,
    saveTimerRef,
  };
}