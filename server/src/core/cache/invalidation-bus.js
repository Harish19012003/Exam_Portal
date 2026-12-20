/**
 * Cross-process invalidation over Redis pub/sub, so every server process drops its
 * in-memory (L1) copies when another process changes data. No-op without Redis.
 */
import { hostname } from 'os';
import env from '../../config/env.js';
import { logger } from '../logger.js';
import { getRedis } from './redis-client.js';

const channel = () => `${String(env.CACHE_KEY_PREFIX || 'examview:')}invalidate`;
const ORIGIN = `${hostname()}:${process.pid}:${Math.random().toString(36).slice(2, 8)}`;

const handlers = new Map();
let subscriber = null;
let starting = null;

/** Called once by the server at boot; scripts/tests never subscribe, so they can exit. */
export const startInvalidationBus = async () => {
  if (subscriber || starting || env.CACHE_DRIVER !== 'redis') return;
  starting = (async () => {
    const redis = await getRedis(env);
    if (!redis) return;
    try {
      const sub = redis.duplicate();
      sub.on('error', (err) => logger.debug('[cache] invalidation bus error', { errMessage: err?.message }));
      sub.on('message', (_ch, raw) => {
        let msg;
        try {
          msg = JSON.parse(raw);
        } catch {
          return;
        }
        if (!msg || msg.origin === ORIGIN) return;
        const fn = handlers.get(msg.type);
        if (!fn) return;
        try {
          fn(msg.payload);
        } catch (err) {
          logger.debug('[cache] invalidation handler failed', { type: msg.type, errMessage: err?.message });
        }
      });
      await sub.subscribe(channel());
      subscriber = sub;
    } catch (err) {
      logger.warn('[cache] invalidation bus unavailable', { errMessage: err?.message });
    }
  })().finally(() => {
    starting = null;
  });
  await starting;
};

/** Run `fn(payload)` when another process publishes `type`. */
export const onInvalidate = (type, fn) => {
  handlers.set(type, fn);
};

export const publishInvalidate = async (type, payload) => {
  if (env.CACHE_DRIVER !== 'redis') return;
  try {
    const redis = await getRedis(env);
    if (redis) await redis.publish(channel(), JSON.stringify({ origin: ORIGIN, type, payload }));
  } catch (err) {
    logger.debug('[cache] invalidation publish failed', { type, errMessage: err?.message });
  }
};

export const closeInvalidationBus = async () => {
  const sub = subscriber;
  subscriber = null;
  if (!sub) return;
  try {
    await sub.quit();
  } catch {
    sub.disconnect();
  }
};
