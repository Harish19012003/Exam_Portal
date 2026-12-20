/**
 * Exam portal cache: L1 memory + optional Redis L2.
 * Soft TTL + stale-while-revalidate, jitter, singleflight, generation bump.
 */
import { createHash } from 'crypto';
import env from '../../config/env.js';
import { logger } from '../logger.js';
import { createMemoryStore } from './memory-store.js';
import { getRedis, pingRedis, closeRedis } from './redis-client.js';
import { wrapEnvelope, readEnvelope, envelopeState } from './envelope.js';
import { singleflight } from './singleflight.js';
import { bumpStat, getCacheStats, resetCacheStats } from './stats.js';
import { onInvalidate, publishInvalidate } from './invalidation-bus.js';

const l1 = createMemoryStore();
/** When CACHE_DRIVER=memory, L2 is also this process map (survives only this process). */
const memoryL2 = createMemoryStore();

const prefix = () => String(env.CACHE_KEY_PREFIX || 'examview:');

export const cacheKey = (...parts) =>
  `${prefix()}${parts.map((p) => String(p ?? '')).join(':')}`;

export const hashStable = (value) => {
  const raw = typeof value === 'string' ? value : JSON.stringify(value ?? null);
  return createHash('sha1').update(raw).digest('hex').slice(0, 16);
};

const serialize = (envelope) => JSON.stringify(envelope);

const parseJson = (raw) => {
  if (raw == null) return null;
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
};

const tooLarge = (serialized, maxBytes) => {
  const max =
    Number.isFinite(Number(maxBytes)) && Number(maxBytes) > 0
      ? Number(maxBytes)
      : Number(env.CACHE_MAX_VALUE_BYTES) || 1_500_000;
  return Buffer.byteLength(serialized, 'utf8') > max;
};

const l2Get = async (key) => {
  if (env.CACHE_DRIVER === 'redis') {
    const redis = await getRedis(env);
    if (!redis) return memoryL2.get(key);
    try {
      return parseJson(await redis.get(key));
    } catch (error) {
      logger.debug('[cache] L2 get failed', { errMessage: error?.message });
      return memoryL2.get(key);
    }
  }
  return memoryL2.get(key);
};

const resolveL1TtlMs = (ttlOpts, hardTtlMs) => {
  const fallback = Number(env.CACHE_L1_SOFT_TTL_MS) || 10_000;
  const wanted = Number(ttlOpts?.l1TtlMs) > 0 ? Number(ttlOpts.l1TtlMs) : fallback;
  const hardCap = Number(hardTtlMs) > 0 ? Number(hardTtlMs) : wanted;
  return Math.min(wanted, hardCap);
};

const l2Set = async (key, envelope, maxValueBytes, ttlOpts = {}) => {
  const payload = serialize(envelope);
  if (tooLarge(payload, maxValueBytes)) {
    bumpStat('bypass');
    logger.debug('[cache] skip set — payload too large', { key, bytes: Buffer.byteLength(payload) });
    return false;
  }
  const hardTtlMs = Math.max(1_000, (envelope.hardExpiresAt || Date.now()) - Date.now());
  const hardTtlSec = Math.max(1, Math.ceil(hardTtlMs / 1000));

  l1.set(key, envelope, resolveL1TtlMs(ttlOpts, hardTtlMs));

  if (env.CACHE_DRIVER === 'redis') {
    const redis = await getRedis(env);
    if (!redis) {
      memoryL2.set(key, envelope, hardTtlMs);
      return true;
    }
    try {
      await redis.set(key, payload, 'EX', hardTtlSec);
      return true;
    } catch (error) {
      bumpStat('set_error');
      logger.debug('[cache] L2 set failed', { errMessage: error?.message });
      memoryL2.set(key, envelope, hardTtlMs);
      return false;
    }
  }
  memoryL2.set(key, envelope, hardTtlMs);
  return true;
};

const withRedisLock = async (lockKey, ttlMs, work) => {
  if (env.CACHE_DRIVER !== 'redis') return work();
  const redis = await getRedis(env);
  if (!redis) return work();

  const token = `${process.pid}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  let acquired = false;
  try {
    const ok = await redis.set(lockKey, token, 'PX', Math.max(200, ttlMs), 'NX');
    acquired = ok === 'OK';
  } catch {
    return work();
  }

  if (!acquired) {
    bumpStat('lock_wait');
    // Wait briefly for the leader to populate, then re-read.
    await new Promise((r) => setTimeout(r, 40 + Math.floor(Math.random() * 80)));
    return null;
  }

  try {
    return await work();
  } finally {
    try {
      const cur = await redis.get(lockKey);
      if (cur === token) await redis.del(lockKey);
    } catch {
      // ignore
    }
  }
};

const loadAndStore = async (key, loader, ttlOpts) => {
  const data = await loader();
  const soft =
    ttlOpts?.softTtlMs ??
    (isEmptyResult(data)
      ? Number(env.CACHE_NEGATIVE_SOFT_TTL_MS) || 20_000
      : Number(env.CACHE_SOFT_TTL_MS) || 90_000);
  const hard = ttlOpts?.hardTtlMs ?? (Number(env.CACHE_HARD_TTL_MS) || 600_000);
  const jitter = ttlOpts?.jitterMs ?? (Number(env.CACHE_TTL_JITTER_MS) || 30_000);
  const envelope = wrapEnvelope(data, soft, hard, jitter);
  await l2Set(key, envelope, ttlOpts?.maxValueBytes, ttlOpts);
  return data;
};

/** Stale-while-revalidate refresh; a failed reload keeps serving the stale value. */
const refreshInBackground = (key, loader, ttlOpts) => {
  singleflight(`refresh:${key}`, () => loadAndStore(key, loader, ttlOpts)).catch((error) => {
    bumpStat('set_error');
    logger.debug('[cache] background refresh failed', { key, errMessage: error?.message });
  });
};

const isEmptyResult = (data) => {
  if (data == null) return true;
  if (Array.isArray(data) && data.length === 0) return true;
  if (Array.isArray(data?.rows) && data.rows.length === 0) return true;
  return false;
};

/**
 * getOrSet with L1 → L2 → loader, soft TTL SWR, in-process + Redis NX singleflight.
 */
export const getOrSet = async (key, loader, ttlOpts = {}) => {
  const k = String(key);
  const l1TtlMs = resolveL1TtlMs(ttlOpts, ttlOpts?.hardTtlMs);

  const fromL1 = readEnvelope(l1.get(k));
  const l1State = envelopeState(fromL1);
  if (l1State === 'fresh') {
    bumpStat('hit');
    return fromL1.data;
  }
  if (l1State === 'stale') {
    bumpStat('hit');
    bumpStat('soft_refresh');
    refreshInBackground(k, loader, ttlOpts);
    return fromL1.data;
  }

  const fromL2 = readEnvelope(await l2Get(k));
  const l2State = envelopeState(fromL2);
  if (l2State === 'fresh') {
    bumpStat('hit');
    l1.set(k, fromL2, l1TtlMs);
    return fromL2.data;
  }
  if (l2State === 'stale') {
    bumpStat('hit');
    bumpStat('soft_refresh');
    l1.set(k, fromL2, l1TtlMs);
    refreshInBackground(k, loader, ttlOpts);
    return fromL2.data;
  }

  bumpStat('miss');
  const lockTtlMs = Math.max(200, Number(ttlOpts?.lockTtlMs) || 8_000);
  return singleflight(`load:${k}`, async () => {
    const locked = await withRedisLock(`${k}:lock`, lockTtlMs, async () => {
      // Re-check after lock — leader may have filled.
      const again = readEnvelope(await l2Get(k));
      const st = envelopeState(again);
      if (st === 'fresh' || st === 'stale') {
        if (st === 'stale') {
          bumpStat('soft_refresh');
          refreshInBackground(k, loader, ttlOpts);
        }
        l1.set(k, again, l1TtlMs);
        return again.data;
      }
      return loadAndStore(k, loader, ttlOpts);
    });

    if (locked != null) return locked;

    // Lost lock — try L2 once more (poll briefly; rollups can take >40ms).
    const waitMs = Math.min(2_500, Math.max(80, Math.floor(lockTtlMs / 20)));
    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline) {
      const waited = readEnvelope(await l2Get(k));
      const st = envelopeState(waited);
      if (st === 'fresh' || st === 'stale') {
        l1.set(k, waited, l1TtlMs);
        return waited.data;
      }
      await new Promise((r) => setTimeout(r, 60 + Math.floor(Math.random() * 40)));
    }
    return loadAndStore(k, loader, ttlOpts);
  });
};

export const getGeneration = async (examId, opts = {}) => {
  const key = cacheKey('exam', 'gen', String(examId));
  const fromL1 = l1.get(key);
  if (fromL1 != null && Number.isFinite(Number(fromL1))) return Number(fromL1);
  const genL1TtlMs = Number(opts.l1TtlMs) > 0 ? Number(opts.l1TtlMs) : 5_000;

  if (env.CACHE_DRIVER === 'redis') {
    const redis = await getRedis(env);
    if (redis) {
      try {
        const raw = await redis.get(key);
        const n = raw == null ? 0 : Number(raw) || 0;
        l1.set(key, n, genL1TtlMs);
        return n;
      } catch {
        // fall through
      }
    }
  }
  const n = Number(memoryL2.get(key) ?? 0) || 0;
  l1.set(key, n, genL1TtlMs);
  return n;
};

/** Drops this process's L1 copies for one generation scope (exam id or `_settings_` style id). */
const clearLocalScope = (id) => {
  l1.del(cacheKey('exam', 'gen', id));
  l1.clearPrefix(cacheKey('exam', 'rows', id));
  l1.clearPrefix(cacheKey('exam', 'table', id));
  l1.clearPrefix(cacheKey('exam', 'calling', id));
  l1.clearPrefix(cacheKey('exam', 'unique-rollup', id));
  l1.clearPrefix(cacheKey('exam', 'gate', id));
  l1.clearPrefix(cacheKey('exams', 'detail', id));
  if (id === '_exams_list_') {
    l1.clearPrefix(cacheKey('exams', 'list'));
  }
  if (id === '_exam_table_config_') {
    l1.clearPrefix(cacheKey('settings', 'exam_table_config'));
  }
  if (id === '_config_lists_') {
    l1.clearPrefix(cacheKey('settings', 'config_lists'));
  }
  if (id === '_platform_settings_') {
    l1.clearPrefix(cacheKey('settings', 'platform'));
  }
  if (id === '_table_layouts_') {
    l1.clearPrefix(cacheKey('settings', 'table_layout'));
  }
  if (id === '_exam_presets_') {
    l1.clearPrefix(cacheKey('settings', 'exam_presets'));
  }
  if (id.startsWith('_auth_user_')) {
    const userId = id.slice('_auth_user_'.length);
    l1.clearPrefix(cacheKey('auth', 'user', userId));
  }
};

onInvalidate('cache:bump', (payload) => {
  if (payload?.id) clearLocalScope(String(payload.id));
});

/**
 * O(1) invalidation: bump generation so old keys are ignored. Clears L1 here and,
 * via the invalidation bus, in every other server process.
 */
export const bumpGeneration = async (examId) => {
  const id = String(examId);
  const key = cacheKey('exam', 'gen', id);
  let next = 1;

  if (env.CACHE_DRIVER === 'redis') {
    const redis = await getRedis(env);
    if (redis) {
      try {
        next = await redis.incr(key);
        await redis.expire(key, 60 * 60 * 24 * 14);
      } catch (error) {
        bumpStat('set_error');
        logger.debug('[cache] gen incr failed', { errMessage: error?.message });
        next = (Number(memoryL2.get(key) ?? 0) || 0) + 1;
        memoryL2.set(key, next, 60 * 60 * 24 * 14 * 1000);
      }
    } else {
      next = (Number(memoryL2.get(key) ?? 0) || 0) + 1;
      memoryL2.set(key, next, 60 * 60 * 24 * 14 * 1000);
    }
  } else {
    next = (Number(memoryL2.get(key) ?? 0) || 0) + 1;
    memoryL2.set(key, next, 60 * 60 * 24 * 14 * 1000);
  }

  clearLocalScope(id);
  l1.set(key, next, 5_000);
  void publishInvalidate('cache:bump', { id });
  return next;
};

export const bypassCache = () => {
  bumpStat('bypass');
};

/** Read L1 then L2 without loading. Returns data or null. */
export const peekCache = async (key) => {
  const k = String(key);
  const fromL1 = readEnvelope(l1.get(k));
  const l1State = envelopeState(fromL1);
  if (l1State === 'fresh' || l1State === 'stale') {
    bumpStat('hit');
    return fromL1.data;
  }
  const fromL2 = readEnvelope(await l2Get(k));
  const l2State = envelopeState(fromL2);
  if (l2State === 'fresh' || l2State === 'stale') {
    bumpStat('hit');
    l1.set(k, fromL2, Number(env.CACHE_L1_SOFT_TTL_MS) || 10_000);
    return fromL2.data;
  }
  return null;
};

/** Store a value under key (used when eligibility is decided after the Mongo load). */
export const putCache = async (key, data, ttlOpts = {}) => {
  const soft =
    ttlOpts?.softTtlMs ??
    (isEmptyResult(data)
      ? Number(env.CACHE_NEGATIVE_SOFT_TTL_MS) || 20_000
      : Number(env.CACHE_SOFT_TTL_MS) || 90_000);
  const hard = ttlOpts?.hardTtlMs ?? (Number(env.CACHE_HARD_TTL_MS) || 600_000);
  const jitter = ttlOpts?.jitterMs ?? (Number(env.CACHE_TTL_JITTER_MS) || 30_000);
  const envelope = wrapEnvelope(data, soft, hard, jitter);
  await l2Set(String(key), envelope, ttlOpts?.maxValueBytes, ttlOpts);
};

export { pingRedis, closeRedis, getCacheStats, resetCacheStats };

export const getCacheHealth = async () => ({
  driver: env.CACHE_DRIVER,
  redis: await pingRedis(env),
  stats: getCacheStats(),
  l1Size: l1.size(),
});

/** Test helpers */
export const __test = {
  wrapEnvelope,
  readEnvelope,
  envelopeState,
  l1,
  memoryL2,
};
