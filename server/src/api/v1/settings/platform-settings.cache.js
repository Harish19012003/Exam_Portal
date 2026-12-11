/**
 * Redis/L1 cache for GET /settings/platform (and public branding subset).
 * One global key — portal name, logo, maintenance banner, etc.
 * Rarely changes; save still invalidates immediately via generation bump.
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';

export const PLATFORM_SETTINGS_SCOPE = '_platform_settings_';

/** Long TTL — branding/platform are stable; Redis stays source of L2 truth. */
const PLATFORM_CACHE_TTL = {
  softTtlMs: 60 * 60 * 1000, // 1h soft (SWR)
  hardTtlMs: 24 * 60 * 60 * 1000, // 24h Redis hard
  l1TtlMs: 15 * 60 * 1000, // 15m in-process (avoids remote Redis RTT)
  jitterMs: 5 * 60 * 1000,
};

export const invalidatePlatformSettingsCache = async () => {
  try {
    await bumpGeneration(PLATFORM_SETTINGS_SCOPE);
  } catch (error) {
    logger.debug('[cache] platform settings invalidate failed', { errMessage: error?.message });
  }
};

export const cachedPlatformSettings = async (loader) => {
  const gen = await getGeneration(PLATFORM_SETTINGS_SCOPE, { l1TtlMs: PLATFORM_CACHE_TTL.l1TtlMs });
  const key = cacheKey('settings', 'platform', gen);
  return getOrSet(key, loader, PLATFORM_CACHE_TTL);
};
