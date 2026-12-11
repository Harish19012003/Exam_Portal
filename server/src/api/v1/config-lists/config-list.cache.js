/**
 * Redis/L1 cache for GET /config-lists — one global key (shared dropdowns, not per exam).
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';

export const CONFIG_LISTS_SCOPE = '_config_lists_';

export const invalidateConfigListsCache = async () => {
  try {
    await bumpGeneration(CONFIG_LISTS_SCOPE);
  } catch (error) {
    logger.debug('[cache] config-lists invalidate failed', { errMessage: error?.message });
  }
};

export const cachedConfigLists = async (loader) => {
  const gen = await getGeneration(CONFIG_LISTS_SCOPE);
  const key = cacheKey('settings', 'config_lists', gen);
  return getOrSet(key, loader);
};
