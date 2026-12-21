/**
 * Redis-backed full-row cache for Device Master list paging.
 * Summary tabs, export, facets, and Param search reuse one exam read.
 * Generation bumps drop old keys after fetch, import, delete, or field changes.
 */
import { logger } from '../../../core/logger.js';
import { bumpGeneration, cacheKey, getGeneration, getOrSet } from '../../../core/cache/index.js';

const GLOBAL_SCOPE = '_device_list_';
const SOFT_TTL_MS = 45_000;
const HARD_TTL_MS = 60_000;
/** Full Stats Center / Oprsummary lists can exceed the default 1.5 MB cap. */
const MAX_VALUE_BYTES = 8_000_000;
const LOCK_TTL_MS = 20_000;

const examScope = (examId) => `_device_list_${String(examId || '').trim()}_`;

/** Load the full display rows for one exam + scope, from Redis when present. */
export const cachedDeviceListRows = async (scope, examId, loader) => {
  const id = String(examId || '').trim();
  const [examGen, globalGen] = await Promise.all([
    getGeneration(examScope(id)),
    getGeneration(GLOBAL_SCOPE),
  ]);
  const key = cacheKey('device-list', String(scope || ''), id, examGen, globalGen);
  const rows = await getOrSet(key, loader, {
    softTtlMs: SOFT_TTL_MS,
    hardTtlMs: HARD_TTL_MS,
    lockTtlMs: LOCK_TTL_MS,
    maxValueBytes: MAX_VALUE_BYTES,
  });
  return Array.isArray(rows) ? rows : [];
};

/** Drop cached rows for one exam, or every Device Master list when examId is empty. */
export const invalidateDeviceListCache = async (examId) => {
  const id = String(examId || '').trim();
  try {
    await bumpGeneration(id ? examScope(id) : GLOBAL_SCOPE);
  } catch (error) {
    logger.debug('[cache] device list invalidate failed', { errMessage: error?.message });
  }
};
