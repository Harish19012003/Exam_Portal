/**
 * Full Unique-import rollup cache (Op/Guard List).
 * One shared rolled list per exam/view/keys/aggs/focus — pages slice from it.
 * getOrSet already singleflights + Redis NX lock so 300–400 concurrent opens share one build.
 */
import {
  getOrSet,
  getGeneration,
  bypassCache,
  cacheKey,
  hashStable,
} from '../../../core/cache/index.js';
import { examAllowsTableCache } from './exam-table.cache.js';

/** Rolled lists can be multi‑MB; allow more than the default page payload cap. */
const ROLLUP_MAX_BYTES = 8_000_000;
const ROLLUP_LOCK_MS = 45_000;
const ROLLUP_SOFT_TTL_MS = 180_000;
const ROLLUP_HARD_TTL_MS = 900_000;

export const uniqueRollupCacheKey = async (examId, parts = {}) => {
  const gen = await getGeneration(examId);
  const view = String(parts.view || '');
  const slim = String(parts.slimFor || '') || '-';
  const focus = String(parts.focusDateId || '').trim() || '-';
  const hidden = parts.includeHidden ? '1' : '0';
  const shape = hashStable({
    keys: parts.uniqueKeys || [],
    aggs: parts.uniqueAggs || [],
  });
  return cacheKey('exam', 'unique-rollup', String(examId), gen, view, slim, shape, focus, hidden);
};

/**
 * Cache the full rolled Unique-import list. Caller pages/filters after.
 * Skips cache when the exam is outside the Explore schedule window.
 */
export const cachedUniqueRollup = async (examId, parts, loader, { examValues } = {}) => {
  const eligible = await examAllowsTableCache(examId, { values: examValues });
  if (!eligible) {
    bypassCache();
    return loader();
  }

  const key = await uniqueRollupCacheKey(examId, parts);
  return getOrSet(key, loader, {
    softTtlMs: ROLLUP_SOFT_TTL_MS,
    hardTtlMs: ROLLUP_HARD_TTL_MS,
    lockTtlMs: ROLLUP_LOCK_MS,
    maxValueBytes: ROLLUP_MAX_BYTES,
  });
};
