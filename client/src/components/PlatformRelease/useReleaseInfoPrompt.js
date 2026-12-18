import { useCallback, useEffect, useState } from 'react';
import { usePlatformRelease } from '../../hooks/usePlatformRelease';
import { hasSeenRelease, markReleaseSeen } from './releaseStorage';

/**
 * Owns the release modal open state: auto-prompt once per stage+version,
 * and manual open from the chip / footer.
 */
export const useReleaseInfoPrompt = () => {
  const { release, isSuccess } = usePlatformRelease();
  const [open, setOpen] = useState(false);
  const [autoPrompt, setAutoPrompt] = useState(false);

  useEffect(() => {
    if (!isSuccess || !release?.version) return;
    // Production: only nudge when What’s new exists and version is new.
    const shouldAuto =
      release.is_non_production ||
      (Array.isArray(release.notes?.highlights) && release.notes.highlights.length > 0);
    if (!shouldAuto) return;
    if (hasSeenRelease(release.stage, release.version)) return;
    setAutoPrompt(true);
    setOpen(true);
  }, [isSuccess, release]);

  const openReleaseInfo = useCallback(() => {
    setAutoPrompt(false);
    setOpen(true);
  }, []);

  const closeReleaseInfo = useCallback(() => {
    if (release?.version) {
      markReleaseSeen(release.stage, release.version);
    }
    setOpen(false);
    setAutoPrompt(false);
  }, [release]);

  return {
    release,
    releaseOpen: open,
    releaseAutoPrompt: autoPrompt,
    openReleaseInfo,
    closeReleaseInfo,
  };
};
