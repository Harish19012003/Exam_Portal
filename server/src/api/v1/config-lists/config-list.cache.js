/**
 * Redis/L1 cache for GET /config-lists — one global key (shared dropdowns, not per exam).
 * Rarely changes; writes still invalidate immediately via generation bump.
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';

export const CONFIG_LISTS_SCOPE = '_config_lists_';

/** Long TTL — config lists are stable; Redis stays source of L2 truth. */
const CONFIG_LISTS_CACHE_TTL = {
  softTtlMs: 60 * 60 * 1000, // 1h soft (SWR)
  hardTtlMs: 24 * 60 * 60 * 1000, // 24h Redis hard
  l1TtlMs: 15 * 60 * 1000, // 15m in-process (avoids remote Redis RTT)
  jitterMs: 5 * 60 * 1000,
};

export const invalidateConfigListsCache = async () => {
  try {
    await bumpGeneration(CONFIG_LISTS_SCOPE);
  } catch (error) {
    logger.debug('[cache] config-lists invalidate failed', { errMessage: error?.message });
  }
};

export const cachedConfigLists = async (loader) => {
  const gen = await getGeneration(CONFIG_LISTS_SCOPE, { l1TtlMs: CONFIG_LISTS_CACHE_TTL.l1TtlMs });
  const key = cacheKey('settings', 'config_lists', gen);
  return getOrSet(key, loader, CONFIG_LISTS_CACHE_TTL);
};
