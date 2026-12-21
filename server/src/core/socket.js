import { Server } from 'socket.io';
import env from '../config/env.js';
import { verifyAccessToken } from './jwt.js';
import { logger } from './logger.js';

let io;
let redisPubClient = null;
let redisSubClient = null;
/** (userId, examId) => Promise<boolean>; registered by the exam-table module. */
let examRoomAuthorizer = null;
/** Server-to-server events (delivered to every process via the Redis adapter). */
const serverEventHandlers = new Map();

export const onServerEvent = (name, handler) => {
  serverEventHandlers.set(name, handler);
  if (io) io.on(name, handler);
};

/** Runs `name` here and on every other process sharing the Redis adapter. */
export const emitServerEvent = (name, payload) => {
  const handler = serverEventHandlers.get(name);
  if (handler) handler(payload);
  if (io && redisPubClient) {
    try {
      io.serverSideEmit(name, payload);
    } catch (err) {
      logger.warn('[socket] serverSideEmit failed', { name, errMessage: err?.message });
    }
  }
};

export const setExamRoomAuthorizer = (fn) => {
  examRoomAuthorizer = typeof fn === 'function' ? fn : null;
};

export const examTableRoom = (examId) => `exam-table:${String(examId)}`;

const attachRedisAdapter = async (ioServer) => {
  if (env.CACHE_DRIVER !== 'redis') return;
  try {
    const [{ createAdapter }, { default: Redis }] = await Promise.all([
      import('@socket.io/redis-adapter'),
      import('ioredis'),
    ]);
    const opts = {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 3_000,
      retryStrategy: (times) => Math.min(times * 200, 2_000),
    };
    const pub = new Redis(env.REDIS_URL, opts);
    const sub = pub.duplicate();
    pub.on('error', (err) => logger.warn('[socket] Redis pub error', { errMessage: err?.message }));
    sub.on('error', (err) => logger.warn('[socket] Redis sub error', { errMessage: err?.message }));
    await Promise.all([pub.connect(), sub.connect()]);
    ioServer.adapter(createAdapter(pub, sub));
    redisPubClient = pub;
    redisSubClient = sub;
    logger.info('[socket] Redis adapter attached (multi-instance ready)');
  } catch (err) {
    logger.warn('[socket] Redis adapter unavailable — using in-memory adapter', {
      errMessage: err?.message,
    });
  }
};

const parseCookieHeader = (header = '') => {
  const out = {};
  String(header)
    .split(';')
    .forEach((part) => {
      const idx = part.indexOf('=');
      if (idx === -1) return;
      const key = part.slice(0, idx).trim();
      const value = part.slice(idx + 1).trim();
      if (key) out[key] = decodeURIComponent(value);
    });
  return out;
};

/**
 * Initializes the Socket.IO server.
 * @param {import('http').Server} httpServer
 */
export const initializeSocket = (httpServer, clientUrl) => {
  io = new Server(httpServer, {
    cors: {
      origin: clientUrl,
      credentials: true,
    },
  });

  // Attach Redis Pub/Sub adapter when CACHE_DRIVER=redis so rooms sync across Node workers.
  void attachRedisAdapter(io);
  serverEventHandlers.forEach((handler, name) => io.on(name, handler));

  // Prefer HTTP-only cookie; allow legacy handshake.auth.token during transition.
  io.use((socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers?.cookie);
      const token = cookies.accessToken || socket.handshake.auth?.token;
      if (!token) {
        return next(new Error('Authentication error: Token not provided'));
      }
      const user = verifyAccessToken(token);
      socket.user = user;
      next();
    } catch (err) {
      next(new Error('Authentication error: Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    logger.info(`[socket] User connected: ${socket.user.id} (Socket ID: ${socket.id})`);

    socket.data.userId = String(socket.user.id);
    socket.join(`user:${socket.user.id}`);
    socket.join(`role:${socket.user.role}`);

    socket.on('exam-table:join', async (payload) => {
      const examId = String(payload?.examId || '').trim();
      if (!examId || !examRoomAuthorizer) return;
      try {
        if (await examRoomAuthorizer(socket.user.id, examId)) {
          socket.join(examTableRoom(examId));
        }
      } catch (err) {
        logger.debug('[socket] exam-table:join denied', { examId, errMessage: err?.message });
      }
    });

    socket.on('exam-table:leave', (payload) => {
      const examId = String(payload?.examId || '').trim();
      if (examId) socket.leave(examTableRoom(examId));
    });

    socket.on('disconnect', () => {
      logger.info(`[socket] User disconnected: ${socket.user.id} (Socket ID: ${socket.id})`);
    });
  });

  return io;
};

/**
 * Returns the initialized Socket.IO instance.
 */
export const getIO = () => {
  if (!io) {
    throw new Error('Socket.io is not initialized!');
  }
  return io;
};

/**
 * Utility to emit an event to a specific user.
 */
export const notifyUser = (userId, eventName, payload) => {
  if (io) {
    io.to(`user:${userId}`).emit(eventName, payload);
  }
};

/**
 * Broadcast an exam-table mutation to users actively viewing that exam.
 */
export const emitExamTableEvent = (examId, payload) => {
  if (!io || !examId) return;
  io.to(examTableRoom(examId)).emit('exam-table:update', {
    ...payload,
    examId: String(examId),
    ts: Date.now(),
  });
};

/** Sockets in an exam room connected to this process only. */
export const fetchLocalExamRoomSockets = async (examId) => {
  if (!io || !examId) return [];
  return io.local.in(examTableRoom(examId)).fetchSockets();
};

export const closeSocket = async () => {
  try {
    await Promise.allSettled([
      redisPubClient?.quit?.(),
      redisSubClient?.quit?.(),
    ]);
  } finally {
    redisPubClient = null;
    redisSubClient = null;
  }
};
