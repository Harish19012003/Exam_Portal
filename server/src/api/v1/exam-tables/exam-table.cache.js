/**
 * Explore table cache helpers — Today/Last-7 gate, keys, invalidate, optional warm.
 * ACL strip/filter stays in the controller after cached service payloads.
 */
import {
  OPERATOR_GUARD_CALLING_VIEW,
  DEFAULT_EXAM_VIEW,
  isOperatorGuardCallingView,
} from '@exam-view/shared';
import env from '../../../config/env.js';
import { logger } from '../../../core/logger.js';
import {
  getOrSet,
  getGeneration,
  bumpGeneration,
  bypassCache,
  cacheKey,
  hashStable,
} from '../../../core/cache/index.js';
import * as examRepository from '../exams/exam.repository.js';
import * as settingsService from '../settings/settings.service.js';
import { EXAM_TABLE_CONFIG_SCOPE } from '../settings/exam-table-config.cache.js';
import { isExamCacheEligible, todayKeyInTz } from './exam-schedule-window.js';

const gateCache = new Map();

const loadExamFields = async () => {
  try {
    const config = await settingsService.getExamTableConfig();
    return Array.isArray(config?.fields) ? config.fields : [];
  } catch {
    return [];
  }
};

/**
 * Whether this exam may use Redis/L1 for Explore table reads.
 * Pass `values` from the ACL exam load to skip a second findAccessRow.
 */
export const examAllowsTableCache = async (examId, { values: valuesHint } = {}) => {
  const id = String(examId);
  const day = todayKeyInTz();
  const configGen = await getGeneration(EXAM_TABLE_CONFIG_SCOPE);
  const memoKey = `${id}:${day}:${configGen}`;
  const hit = gateCache.get(memoKey);
  if (hit && hit.expires > Date.now()) return hit.value;

  let eligible = false;
  try {
    const fieldsPromise = loadExamFields();
    const values =
      valuesHint && typeof valuesHint === 'object'
        ? valuesHint
        : (await examRepository.findAccessRow(id))?.values;
    const fields = await fieldsPromise;
    if (values) eligible = isExamCacheEligible(values, fields);
  } catch (error) {
    logger.debug('[cache] schedule gate failed — bypass', { errMessage: error?.message });
    eligible = false;
  }

  gateCache.set(memoKey, { value: eligible, expires: Date.now() + 30_000 });
  // Bound memo size
  if (gateCache.size > 500) {
    const first = gateCache.keys().next().value;
    gateCache.delete(first);
  }
  return eligible;
};

export const invalidateExamTableCache = async (examId) => {
  const id = String(examId);
  for (const key of [...gateCache.keys()]) {
    if (key.startsWith(`${id}:`)) gateCache.delete(key);
  }
  try {
    await bumpGeneration(id);
  } catch (error) {
    logger.debug('[cache] invalidate failed', { examId: id, errMessage: error?.message });
  }
};

const filtersHash = (filters, search, searchKeys) =>
  hashStable({
    filters: filters || null,
    search: search || '',
    searchKeys: searchKeys || null,
  });

export const rowsCacheKey = async (examId, options = {}) => {
  const gen = await getGeneration(examId);
  const view = String(options.view || DEFAULT_EXAM_VIEW);
  const slim = String(options.slimForView || '');
  const page = options.all ? 'all' : String(options.page ?? 1);
  const limit = options.all ? 'all' : String(options.limit ?? 50);
  const fh = filtersHash(options.filters, options.search, options.searchKeys);
  const hidden = options.includeHidden ? '1' : '0';
  const rollup = options.uniqueRollup ? 'ur1' : 'ur0';
  const focus = String(options.focusDateId || '').trim() || '-';
  const ns = isOperatorGuardCallingView(view) ? 'calling' : 'rows';
  return cacheKey(
    'exam',
    ns,
    String(examId),
    gen,
    view,
    slim || '-',
    page,
    limit,
    fh,
    hidden,
    rollup,
    focus,
  );
};

export const tableCacheKey = async (examId, view) => {
  const gen = await getGeneration(examId);
  return cacheKey('exam', 'table', String(examId), gen, String(view || DEFAULT_EXAM_VIEW));
};

/**
 * Cache-aware wrapper for Explore reads. Skips cache when ineligible or all=true.
 * Optional `examValues` reuses the ACL exam load so the gate skips a second Mongo read.
 */
export const cachedRead = async (examId, options, loader, { kind = 'rows', examValues } = {}) => {
  const all =
    options?.all === true ||
    options?.all === 1 ||
    options?.all === '1' ||
    String(options?.all || '').toLowerCase() === 'true';

  if (all) {
    bypassCache();
    return loader();
  }

  const eligible = await examAllowsTableCache(examId, {
    values: examValues ?? options?.examValues,
  });
  if (!eligible) {
    bypassCache();
    return loader();
  }

  const key =
    kind === 'table'
      ? await tableCacheKey(examId, options?.view)
      : await rowsCacheKey(examId, options);

  return getOrSet(key, loader);
};

/** Optional boot warm — default off. Prefetches center-list page 1 for Today/Last-7 exams. */
export const warmExamTableCache = async (listRowsFn, getTableFn) => {
  if (!env.CACHE_WARM_ON_BOOT || env.CACHE_DRIVER !== 'redis') return;

  logger.info('[cache] warm on boot starting');
  let fields = [];
  let exams = [];
  try {
    fields = await loadExamFields();
    exams = await examRepository.findAll(fields);
  } catch (error) {
    logger.warn('[cache] warm skipped — could not list exams', { errMessage: error?.message });
    return;
  }

  const hot = (exams || []).filter((e) => isExamCacheEligible(e.values || {}, fields));
  const concurrency = 2;
  let i = 0;

  const worker = async () => {
    while (i < hot.length) {
      const idx = i;
      i += 1;
      const exam = hot[idx];
      const id = String(exam.id);
      try {
        const examValues = exam.values || {};
        await cachedRead(id, { view: DEFAULT_EXAM_VIEW }, () => getTableFn(id, DEFAULT_EXAM_VIEW), {
          kind: 'table',
          examValues,
        });
        await cachedRead(
          id,
          { view: DEFAULT_EXAM_VIEW, page: 1, limit: 50, slimForView: DEFAULT_EXAM_VIEW },
          () =>
            listRowsFn(id, {
              view: DEFAULT_EXAM_VIEW,
              page: 1,
              limit: 50,
              slimForView: DEFAULT_EXAM_VIEW,
            }),
          { examValues },
        );
      } catch (error) {
        logger.debug('[cache] warm exam failed', { examId: id, errMessage: error?.message });
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  logger.info('[cache] warm on boot done', { exams: hot.length });
};

export { OPERATOR_GUARD_CALLING_VIEW };
