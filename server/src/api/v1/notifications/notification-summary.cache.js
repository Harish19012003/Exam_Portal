/**
 * Per-user inbox summary cache. The bell only needs these counts on page load.
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';

const scopeFor = (userId) => `_notif_summary_${String(userId)}`;

const SUMMARY_TTL = {
  softTtlMs: 30_000,
  hardTtlMs: 5 * 60_000,
  l1TtlMs: 15_000,
  jitterMs: 5_000,
};

export const invalidateNotificationSummary = async (userId) => {
  try {
    await bumpGeneration(scopeFor(userId));
  } catch (error) {
    logger.debug('[cache] notification summary invalidate failed', { errMessage: error?.message });
  }
};

export const cachedNotificationSummary = async (userId, loader) => {
  const scope = scopeFor(userId);
  const gen = await getGeneration(scope);
  return getOrSet(cacheKey('notifications', 'summary-v2', String(userId), gen), loader, SUMMARY_TTL);
};
