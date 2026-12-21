/**
 * Redis/L1 cache for GET /exams/:id — Today / Upcoming / Last 7 only.
 * Uses the same per-exam generation as Explore table cache (bump on write).
 */
import { logger } from '../../../core/logger.js';
import {
  peekCache,
  putCache,
  getOrSet,
  getGeneration,
  bumpGeneration,
  bypassCache,
  cacheKey,
} from '../../../core/cache/index.js';
import * as settingsService from '../settings/settings.service.js';
import { isExamDetailCacheEligible } from '../exam-tables/exam-schedule-window.js';

const loadFields = async () => {
  try {
    const config = await settingsService.getExamTableConfig();
    return Array.isArray(config?.fields) ? config.fields : [];
  } catch {
    return [];
  }
};

export const invalidateExamDetailCache = async (examId) => {
  const id = String(examId);
  try {
    await bumpGeneration(id);
  } catch (error) {
    logger.debug('[cache] exam detail invalidate failed', { examId: id, errMessage: error?.message });
  }
};

const detailKey = async (examId) => {
  const id = String(examId);
  const gen = await getGeneration(id);
  return cacheKey('exams', 'detail', id, gen);
};

/**
 * Reuse a warm detail payload for Explore ACL (id + values only) — skips Mongo
 * when GET /exams/:id was already cached for this hot exam.
 */
export const peekExamAccessFromDetailCache = async (examId) => {
  try {
    const hit = await peekCache(await detailKey(examId));
    if (hit?.id && hit.values && typeof hit.values === 'object') {
      return { id: String(hit.id), values: { ...hit.values } };
    }
  } catch (error) {
    logger.debug('[cache] exam access peek failed', { errMessage: error?.message });
  }
  return null;
};

/** Access checks may use exam values at most this stale (writes bump the generation first). */
const ACCESS_ROW_TTL = { softTtlMs: 30_000, hardTtlMs: 60_000, jitterMs: 5_000, l1TtlMs: 10_000 };

/**
 * id + values for Explore ACL on every exam (not only Today / Last 7), so table
 * reads don't cost a Mongo round trip each. Resolves null when the exam is missing.
 */
export const cachedExamAccessRow = async (examId, loader) => {
  const id = String(examId);
  const gen = await getGeneration(id);
  return getOrSet(cacheKey('exams', 'access', id, gen), loader, ACCESS_ROW_TTL);
};

/**
 * Cache-aware single-exam loader. Miss loads Mongo once; stores only when
 * the exam falls in Today / Upcoming / Last 7.
 */
export const cachedGetExam = async (examId, loader) => {
  const id = String(examId);
  const key = await detailKey(id);

  const hit = await peekCache(key);
  if (hit != null) return hit;

  const exam = await loader();
  let fields = [];
  try {
    fields = await loadFields();
  } catch {
    fields = [];
  }

  if (exam?.values && isExamDetailCacheEligible(exam.values, fields)) {
    try {
      await putCache(key, exam);
    } catch (error) {
      logger.debug('[cache] exam detail put failed', { examId: id, errMessage: error?.message });
    }
  } else {
    bypassCache();
  }

  return exam;
};
