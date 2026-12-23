import os from 'node:os';
import { statfs } from 'node:fs/promises';
import { getDb, getEm, getOrm } from '../../../database/connection.js';
import { Exam } from '../../../database/entities/Exam.js';
import { ExamRow } from '../../../database/entities/ExamRow.js';
import { AuditLog } from '../../../database/entities/AuditLog.js';
import { SystemSetting } from '../../../database/entities/SystemSetting.js';
import env from '../../../config/env.js';
import { getCacheHealth } from '../../../core/cache/index.js';
import { getRedisMemory } from '../../../core/cache/redis-client.js';
import { getSocketHealth } from '../../../core/socket.js';
import { getHttpMetricsSnapshot } from '../../../core/metrics.js';
import { getPlatformRelease } from './platform-release.service.js';
import { getHostMemory } from './host-memory.js';

const toMb = (bytes) => Math.round((Number(bytes) || 0) / (1024 * 1024));
const toMbDecimal = (bytes) => Number(((Number(bytes) || 0) / (1024 * 1024)).toFixed(1));
const toGb = (bytes) => Number(((Number(bytes) || 0) / (1024 ** 3)).toFixed(1));

let lastCpuUsage = process.cpuUsage();
let lastCpuTimeNs = process.hrtime.bigint();
let processCpuPct = 0;
const MAX_CPU_HISTORY = 24; // last 2 minutes at 5s intervals
const cpuHistory = [0];

const sampleProcessCpu = () => {
  const nowNs = process.hrtime.bigint();
  const elapsedUs = Number(nowNs - lastCpuTimeNs) / 1000;
  if (elapsedUs <= 0) return;
  const diff = process.cpuUsage(lastCpuUsage);
  const totalCpuUs = (diff.user || 0) + (diff.system || 0);
  processCpuPct = Number(((totalCpuUs / elapsedUs) * 100).toFixed(1));
  cpuHistory.push(processCpuPct);
  if (cpuHistory.length > MAX_CPU_HISTORY) cpuHistory.shift();
  lastCpuUsage = process.cpuUsage();
  lastCpuTimeNs = nowNs;
};

const cpuTimer = setInterval(sampleProcessCpu, 5000);
if (typeof cpuTimer.unref === 'function') cpuTimer.unref();

const checkDatabase = async () => {
  const start = process.hrtime.bigint();
  try {
    const orm = getOrm();
    const ok = await orm.isConnected();
    const db = getDb();
    await db.command({ ping: 1 });
    const latencyMs = Math.round(Number(process.hrtime.bigint() - start) / 1e6);
    let details = null;
    try {
      const stats = await db.stats();
      const fsTotal = Number(stats?.fsTotalSize) || 0;
      const fsUsed = Number(stats?.fsUsedSize) || 0;
      const quotaGb = env.MONGO_STORAGE_LIMIT_GB;
      // Prefer the real disk figures (self-hosted MongoDB). Atlas hides them, so fall back to
      // the configured plan quota against the space the data and indexes take up.
      let storageFree = { source: null, totalGb: null, freeGb: null, freePct: null };
      if (fsTotal > 0) {
        const fsFree = Math.max(0, fsTotal - fsUsed);
        storageFree = {
          source: 'disk',
          totalGb: toGb(fsTotal),
          freeGb: toGb(fsFree),
          freePct: Number(((fsFree / fsTotal) * 100).toFixed(1)),
        };
      } else if (quotaGb) {
        const quotaBytes = quotaGb * 1024 ** 3;
        const usedBytes = (Number(stats?.storageSize) || 0) + (Number(stats?.indexSize) || 0);
        const freeBytes = Math.max(0, quotaBytes - usedBytes);
        storageFree = {
          source: 'quota',
          totalGb: quotaGb,
          freeGb: toGb(freeBytes),
          freePct: Number(((freeBytes / quotaBytes) * 100).toFixed(1)),
        };
      }
      details = {
        dbName: stats?.db || db.databaseName || '',
        collections: Number(stats?.collections) || 0,
        objects: Number(stats?.objects) || 0,
        dataSizeMb: toMbDecimal(stats?.dataSize),
        storageSizeMb: toMbDecimal(stats?.storageSize),
        indexSizeMb: toMbDecimal(stats?.indexSize),
        storageSource: storageFree.source,
        diskTotalGb: storageFree.totalGb,
        diskFreeGb: storageFree.freeGb,
        diskFreePct: storageFree.freePct,
      };
    } catch {
      details = null;
    }
    return { status: ok ? 'ok' : 'down', latencyMs, details };
  } catch (err) {
    return {
      status: 'down',
      latencyMs: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
      error: err?.message || 'Database check failed',
      details: null,
    };
  }
};

const checkExamActivity = async () => {
  try {
    const em = getEm();
    const now = Date.now();
    const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000);
    const oneHourAgo = new Date(now - 60 * 60 * 1000);
    const [totalExams, totalExamRows, rowsUpdated24h, auditEvents1h] = await Promise.all([
      em.count(Exam),
      em.count(ExamRow),
      em.count(ExamRow, { sys_updated_at: { $gte: oneDayAgo } }),
      em.count(AuditLog, { created_at: { $gte: oneHourAgo } }),
    ]);
    return { totalExams, totalExamRows, rowsUpdated24h, auditEvents1h };
  } catch {
    return { totalExams: 0, totalExamRows: 0, rowsUpdated24h: 0, auditEvents1h: 0 };
  }
};

const checkLastBackup = async () => {
  try {
    const em = getEm();
    const setting = await em.findOne(SystemSetting, { setting_key: 'last_backup_at' });
    const raw = setting?.setting_value ?? process.env.LAST_BACKUP_AT ?? null;
    const rawStr = typeof raw === 'object' && raw !== null ? raw.timestamp || raw.at || null : raw;
    if (!rawStr) {
      return { lastBackupAt: null, ageHours: null, status: 'unconfigured' };
    }
    const parsed = new Date(rawStr);
    if (Number.isNaN(parsed.getTime())) {
      return { lastBackupAt: null, ageHours: null, status: 'unconfigured' };
    }
    const ageHours = Number(((Date.now() - parsed.getTime()) / (1000 * 60 * 60)).toFixed(1));
    const status = ageHours > 48 ? 'stale' : ageHours > 24 ? 'warn' : 'ok';
    return { lastBackupAt: parsed.toISOString(), ageHours, status };
  } catch {
    return { lastBackupAt: null, ageHours: null, status: 'unconfigured' };
  }
};

const checkCache = async () => {
  const start = process.hrtime.bigint();
  try {
    const res = await getCacheHealth();
    const latencyMs = Math.round(Number(process.hrtime.bigint() - start) / 1e6);
    return { ...res, latencyMs };
  } catch {
    return {
      driver: 'unknown',
      redis: 'down',
      stats: {},
      l1Size: 0,
      latencyMs: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
    };
  }
};

const checkStorage = async () => {
  try {
    const s = await statfs(process.cwd());
    const bsize = Number(s.bsize) || 0;
    const totalBytes = bsize * (Number(s.blocks) || 0);
    const freeBytes = bsize * (Number(s.bavail ?? s.bfree) || 0);
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    const usedPct = totalBytes > 0 ? Number(((usedBytes / totalBytes) * 100).toFixed(1)) : 0;
    return {
      totalGb: toGb(totalBytes),
      usedGb: toGb(usedBytes),
      freeGb: toGb(freeBytes),
      usedPct,
    };
  } catch {
    return null;
  }
};

export const getSystemHealthSnapshot = async () => {
  const [db, cache, redisMemory, sockets, http, release, storage, examActivity, backup, hostMem] = await Promise.all([
    checkDatabase(),
    checkCache(),
    getRedisMemory(env).catch(() => null),
    getSocketHealth().catch(() => ({ activeUsers: 0, connections: 0, examRooms: 0 })),
    getHttpMetricsSnapshot(),
    getPlatformRelease().catch(() => ({ stage: 'unknown', version: '' })),
    checkStorage(),
    checkExamActivity(),
    checkLastBackup(),
    getHostMemory(),
  ]);

  const mem = process.memoryUsage();
  const stats = cache?.stats || {};
  const hits = Number(stats.hit) || 0;
  const misses = Number(stats.miss) || 0;
  const hitRatePct = hits + misses > 0 ? Number(((hits / (hits + misses)) * 100).toFixed(1)) : null;

  const memUsedPct = hostMem.usedPct;

  const alerts = [];
  if (db.status !== 'ok') alerts.push({ level: 'critical', message: 'MongoDB is disconnected' });
  if (cache?.redis === 'down') alerts.push({ level: 'critical', message: 'Redis is disconnected' });
  if (http.last5m.requests >= 10 && http.last5m.errorRatePct >= 5) {
    alerts.push({
      level: 'critical',
      message: `High 5xx error rate (${http.last5m.errorRatePct}% in last 5m)`,
    });
  }
  const mongoFreePct = db.details?.diskFreePct;
  if (mongoFreePct != null && mongoFreePct <= 5) {
    alerts.push({ level: 'critical', message: `MongoDB storage almost full (${db.details.diskFreeGb} GB free)` });
  } else if (mongoFreePct != null && mongoFreePct <= 10) {
    alerts.push({ level: 'warn', message: `MongoDB storage low (${db.details.diskFreeGb} GB free)` });
  }
  if (redisMemory?.usedPct != null && redisMemory.limitType === 'maxmemory') {
    if (redisMemory.usedPct >= 95) {
      alerts.push({ level: 'critical', message: `Redis memory nearly full (${redisMemory.usedPct}% of maxmemory)` });
    } else if (redisMemory.usedPct >= 80) {
      alerts.push({ level: 'warn', message: `Redis memory high (${redisMemory.usedPct}% of maxmemory)` });
    }
  }
  if (storage && storage.usedPct >= 95) {
    alerts.push({ level: 'critical', message: `Disk storage critical (${storage.usedPct}% used)` });
  } else if (storage && storage.usedPct >= 90) {
    alerts.push({ level: 'warn', message: `Disk storage high (${storage.usedPct}% used)` });
  }
  if (memUsedPct >= 95) {
    alerts.push({ level: 'critical', message: `Host memory critical (${memUsedPct}% used)` });
  } else if (memUsedPct >= 90) {
    alerts.push({ level: 'warn', message: `Host memory high (${memUsedPct}% used)` });
  }
  if ((http.eventLoopLagMs || 0) >= 200) {
    alerts.push({ level: 'warn', message: `High event loop lag (${http.eventLoopLagMs} ms)` });
  }
  if ((http.latency?.p95Ms || 0) >= 1500) {
    alerts.push({ level: 'warn', message: `High p95 API latency (${http.latency.p95Ms} ms)` });
  }
  if (backup?.status === 'stale') {
    alerts.push({ level: 'warn', message: `Last backup is ${backup.ageHours}h old` });
  }

  const hasCritical = alerts.some((a) => a.level === 'critical');
  const hasWarn = alerts.some((a) => a.level === 'warn');
  const status = hasCritical ? 'degraded' : hasWarn ? 'warning' : 'ok';

  return {
    status,
    alerts,
    timestamp: new Date().toISOString(),
    release: { stage: release.stage, version: release.version },
    dependencies: {
      database: db,
      redis: {
        driver: cache?.driver || 'unknown',
        status: cache?.redis || 'unknown',
        latencyMs: cache?.redis === 'ok' ? cache?.latencyMs ?? 0 : null,
        memory: redisMemory,
      },
      cache: {
        hitRatePct,
        hit: hits,
        miss: misses,
        softRefresh: Number(stats.soft_refresh) || 0,
        bypass: Number(stats.bypass) || 0,
        errors: Number(stats.set_error) || 0,
        l1Size: Number(cache?.l1Size) || 0,
      },
    },
    sockets,
    http,
    examActivity: {
      ...examActivity,
      activeExamRooms: sockets?.examRooms ?? 0,
    },
    backup,
    process: {
      uptimeSec: Math.round(process.uptime()),
      nodeVersion: process.version,
      rssMb: toMb(mem.rss),
      heapUsedMb: toMb(mem.heapUsed),
      heapTotalMb: toMb(mem.heapTotal),
      cpuPct: processCpuPct,
      cpuHistory: [...cpuHistory],
    },
    host: {
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      cpuCount: os.cpus()?.length || 1,
      loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
      freeMemMb: toMb(hostMem.availableBytes),
      usedMemMb: toMb(hostMem.usedBytes),
      totalMemMb: toMb(hostMem.totalBytes),
      memUsedPct,
      memSource: hostMem.source,
      storage,
    },
  };
};
