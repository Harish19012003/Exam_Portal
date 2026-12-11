/**
 * Redis/L1 cache for shared exam-table-config (schedule roles + default schema).
 * Used by Explore cache gate and GET /settings/exam-table-config.
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';

export const EXAM_TABLE_CONFIG_SCOPE = '_exam_table_config_';

export const invalidateExamTableConfigCache = async () => {
  try {
    await bumpGeneration(EXAM_TABLE_CONFIG_SCOPE);
  } catch (error) {
    logger.debug('[cache] exam-table-config invalidate failed', { errMessage: error?.message });
  }
};

export const cachedExamTableConfig = async (loader) => {
  const gen = await getGeneration(EXAM_TABLE_CONFIG_SCOPE);
  const key = cacheKey('settings', 'exam_table_config', gen);
  return getOrSet(key, loader);
};
