import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../api/queryKeys';
import {
  fetchTableLayout,
  saveOrgTableLayoutDefault,
  canSaveSharedTableLayout,
} from '../api/tableLayoutApi';

/**
 * Per-table layout prefs (Vendor ≠ Consignee ≠ … — each tableId is isolated).
 * Load = that table's org default. Save = publish for everyone on THIS table only.
 */
export function useTableLayoutPrefs(tableId, { enabled = true } = {}) {
  const queryClient = useQueryClient();
  const active = Boolean(enabled && tableId);
  const tableIdKey = active ? String(tableId) : '';
  const cachedBundle = active ? queryClient.getQueryData(queryKeys.tableLayout(tableIdKey)) : null;
  const [bundle, setBundleState] = useState(cachedBundle || null);
  /** Only true after layout for the current tableId has finished loading. */
  const [ready, setReady] = useState(() => Boolean(active && cachedBundle));
  const [loadedTableId, setLoadedTableId] = useState(() =>
    active && cachedBundle ? tableIdKey : null,
  );

  const setBundle = useCallback(
    (next) => {
      if (tableId && next) queryClient.setQueryData(queryKeys.tableLayout(tableId), next);
      setBundleState(next);
    },
    [queryClient, tableId],
  );
  const [epoch, setEpoch] = useState(0);
  const canSaveShared = useMemo(() => canSaveSharedTableLayout(), []);

  const reload = useCallback(
    async ({ force = true } = {}) => {
      if (!enabled || !tableId) {
        setBundle(null);
        setLoadedTableId(null);
        setReady(false);
        return null;
      }
      try {
        const next = await queryClient.fetchQuery({
          queryKey: queryKeys.tableLayout(tableId),
          queryFn: () => fetchTableLayout(tableId),
          staleTime: force ? 0 : undefined,
        });
        setBundle(next);
        setLoadedTableId(String(tableId));
        setReady(true);
        return next;
      } catch {
        const empty = {
          layout: null,
          source: 'none',
          hasUserOverride: false,
          hasOrgDefault: false,
          orgDefault: null,
        };
        setBundle(empty);
        setLoadedTableId(String(tableId));
        setReady(true);
        return null;
      }
    },
    [enabled, tableId, queryClient, setBundle],
  );

  useEffect(() => {
    let cancelled = false;
    if (!active) {
      setReady(false);
      setLoadedTableId(null);
      setBundleState(null);
      return undefined;
    }

    const id = String(tableId);
    const cached = queryClient.getQueryData(queryKeys.tableLayout(id));
    if (cached) {
      setBundleState(cached);
      setLoadedTableId(id);
      setReady(true);
      return undefined;
    }

    // Critical: do not leave ready=true from a previous disabled state (that caused
    // rows?limit=20 before saved layout pageSize=50 loaded).
    setReady(false);
    setLoadedTableId(null);
    (async () => {
      await reload({ force: false });
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [active, tableId, queryClient, reload]);

  /** Publish shared layout for everyone (admins). */
  const onLayoutPrefsChange = useCallback(
    async (prefs) => {
      if (!tableId || !canSaveShared) return null;
      const result = await saveOrgTableLayoutDefault(tableId, prefs);
      setBundle(result);
      setLoadedTableId(String(tableId));
      setEpoch((n) => n + 1);
      return result;
    },
    [tableId, canSaveShared, setBundle],
  );

  const onSaveLayoutAsDefault = useCallback(
    async (prefs) => {
      if (!tableId) return { ok: false, message: 'Missing table id' };
      if (!canSaveShared) return { ok: false, message: 'Only admins can save the shared layout' };
      try {
        const result = await saveOrgTableLayoutDefault(tableId, prefs);
        setBundle(result);
        setLoadedTableId(String(tableId));
        setEpoch((n) => n + 1);
        return { ok: true, message: 'Table layout saved for all users', result };
      } catch {
        return { ok: false, message: 'Could not save shared table layout' };
      }
    },
    [tableId, canSaveShared, setBundle],
  );

  // Sync RQ cache on the same render as a tab switch — don't wait for useEffect
  // (that one-frame ready=false was the skeleton flash on revisited tabs).
  const bundleForId =
    active && loadedTableId === tableIdKey && bundle
      ? bundle
      : cachedBundle || (active && loadedTableId === tableIdKey ? bundle : null);

  const layoutPrefs = useMemo(() => {
    const layout = bundleForId?.layout;
    const org = bundleForId?.orgDefault;
    if (!layout && !org) return null;
    if (!layout) return org;
    if (!org) return layout;
    // Prefer layout fields, but keep org pageSize when layout omitted it
    // (otherwise rows fetch at default 20, then again at layout 50).
    return {
      ...org,
      ...layout,
      pageSize: layout.pageSize ?? org.pageSize,
    };
  }, [bundleForId]);

  const layoutReady = Boolean(active && bundleForId);

  return {
    tableId,
    layoutReady,
    layoutPrefs,
    hasUserLayoutOverride: false,
    hasOrgDefault: Boolean(bundleForId?.hasOrgDefault || bundleForId?.orgDefault),
    layoutSource: bundleForId?.source || 'none',
    layoutEpoch: epoch,
    canSaveLayoutAsDefault: canSaveShared,
    // Only admins get Save / dirty bar — everyone else just sees the shared layout.
    onLayoutPrefsChange: canSaveShared ? onLayoutPrefsChange : undefined,
    onSaveLayoutAsDefault: canSaveShared ? onSaveLayoutAsDefault : undefined,
    onResetLayoutToDefault: undefined,
    reloadLayout: reload,
  };
}
