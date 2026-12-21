import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { queryKeys } from '../../api/queryKeys';
import { getExam } from './examApi';
import { apiErrorMessage, getExamTable } from './examTableApi';
import { listExamPresets } from './examPresetApi';
import { tableFeaturesFor } from './examExploreFeatures';
import { useResetOnKeyChange } from '../../hooks/useUrlListState';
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

function readViewCache(viewCacheRef, queryClient, examId, view) {
  const cacheKey = `${examId}::${view}`;
  const memoryHit = viewCacheRef.current.get(cacheKey);
  const queryHit = queryClient.getQueryData(queryKeys.exams.table(examId, view));
  return memoryHit?.snap || queryHit || null;
}

/**
 * Exam / table load, route resets, theme sync, and related bootstrap effects for ExamExplorePage.
 * Visited tabs restore from an in-memory + React Query cache without a loading flash.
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
  /** Per-exam visited tab snapshots — instant restore on tab switch. */
  const viewCacheRef = useRef(new Map());
  /** After first default, empty examDayDateFilterId means Show All (do not re-coerce). */
  const examDayDateFilterReadyRef = useRef(false);
  /** True once the unique-import focus-date picker has had options for this view. */
  const focusDateReadyRef = useRef(false);
  /** Route view whose snapshot is currently painted — gates empty “Load preset” UI. */
  const [appliedView, setAppliedView] = useState(null);

  fieldsRef.current = fields;

  const applySnapshot = useCallback(
    (snap, { forView = view, cache = true } = {}) => {
      const nextFields = Array.isArray(snap?.fields) ? snap.fields : [];
      const nextFeatures = tableFeaturesFor(snap?.features);
      const nextTableInfo = snap?.exists ? snap.table : null;
      // Keep refs in lockstep with the painted view — stale fieldsRef vs serverFieldsRef
      // was scheduling “Remove N columns?” confirms during fast tab switches.
      serverFieldsRef.current = nextFields;
      fieldsRef.current = nextFields;
      if (snap) queryClient.setQueryData(queryKeys.exams.table(examId, forView), snap);
      setTableInfo(nextTableInfo);
      setFields(nextFields);
      setFeatures(nextFeatures);
      featuresRef.current = nextFeatures;
      lastSavedFeaturesRef.current = nextFeatures;
      setFeaturesDirty(false);
      setAppliedView(forView);
      hydrateFeatureStores(nextFeatures);
      if (cache && snap) {
        viewCacheRef.current.set(`${examId}::${forView}`, {
          snap,
          fields: nextFields,
          features: nextFeatures,
          tableInfo: nextTableInfo,
        });
      }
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

  useResetOnKeyChange(`${examId}::${layoutTableId}`, () => {
    setUserPageSize(null);
  });

  useEffect(() => {
    if (resolvedRowsPageSize == null) return;
    setRowsPageSize((prev) => (prev === resolvedRowsPageSize ? prev : resolvedRowsPageSize));
  }, [resolvedRowsPageSize, setRowsPageSize]);

  useResetOnKeyChange(examId, () => {
    setRowsPage(1);
    setRowsFilters({});
    setRowsSearchInput('');
    setRowsSearch('');
    setFocusDateId('');
    focusDateReadyRef.current = false;
    examDayDateFilterReadyRef.current = false;
    setExamDayDateFilterId('');
    setColumnOrderOverride(null);
    // New exam — drop other exams' tab cache.
    viewCacheRef.current.clear();
  });

  useResetOnKeyChange(view, () => {
    setRowsPage(1);
    examDayDateFilterReadyRef.current = false;
    setExamDayDateFilterId('');
    focusDateReadyRef.current = false;
  });

  useResetOnKeyChange(uniqueImportActive ? uniqueRowKeysSig : '', () => {
    setRowsPage(1);
  });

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
      // Options are not loaded yet on refresh — keep the URL value until the picker was available.
      if (!focusDateReadyRef.current) return;
      focusDateReadyRef.current = false;
      if (focusDateId) setFocusDateId('');
      return;
    }
    focusDateReadyRef.current = true;
    const stillValid = focusDateOptions.some((o) => o.value === focusDateId);
    if (!stillValid) setFocusDateId(focusDateOptions[0].value);
  }, [canFocusExamDate, focusDateOptions, focusDateId, setFocusDateId]);

  useEffect(() => {
    if (!canFilterExamDayDate) {
      if (!examDayDateFilterReadyRef.current) return;
      examDayDateFilterReadyRef.current = false;
      if (examDayDateFilterId) setExamDayDateFilterId('');
      return;
    }
    // First ready: keep a valid date from the URL, otherwise Show All so centers with activity
    // on any date appear (first date alone looks blank when that day is all zeros).
    if (!examDayDateFilterReadyRef.current) {
      examDayDateFilterReadyRef.current = true;
      const fromUrlValid =
        examDayDateFilterId !== '' && focusDateOptions.some((o) => o.value === examDayDateFilterId);
      if (examDayDateFilterId !== '' && !fromUrlValid) setExamDayDateFilterId('');
      return;
    }
    // Empty = Show All — keep it. Only coerce unknown non-empty ids.
    if (examDayDateFilterId === '') return;
    const stillValid = focusDateOptions.some((o) => o.value === examDayDateFilterId);
    if (!stillValid) {
      setExamDayDateFilterId(String(focusDateOptions[0]?.value || ''));
    }
  }, [canFilterExamDayDate, focusDateOptions, examDayDateFilterId, setExamDayDateFilterId]);

  // Restore portal Feature Builder stores only when leaving this exam (or Explore).
  useEffect(() => {
    const portalSnapshot = snapshotFeatureStores();
    return () => restoreFeatureStores(portalSnapshot);
  }, [examId]);

  // Restore cached tabs before paint so "Load preset" never flashes on revisit.
  useLayoutEffect(() => {
    featuresSyncReadyRef.current = false;
    // Drop any debounced field-save from the previous tab before refs swap.
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setTableError('');
    const cachedSnap = readViewCache(viewCacheRef, queryClient, examId, view);
    if (cachedSnap) {
      applySnapshot(cachedSnap, { forView: view, cache: true });
      setStatus('ready');
    } else {
      // Keep prior tableInfo/fields until fetch finishes; mark view unsettled.
      setAppliedView(null);
      setStatus('loading');
    }
  }, [examId, view, applySnapshot, queryClient, setStatus, setTableError]);

  useEffect(() => {
    let cancelled = false;
    const cacheKey = `${examId}::${view}`;
    const cachedSnap = readViewCache(viewCacheRef, queryClient, examId, view);
    const hasVisitedCache = Boolean(cachedSnap);

    if (hasVisitedCache) {
      window.setTimeout(() => {
        if (cancelled) return;
        lastSavedFeaturesRef.current = featuresRef.current;
        setFeaturesDirty(false);
        featuresSyncReadyRef.current = true;
      }, 150);
    }

    (async () => {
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
      // Only re-apply when missing cache or server payload changed.
      // Never apply a null snap over a warm cache — that flashed the "Load preset" empty state.
      const prevSig = cachedSnap ? JSON.stringify(cachedSnap) : '';
      const nextSig = snap ? JSON.stringify(snap) : '';
      if (snap) {
        if (!hasVisitedCache || prevSig !== nextSig) {
          applySnapshot(snap, { forView: view, cache: true });
        } else {
          viewCacheRef.current.set(cacheKey, {
            snap,
            fields: Array.isArray(snap.fields) ? snap.fields : [],
            features: tableFeaturesFor(snap.features),
            tableInfo: snap.exists ? snap.table : null,
          });
          setAppliedView(view);
        }
      } else if (!hasVisitedCache) {
        applySnapshot(null, { forView: view, cache: false });
      }
      setPresets(
        presetsResult.ok && Array.isArray(presetsResult.data) ? presetsResult.data : [],
      );

      if (cancelled) return;
      setStatus('ready');
      window.setTimeout(() => {
        if (cancelled) return;
        lastSavedFeaturesRef.current = featuresRef.current;
        setFeaturesDirty(false);
        featuresSyncReadyRef.current = true;
      }, hasVisitedCache ? 150 : 1200);
    })();

    return () => {
      cancelled = true;
      featuresSyncReadyRef.current = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [examId, view, applySnapshot, queryClient, setExam, setStatus, setTableError, setPresets, setFeaturesDirty, featuresRef]);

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
    appliedView,
    serverFieldsRef,
    fieldsRef,
    lastSavedFeaturesRef,
    featuresSyncReadyRef,
    saveTimerRef,
  };
}
