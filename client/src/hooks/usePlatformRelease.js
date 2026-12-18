import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../api/queryKeys';
import {
  PLATFORM_RELEASE_DEFAULTS,
  fetchPlatformRelease,
} from '../api/platformReleaseApi';

/**
 * Deploy stage + version + What’s new notes.
 * Public endpoint — safe before/after login; falls back to shared RELEASE_* locally.
 */
export const usePlatformRelease = (options = {}) => {
  const query = useQuery({
    queryKey: queryKeys.platformRelease,
    queryFn: fetchPlatformRelease,
    staleTime: 10 * 60 * 1000,
    ...options,
  });
  return {
    ...query,
    release: query.data || PLATFORM_RELEASE_DEFAULTS,
  };
};
