/**
 * Redis/L1 cache for GET /users/tags and GET /users/groups.
 * Both lists are small, but tags still aggregate user counts on every request.
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';

const TAGS_SCOPE = '_user_tags_';
const GROUPS_SCOPE = '_user_groups_';

const META_TTL = {
  softTtlMs: 60_000,
  hardTtlMs: 10 * 60_000,
  l1TtlMs: 30_000,
  jitterMs: 10_000,
};

const bump = async (scope, label) => {
  try {
    await bumpGeneration(scope);
  } catch (error) {
    logger.debug(`[cache] ${label} invalidate failed`, { errMessage: error?.message });
  }
};

export const getUserTagsGeneration = () => getGeneration(TAGS_SCOPE);
export const getUserGroupsGeneration = () => getGeneration(GROUPS_SCOPE);

export const invalidateUserTagsCache = () => bump(TAGS_SCOPE, 'user tags');
export const invalidateUserGroupsCache = () => bump(GROUPS_SCOPE, 'user groups');

export const cachedListTags = async (loader) => {
  const gen = await getUserTagsGeneration();
  return getOrSet(cacheKey('users', 'tags', gen), loader, META_TTL);
};

export const cachedListGroups = async (loader) => {
  const gen = await getUserGroupsGeneration();
  return getOrSet(cacheKey('users', 'groups', gen), loader, META_TTL);
};
