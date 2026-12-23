/**
 * Lightweight HTTP & runtime metrics for Settings → System Health.
 *
 * Counts API requests, 4xx/5xx responses, slow requests (>1s) and latency in 1-minute buckets.
 * Writes to Redis (when connected) so multi-instance deployments aggregate cleanly, and keeps a
 * local in-memory fallback for single-instance / Redis-down operation.
 */
import env from '../config/env.js';
import { getRedis } from './cache/redis-client.js';

const SLOW_MS = 1000;
const WINDOW_MINUTES = 60;
const REDIS_BUCKET_TTL_SEC = 90 * 60;
const MAX_RECENT_EVENTS = 25;
const MAX_LATENCY_SAMPLES = 500;

/** Local per-minute buckets: minuteEpoch -> { total, err5xx, err4xx, slow, durationSum } */
const localBuckets = new Map();
/** Recent 5xx or slow (>1s) API requests on this process. */
const recentEvents = [];
/** Rolling ring buffer of recent request durations (ms) for percentile calculation. */
const latencySamples = [];

const percentile = (sorted, p) => {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
};

const computeLatencyStats = () => {
  if (!latencySamples.length) {
    return { p50Ms: 0, p95Ms: 0, p99Ms: 0, sampleCount: 0 };
  }
  const sorted = [...latencySamples].sort((a, b) => a - b);
  return {
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    sampleCount: sorted.length,
  };
};

let eventLoopLagMs = 0;
let lastTick = Date.now();
const lagTimer = setInterval(() => {
  const now = Date.now();
  eventLoopLagMs = Math.max(0, now - lastTick - 1000);
  lastTick = now;
}, 1000);
if (typeof lagTimer.unref === 'function') lagTimer.unref();

const currentMinute = () => Math.floor(Date.now() / 60_000);

const pruneLocalBuckets = (nowMin) => {
  const cutoff = nowMin - WINDOW_MINUTES - 2;
  for (const key of localBuckets.keys()) {
    if (key < cutoff) localBuckets.delete(key);
  }
};

const bumpLocal = (min, status, ms) => {
  let b = localBuckets.get(min);
  if (!b) {
    b = { total: 0, err5xx: 0, err4xx: 0, slow: 0, durationSum: 0 };
    localBuckets.set(min, b);
    pruneLocalBuckets(min);
  }
  b.total += 1;
  if (status >= 500) b.err5xx += 1;
  else if (status >= 400) b.err4xx += 1;
  if (ms >= SLOW_MS) b.slow += 1;
  b.durationSum += Math.round(ms);
};

const bumpRedis = (min, status, ms) => {
  getRedis(env)
    .then((redis) => {
      if (!redis) return;
      const key = `metrics:http:${min}`;
      const pipe = redis.pipeline();
      pipe.hincrby(key, 'total', 1);
      if (status >= 500) pipe.hincrby(key, 'err5xx', 1);
      else if (status >= 400) pipe.hincrby(key, 'err4xx', 1);
      if (ms >= SLOW_MS) pipe.hincrby(key, 'slow', 1);
      pipe.hincrby(key, 'durationSum', Math.round(ms));
      pipe.expire(key, REDIS_BUCKET_TTL_SEC);
      return pipe.exec();
    })
    .catch(() => {});
};

const recordRecentEvent = (req, status, ms) => {
  if (status < 500 && ms < SLOW_MS) return;
  const path = String(req.originalUrl || req.url || '').split('?')[0].slice(0, 140);
  recentEvents.unshift({
    method: req.method,
    path,
    status,
    ms: Math.round(ms),
    kind: status >= 500 ? 'error' : 'slow',
    at: new Date().toISOString(),
  });
  if (recentEvents.length > MAX_RECENT_EVENTS) recentEvents.length = MAX_RECENT_EVENTS;
};

/** Express middleware mounted on `/api/v1`. */
export const recordHttpMetrics = (req, res, next) => {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const status = res.statusCode || 200;
    const min = currentMinute();
    latencySamples.push(ms);
    if (latencySamples.length > MAX_LATENCY_SAMPLES) latencySamples.shift();
    bumpLocal(min, status, ms);
    bumpRedis(min, status, ms);
    recordRecentEvent(req, status, ms);
  });
  next();
};

const readBucketsFromRedis = async (minutes) => {
  try {
    const redis = await getRedis(env);
    if (!redis) return null;
    const pipe = redis.pipeline();
    for (const m of minutes) pipe.hgetall(`metrics:http:${m}`);
    const results = await pipe.exec();
    if (!Array.isArray(results)) return null;
    return minutes.map((m, idx) => {
      const [err, raw] = results[idx] || [];
      if (err || !raw) return { minute: m, total: 0, err5xx: 0, err4xx: 0, slow: 0, durationSum: 0 };
      return {
        minute: m,
        total: Number(raw.total) || 0,
        err5xx: Number(raw.err5xx) || 0,
        err4xx: Number(raw.err4xx) || 0,
        slow: Number(raw.slow) || 0,
        durationSum: Number(raw.durationSum) || 0,
      };
    });
  } catch {
    return null;
  }
};

const summarize = (buckets, windowMins) => {
  let requests = 0;
  let err5xx = 0;
  let err4xx = 0;
  let slow = 0;
  let durationSum = 0;
  for (const b of buckets) {
    requests += b.total;
    err5xx += b.err5xx;
    err4xx += b.err4xx;
    slow += b.slow;
    durationSum += b.durationSum;
  }
  return {
    requests,
    rpm: Number((requests / Math.max(1, windowMins)).toFixed(1)),
    err5xx,
    err4xx,
    errorRatePct: requests > 0 ? Number(((err5xx / requests) * 100).toFixed(2)) : 0,
    slow,
    avgMs: requests > 0 ? Math.round(durationSum / requests) : 0,
  };
};

export const getHttpMetricsSnapshot = async () => {
  const nowMin = currentMinute();
  const minutes = [];
  for (let i = WINDOW_MINUTES - 1; i >= 0; i -= 1) {
    minutes.push(nowMin - i);
  }

  let source = 'redis';
  let buckets = await readBucketsFromRedis(minutes);
  if (!buckets) {
    source = 'memory';
    buckets = minutes.map((m) => {
      const b = localBuckets.get(m);
      return b
        ? { minute: m, ...b }
        : { minute: m, total: 0, err5xx: 0, err4xx: 0, slow: 0, durationSum: 0 };
    });
  }

  const series = buckets.map((b) => ({
    minute: new Date(b.minute * 60_000).toISOString(),
    requests: b.total,
    err5xx: b.err5xx,
    err4xx: b.err4xx,
    slow: b.slow,
    avgMs: b.total > 0 ? Math.round(b.durationSum / b.total) : 0,
  }));

  return {
    source,
    slowThresholdMs: SLOW_MS,
    eventLoopLagMs: Math.round(eventLoopLagMs),
    latency: computeLatencyStats(),
    last1m: summarize(buckets.slice(-1), 1),
    last5m: summarize(buckets.slice(-5), 5),
    last60m: summarize(buckets, WINDOW_MINUTES),
    series,
    recentEvents: [...recentEvents],
  };
};
