/**
 * cluster.js — Multi-process entry (`pnpm --filter server start:cluster`).
 * The primary owns the port and routes each connection to a worker; Socket.IO
 * sessions stick to the worker that opened them. Workers run main.js.
 * Requires CACHE_DRIVER=redis so workers share cache, invalidation and socket rooms.
 */
import cluster from 'cluster';
import { availableParallelism } from 'os';
import { createServer } from 'http';
import { setupMaster } from '@socket.io/sticky';
import env from './config/env.js';
import { logger } from './core/logger.js';

const workerCount = () => {
  const raw = String(env.CLUSTER_WORKERS || 'auto').trim().toLowerCase();
  if (raw === 'auto') return availableParallelism();
  return Math.max(1, Number.parseInt(raw, 10) || 1);
};

if (cluster.isPrimary) {
  const count = workerCount();
  if (count > 1 && env.CACHE_DRIVER !== 'redis') {
    logger.error('[cluster] CACHE_DRIVER=redis is required for more than one worker');
    process.exit(1);
  }

  const httpServer = createServer();
  // "least-connection" only counts Socket.IO sessions, so plain API requests would all
  // land on the first worker. Round-robin spreads both; existing sessions stay sticky.
  setupMaster(httpServer, { loadBalancingMethod: 'round-robin' });
  cluster.setupPrimary({ serialization: 'advanced' });

  /** worker.id → stable index, so worker 0 (background jobs) is replaced as worker 0. */
  const indexOf = new Map();
  let shuttingDown = false;

  const fork = (index) => {
    const worker = cluster.fork({ CLUSTER_WORKER_INDEX: String(index) });
    indexOf.set(worker.id, index);
  };

  for (let i = 0; i < count; i += 1) fork(i);

  cluster.on('exit', (worker, code, signal) => {
    const index = indexOf.get(worker.id);
    indexOf.delete(worker.id);
    if (shuttingDown) {
      if (!indexOf.size) process.exit(0);
      return;
    }
    logger.warn(`[cluster] worker ${index} (pid ${worker.process.pid}) exited (${signal || code}); restarting`);
    setTimeout(() => fork(index), 1000);
  });

  httpServer.listen(env.PORT, () => {
    logger.info(`[cluster] primary ${process.pid} on http://localhost:${env.PORT} with ${count} workers`);
  });

  const stop = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`[cluster] ${signal} received — stopping workers`);
    httpServer.close();
    Object.values(cluster.workers || {}).forEach((w) => w?.process.kill('SIGTERM'));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
} else {
  await import('./main.js');
}
