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
