/**
 * Redis/L1 cache for GET /users (User Management table).
 * The list is thousands of rows; a cache hit skips Mongo findAll + JSON rebuild.
 * last_active_at-only writes leave this cache alone so login traffic does not thrash it.
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';
import { invalidateUserTagsCache } from './user-meta.cache.js';

const LIST_SCOPE = '_users_list_';

/** Full list can exceed the default 1.5 MB cache cap. */
const USERS_LIST_CACHE_TTL = {
  softTtlMs: 60_000,
  hardTtlMs: 10 * 60_000,
  l1TtlMs: 30_000,
  jitterMs: 10_000,
  maxValueBytes: 8_000_000,
};

export const getUsersListGeneration = () => getGeneration(LIST_SCOPE);

export const invalidateUsersListCache = async () => {
  try {
    await bumpGeneration(LIST_SCOPE);
  } catch (error) {
    logger.debug('[cache] users list invalidate failed', { errMessage: error?.message });
  }
  // Tag counts are derived from user membership, so keep the tags list in step.
  await invalidateUserTagsCache();
};

export const cachedListUsers = async (loader) => {
  const gen = await getGeneration(LIST_SCOPE);
  const key = cacheKey('users', 'list', gen);
  return getOrSet(key, loader, USERS_LIST_CACHE_TTL);
};
