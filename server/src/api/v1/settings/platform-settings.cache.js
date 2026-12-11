/**
 * Redis/L1 cache for GET /settings/platform (and public branding subset).
 * One global key — portal name, logo, maintenance banner, etc.
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';

export const PLATFORM_SETTINGS_SCOPE = '_platform_settings_';

export const invalidatePlatformSettingsCache = async () => {
  try {
    await bumpGeneration(PLATFORM_SETTINGS_SCOPE);
  } catch (error) {
    logger.debug('[cache] platform settings invalidate failed', { errMessage: error?.message });
  }
};

export const cachedPlatformSettings = async (loader) => {
  const gen = await getGeneration(PLATFORM_SETTINGS_SCOPE);
  const key = cacheKey('settings', 'platform', gen);
  return getOrSet(key, loader);
};
