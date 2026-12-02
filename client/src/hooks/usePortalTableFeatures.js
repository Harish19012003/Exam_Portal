import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_EXAM_TABLE_FEATURES } from '../pages/exams/examTableConfig';
import {
  hydrateFeatureStores,
  normalizeFeaturesDraft,
} from '../pages/exams/examTableHelpers';

/** What the portal always forces for a field-driven table (same as the Exams table). */
export const withPortalFeatureLocks = (features) => ({
  ...DEFAULT_EXAM_TABLE_FEATURES,
  ...features,
  enableAddColumn: false,
  enableSubRows: false,
});

/**
 * Portal-published Feature Builder state per field-driven table
 * (Exams, Vendors, Consignees, ...). Toggles preview live; `save` persists for everyone.
 *
 * `persist(features)` must save to the API and throw on failure.
 * Call `hydrate(savedFeatures)` once the table's config has loaded.
 *
 * Intentionally does not snapshot/restore global feature stores on unmount —
 * restoring leaked the previous sidebar table's chrome/filters onto the next one.
 */
export const usePortalTableFeatures = ({ canConfigure, persist }) => {
  const [features, setFeatures] = useState(() => ({ ...DEFAULT_EXAM_TABLE_FEATURES }));
  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const featuresRef = useRef(features);
  const lastSavedRef = useRef(null);
  const syncReadyRef = useRef(false);

  useEffect(() => () => {
    syncReadyRef.current = false;
  }, []);

  const hydrate = useCallback((saved) => {
    // Same shape Feature Builder / echo use — avoids a false dirty bar after hydrate.
    const next = withPortalFeatureLocks(normalizeFeaturesDraft(saved || {}));
    setFeatures(next);
    featuresRef.current = next;
    lastSavedRef.current = next;
    setDirty(false);
    hydrateFeatureStores(next);
    setReady(true);
    // Ignore the table echoing its own hydrated state back as "edits".
    syncReadyRef.current = false;
    window.setTimeout(() => {
      syncReadyRef.current = true;
    }, 1200);
  }, []);

  const onChange = useCallback(
    (draft) => {
      if (!canConfigure || !ready) return;
      const next = withPortalFeatureLocks(normalizeFeaturesDraft(draft));
      setFeatures(next);
      featuresRef.current = next;
      if (!syncReadyRef.current) {
        lastSavedRef.current = next;
        setDirty(false);
        return;
      }
      const saved = lastSavedRef.current;
      setDirty(!saved || JSON.stringify(next) !== JSON.stringify(saved));
    },
    [canConfigure, ready]
  );

  const save = useCallback(
    async (draft) => {
      if (!canConfigure || !ready) return false;
      const next = withPortalFeatureLocks(normalizeFeaturesDraft(draft || featuresRef.current));
      setFeatures(next);
      featuresRef.current = next;
      setSaving(true);
      try {
        await persist(next);
        lastSavedRef.current = next;
        setDirty(false);
        return true;
      } catch {
        setDirty(true);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [canConfigure, ready, persist]
  );

  return { features, ready, dirty, saving, hydrate, onChange, save };
};
