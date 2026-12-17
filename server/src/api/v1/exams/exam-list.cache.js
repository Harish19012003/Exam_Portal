/**
 * Redis/L1 cache for GET /exams list (Switch exam + Exams page).
 * Stores the pre-ACL payload; controller still applies rowVisible / stripHidden.
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';

const LIST_SCOPE = '_exams_list_';

export const invalidateExamsListCache = async () => {
  try {
    await bumpGeneration(LIST_SCOPE);
  } catch (error) {
    logger.debug('[cache] exams list invalidate failed', { errMessage: error?.message });
  }
};

/** Cache-aware list loader. Miss still runs Mongo; hit skips findAll. */
export const cachedListExams = async (loader) => {
  const gen = await getGeneration(LIST_SCOPE);
  const key = cacheKey('exams', 'list', gen);
  return getOrSet(key, loader);
};
