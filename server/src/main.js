/**
 * main.js — Application entry point.
 * Boots the HTTP server and attaches Socket.IO.
 */
import cluster from 'cluster';
import { createServer } from 'http';
import * as Sentry from '@sentry/node';
import { setupWorker } from '@socket.io/sticky';
import app from './app.js';
import env from './config/env.js';
import { logger } from './core/logger.js';
import { testConnection, closeOrm } from './database/connection.js';
import { initializeSocket, closeSocket } from './core/socket.js';
import { startSeqViewSyncJob, stopSeqViewSyncJob } from './jobs/seq-view-sync.job.js';
import { startDeviceSyncJob, stopDeviceSyncJob } from './jobs/device-sync.job.js';
import { closeRedis } from './core/cache/index.js';
import { closeInvalidationBus, startInvalidationBus } from './core/cache/invalidation-bus.js';
import { warmTableCaches } from './api/v1/exam-tables/exam-table.service.js';

const PORT = env.PORT;
/** Under cluster.js the primary owns the port and hands connections to this worker. */
const isClusterWorker = cluster.isWorker;
const runsBackgroundJobs =
  env.RUN_BACKGROUND_JOBS && (!isClusterWorker || process.env.CLUSTER_WORKER_INDEX === '0');

const httpServer = createServer(app);

async function bootstrap() {
  try {
    // 1. Test database connection
    await testConnection();
    await startInvalidationBus();

    // 2. Attach Socket.IO
    const io = initializeSocket(httpServer, env.CLIENT_URL);

    // 3. Start server
    if (isClusterWorker) {
      setupWorker(io);
      logger.info(
        `[server] Worker ${process.env.CLUSTER_WORKER_INDEX} (pid ${process.pid}) ready` +
          (runsBackgroundJobs ? ' — runs background jobs' : ''),
      );
    } else {
      httpServer.listen(PORT, () => {
        logger.info(`[server] Running on http://localhost:${PORT}`);
        logger.info(`[server] Environment: ${env.NODE_ENV}`);
      });
    }

    if (!runsBackgroundJobs) return;

    // 4. Background jobs
    startSeqViewSyncJob();
    startDeviceSyncJob();

    // 5. Prefetch Today / Last-7 table + rows into Redis (CACHE_WARM_ON_BOOT)
    warmTableCaches().catch((err) => {
      logger.warn('[cache] warm on boot failed', { errMessage: err?.message });
    });
  } catch (error) {
    logger.error('Failed to start server', error);
    process.exit(1);
  }
}

// Graceful shutdown handling
let isShuttingDown = false;
const shutdown = (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  stopSeqViewSyncJob();
  stopDeviceSyncJob();
  logger.info(`[server] ${signal} received — shutting down gracefully`);

  // Close all open keep-alive and websocket connections immediately
  if (typeof httpServer.closeAllConnections === 'function') {
    httpServer.closeAllConnections();
  }

  httpServer.close(async () => {
    logger.info('[server] HTTP server closed');
    try {
      await closeSocket();
    } catch {
      // ignore
    }
    try {
      await closeInvalidationBus();
    } catch {
      // ignore
    }
    try {
      await closeRedis();
    } catch {
      // ignore
    }
    try {
      await closeOrm();
    } catch {
      // ignore
    }
    try {
      await Sentry.flush(2000);
    } catch {
      // ignore
    }
    process.exit(0);
  });

  // Force exit after 1 second if connections are stubborn
  setTimeout(() => {
    logger.warn('[server] Forcefully exiting after shutdown timeout');
    process.exit(0);
  }, 1000).unref();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGUSR2', () => shutdown('SIGUSR2'));

bootstrap();
