import os from 'node:os';
import { getOrm } from '../../../database/connection.js';
import { getCacheHealth } from '../../../core/cache/index.js';
import { getSocketHealth } from '../../../core/socket.js';
import { getHttpMetricsSnapshot } from '../../../core/metrics.js';
import { getPlatformRelease } from './platform-release.service.js';

const toMb = (bytes) => Math.round((Number(bytes) || 0) / (1024 * 1024));

const checkDatabase = async () => {
  const start = process.hrtime.bigint();
  try {
    const orm = getOrm();
    const ok = await orm.isConnected();
    const latencyMs = Math.round(Number(process.hrtime.bigint() - start) / 1e6);
    return { status: ok ? 'ok' : 'down', latencyMs };
  } catch (err) {
    return {
      status: 'down',
      latencyMs: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
      error: err?.message || 'Database check failed',
    };
  }
};

export const getSystemHealthSnapshot = async () => {
  const [db, cache, sockets, http, release] = await Promise.all([
    checkDatabase(),
    getCacheHealth().catch(() => ({ driver: 'unknown', redis: 'down', stats: {} })),
    getSocketHealth().catch(() => ({ activeUsers: 0, connections: 0, examRooms: 0 })),
    getHttpMetricsSnapshot(),
    getPlatformRelease().catch(() => ({ stage: 'unknown', version: '' })),
  ]);

  const mem = process.memoryUsage();
  const stats = cache?.stats || {};
  const hits = Number(stats.hit) || 0;
  const misses = Number(stats.miss) || 0;
  const hitRatePct = hits + misses > 0 ? Number(((hits / (hits + misses)) * 100).toFixed(1)) : null;

  const degraded =
    db.status !== 'ok' ||
    cache?.redis === 'down' ||
    (http.last5m.requests >= 10 && http.last5m.errorRatePct >= 5);

  return {
    status: degraded ? 'degraded' : 'ok',
    timestamp: new Date().toISOString(),
    release: { stage: release.stage, version: release.version },
    dependencies: {
      database: db,
      redis: {
        driver: cache?.driver || 'unknown',
        status: cache?.redis || 'unknown',
      },
      cache: {
        hitRatePct,
        hit: hits,
        miss: misses,
        softRefresh: Number(stats.soft_refresh) || 0,
        bypass: Number(stats.bypass) || 0,
        errors: Number(stats.set_error) || 0,
      },
    },
    sockets,
    http,
    process: {
      uptimeSec: Math.round(process.uptime()),
      nodeVersion: process.version,
      rssMb: toMb(mem.rss),
      heapUsedMb: toMb(mem.heapUsed),
      heapTotalMb: toMb(mem.heapTotal),
    },
    host: {
      cpuCount: os.cpus()?.length || 1,
      loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
      freeMemMb: toMb(os.freemem()),
      totalMemMb: toMb(os.totalmem()),
    },
  };
};
