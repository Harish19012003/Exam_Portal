import { useCallback, useEffect, useRef } from 'react';
import { DEFAULT_EXAM_VIEW, EXAM_DAY_VIEW, isExamDayView } from '@exam-view/shared';
import { queryKeys } from '../../api/queryKeys';
import { getExam } from './examApi';
import { apiErrorMessage, getExamTable, listExamRows } from './examTableApi';
import { listExamPresets } from './examPresetApi';
import { tableFeaturesFor } from './examExploreFeatures';
import { DEFAULT_EXAM_TABLE_FEATURES } from './examTableConfig';
import {
  hydrateFeatureStores,
  restoreFeatureStores,
  snapshotFeatureStores,
} from './examTableHelpers';

const settled = (promise) =>
  promise.then(
    (data) => ({ ok: true, data }),
    (err) => ({ ok: false, err }),
  );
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
      // Fetch exam + table + presets together — sequential awaits were stacking seconds.
      const [examResult, tableResult, presetsResult] = await Promise.all([
        settled(
          queryClient.fetchQuery({
            queryKey: queryKeys.exams.detail(examId),
            queryFn: () => getExam(examId),
          }),
        ),
        settled(
          queryClient.fetchQuery({
            queryKey: queryKeys.exams.table(examId, view),
            queryFn: () => getExamTable(examId, view),
          }),
        ),
        settled(
          queryClient.fetchQuery({
            queryKey: queryKeys.exams.presets(),
            queryFn: listExamPresets,
          }),
        ),
      ]);
      if (cancelled) return;

      if (!examResult.ok) {
        const err = examResult.err;
        setStatus(err?.response?.status === 404 ? 'missing' : 'error');
        return;
      }

      const snap = tableResult.ok ? tableResult.data : null;
      if (!tableResult.ok) {
        setTableError(apiErrorMessage(tableResult.err, 'Could not load the exam table'));
      }

      setExam(examResult.data);
      applySnapshot(snap);
      setPresets(
        presetsResult.ok && Array.isArray(presetsResult.data) ? presetsResult.data : [],
      );

      // Warm the first rows page while React paints — overlaps with status → ready.
      if (snap?.exists) {
        const examDay = isExamDayView(view);
        const rowsView = examDay ? DEFAULT_EXAM_VIEW : view || DEFAULT_EXAM_VIEW;
        const slimForView = examDay ? EXAM_DAY_VIEW : view || DEFAULT_EXAM_VIEW;
        const limit =
          Number(snap?.features?.defaultPageSize) ||
          Number(DEFAULT_EXAM_TABLE_FEATURES.defaultPageSize) ||
          20;
        void queryClient.prefetchQuery({
          queryKey: queryKeys.exams.rows(
            examId,
            1,
            limit,
            '',
            '',
            false,
            rowsView,
            slimForView,
          ),
          queryFn: () =>
            listExamRows(examId, {
              page: 1,
              limit,
              view: rowsView,
              slimForView,
            }),
        });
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