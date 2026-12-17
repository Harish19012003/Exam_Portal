/**
 * Redis/L1 cache for the slim user row used by POST /auth/refresh.
 * Avoids a Mongo round-trip on every page load / visibility refresh.
 * Never stores password_hash.
 */
import { logger } from '../../../core/logger.js';
import {
  peekCache,
  putCache,
  getGeneration,
  bumpGeneration,
  bypassCache,
  cacheKey,
} from '../../../core/cache/index.js';

const authUserKey = async (userId) => {
  const id = String(userId);
  const gen = await getGeneration(`_auth_user_${id}`);
  return cacheKey('auth', 'user', id, gen);
};

export const invalidateAuthUserCache = async (userId) => {
  const id = String(userId);
  try {
    await bumpGeneration(`_auth_user_${id}`);
  } catch (error) {
    logger.debug('[cache] auth user invalidate failed', { userId: id, errMessage: error?.message });
  }
};

/** @returns {object|null} cached safe user, or null on miss */
export const peekAuthUser = async (userId) => {
  try {
    return await peekCache(await authUserKey(userId));
  } catch (error) {
    logger.debug('[cache] auth user peek failed', { errMessage: error?.message });
    return null;
  }
};

export const putAuthUser = async (userId, safeUser) => {
  if (!safeUser || typeof safeUser !== 'object') {
    bypassCache();
    return;
  }
  try {
    // Soft TTL short enough that deactivations land within a minute even if invalidate is missed.
    await putCache(await authUserKey(userId), safeUser, {
      softTtlMs: 60_000,
      hardTtlMs: 300_000,
      jitterMs: 15_000,
    });
  } catch (error) {
    logger.debug('[cache] auth user put failed', { errMessage: error?.message });
  }
};
