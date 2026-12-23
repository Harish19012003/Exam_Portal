import { logger } from '../logger.js';

let client = null;
let lastErrorAt = 0;

/**
 * Lazy ioredis connection. Failures never throw to callers — returns null.
 */
export const getRedis = async (env) => {
  if (env.CACHE_DRIVER !== 'redis') return null;
  if (client) return client;

  try {
    const { default: Redis } = await import('ioredis');
    const next = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      connectTimeout: 3_000,
      retryStrategy: (times) => Math.min(times * 200, 2_000),
    });
    next.on('error', (err) => {
      const now = Date.now();
      if (now - lastErrorAt > 15_000) {
        lastErrorAt = now;
        logger.warn('[cache] Redis error', { errMessage: err?.message });
      }
    });
    await next.connect();
    client = next;
    logger.info('[cache] Redis connected');
    return client;
  } catch (error) {
    logger.warn('[cache] Redis unavailable — using memory/Mongo fallback', {
      errMessage: error?.message,
    });
    try {
      client?.disconnect?.();
    } catch {
      // ignore
    }
    client = null;
    return null;
  }
};

export const pingRedis = async (env) => {
  try {
    const redis = await getRedis(env);
    if (!redis) return env.CACHE_DRIVER === 'redis' ? 'down' : 'disabled';
    const pong = await redis.ping();
    return pong === 'PONG' ? 'ok' : 'down';
  } catch {
    return 'down';
  }
};

/**
 * Redis memory from INFO memory. maxmemory 0 means "no limit": Redis may then use
 * all system RAM, so free space is reported against total_system_memory instead.
 */
export const getRedisMemory = async (env) => {
  const redis = await getRedis(env);
  if (!redis) return null;
  const raw = String(await redis.info('memory'));
  const read = (key) => {
    const m = raw.match(new RegExp(`^${key}:(\\d+)`, 'm'));
    return m ? Number(m[1]) : null;
  };
  const usedBytes = read('used_memory') || 0;
  const maxBytes = read('maxmemory');
  const systemBytes = read('total_system_memory') || 0;
  // Managed Redis (e.g. Redis Cloud) can hide both fields; then the plan limit is unknown.
  let limitType = 'unknown';
  let capacityBytes = 0;
  if (maxBytes > 0) {
    limitType = 'maxmemory';
    capacityBytes = maxBytes;
  } else if (maxBytes === 0 && systemBytes > 0) {
    limitType = 'system-ram';
    capacityBytes = systemBytes;
  }
  const freeBytes = capacityBytes > 0 ? Math.max(0, capacityBytes - usedBytes) : null;
  return {
    usedBytes,
    capacityBytes,
    freeBytes,
    usedPct: capacityBytes > 0 ? Number(((usedBytes / capacityBytes) * 100).toFixed(1)) : null,
    limitType,
  };
};

export const closeRedis = async () => {
  if (!client) return;
  try {
    await client.quit();
  } catch {
    try {
      client.disconnect();
    } catch {
      // ignore
    }
  }
  client = null;
};
