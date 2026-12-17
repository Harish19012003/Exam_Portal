/**
 * Redis/L1 cache for GET /exam-presets — one global key (shared field presets).
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';

export const EXAM_PRESETS_SCOPE = '_exam_presets_';

export const invalidateExamPresetsCache = async () => {
  try {
    await bumpGeneration(EXAM_PRESETS_SCOPE);
  } catch (error) {
    logger.debug('[cache] exam-presets invalidate failed', { errMessage: error?.message });
  }
};

export const cachedExamPresets = async (loader) => {
  const gen = await getGeneration(EXAM_PRESETS_SCOPE);
  const key = cacheKey('settings', 'exam_presets', gen);
  return getOrSet(key, loader);
};
