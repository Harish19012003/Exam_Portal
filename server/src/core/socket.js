import { Server } from 'socket.io';
import env from '../config/env.js';
import { verifyAccessToken } from './jwt.js';
import { logger } from './logger.js';

let io;
let redisPubClient = null;
let redisSubClient = null;
/** (userId, examId) => Promise<boolean | object | null>; registered by the exam-table module. */
let examRoomAuthorizer = null;
/** Server-to-server events (delivered to every process via the Redis adapter). */
const serverEventHandlers = new Map();
/** In-memory local presence: examId -> Map<socketId, viewerInfo>. */
const examRoomPresence = new Map();
/** Coalescing timers per examId so join/leave bursts emit once. */
const presenceTimers = new Map();
const PRESENCE_COALESCE_MS = 200;

const dedupeViewers = (list) => {
  const byId = new Map();
  for (const v of list) {
    if (!v || !v.id) continue;
    const key = String(v.id);
    if (!byId.has(key)) {
      byId.set(key, {
        id: key,
        name: String(v.name || 'User'),
        email: String(v.email || ''),
        role: String(v.role || ''),
        avatarUrl: String(v.avatarUrl || ''),
      });
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
};

const presenceKey = (examId, view = 'default') => `${String(examId)}:${String(view || 'default')}`;

const broadcastExamPresence = async (examId, view = 'default') => {
  if (!io || !examId) return;
  const key = presenceKey(examId, view);
  const room = examTablePresenceRoom(examId, view);
  try {
    let viewers;
    if (redisPubClient) {
      const sockets = await io.in(room).fetchSockets();
      viewers = dedupeViewers(sockets.map((s) => s.data?.viewer).filter(Boolean));
    } else {
      const localMap = examRoomPresence.get(key);
      viewers = localMap ? dedupeViewers(localMap.values()) : [];
    }
    io.to(room).emit('exam-table:presence', {
      examId: String(examId),
      view: String(view || 'default'),
      users: viewers,
      ts: Date.now(),
    });
  } catch (err) {
    logger.debug('[socket] presence broadcast failed', { examId, view, errMessage: err?.message });
  }
};

const schedulePresenceBroadcast = (examId, view = 'default') => {
  const id = String(examId || '').trim();
  const v = String(view || 'default').trim() || 'default';
  if (!id || !io) return;
  const key = presenceKey(id, v);
  if (presenceTimers.has(key)) return;
  const timer = setTimeout(() => {
    presenceTimers.delete(key);
    void broadcastExamPresence(id, v);
  }, PRESENCE_COALESCE_MS);
  if (typeof timer.unref === 'function') timer.unref();
  presenceTimers.set(key, timer);
};

const removeSocketFromExamPresence = (socket, examId, view = 'default') => {
  const key = presenceKey(examId, view);
  const roomMap = examRoomPresence.get(key);
  if (!roomMap) return false;
  const removed = roomMap.delete(socket.id);
  if (roomMap.size === 0) examRoomPresence.delete(key);
  return removed;
};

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
export const examTablePresenceRoom = (examId, view = 'default') =>
  `exam-table-presence:${String(examId)}:${String(view || 'default')}`;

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
    socket.data.presenceRooms = new Map(); // key -> { examId, view }
    // Latest join token per room; a leave or a newer join makes an in-flight join stale.
    socket.data.joinTokens = new Map();
    socket.join(`user:${socket.user.id}`);
    socket.join(`role:${socket.user.role}`);

    socket.on('exam-table:join', async (payload) => {
      const examId = String(payload?.examId || '').trim();
      const view = String(payload?.view || '').trim() || 'default';
      if (!examId || !examRoomAuthorizer) return;
      const key = presenceKey(examId, view);
      const token = Symbol(key);
      socket.data.joinTokens.set(key, token);
      try {
        const authorized = await examRoomAuthorizer(socket.user.id, examId);
        if (!authorized) return;
        if (!socket.connected || socket.data.joinTokens.get(key) !== token) return;
        const viewer =
          typeof authorized === 'object'
            ? authorized
            : {
                id: String(socket.user.id),
                name: 'User',
                email: '',
                role: String(socket.user.role || ''),
                avatarUrl: '',
              };
        socket.data.viewer = viewer;
        socket.join(examTableRoom(examId));

        socket.data.presenceRooms.set(key, { examId, view });
        socket.join(examTablePresenceRoom(examId, view));
        if (!examRoomPresence.has(key)) examRoomPresence.set(key, new Map());
        examRoomPresence.get(key).set(socket.id, viewer);
        schedulePresenceBroadcast(examId, view);
      } catch (err) {
        logger.debug('[socket] exam-table:join denied', { examId, errMessage: err?.message });
      }
    });

    socket.on('exam-table:leave', (payload) => {
      const examId = String(payload?.examId || '').trim();
      const view = String(payload?.view || '').trim() || 'default';
      if (!examId) return;
      const key = presenceKey(examId, view);
      socket.data.joinTokens.delete(key);
      socket.leave(examTablePresenceRoom(examId, view));
      socket.data.presenceRooms.delete(key);
      if (removeSocketFromExamPresence(socket, examId, view)) {
        schedulePresenceBroadcast(examId, view);
      }
      // Only leave the shared exam row-updates room if no other views of this exam remain on this socket.
      const stillInExam = [...socket.data.presenceRooms.values()].some((r) => r.examId === examId);
      if (!stillInExam) {
        socket.leave(examTableRoom(examId));
      }
    });

    socket.on('disconnecting', () => {
      socket.data.joinTokens.clear();
      if (socket.data.presenceRooms?.size) {
        for (const { examId, view } of socket.data.presenceRooms.values()) {
          if (removeSocketFromExamPresence(socket, examId, view)) {
            schedulePresenceBroadcast(examId, view);
          }
        }
        socket.data.presenceRooms.clear();
      }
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

/** Health must never stall on other instances: socket.io's cross-node lookup waits 5s by default. */
const HEALTH_SOCKET_LOOKUP_TIMEOUT_MS = 800;

const withTimeout = (promise, ms) => {
  let timer = null;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

/**
 * Platform-wide active users & socket counts. Tries all instances via the Redis adapter, but
 * falls back to this instance's sockets if other nodes are slow or silent.
 */
export const getSocketHealth = async () => {
  if (!io) return { activeUsers: 0, connections: 0, examRooms: 0 };
  const sockets =
    (await withTimeout(io.fetchSockets(), HEALTH_SOCKET_LOOKUP_TIMEOUT_MS)) ??
    (await io.local.fetchSockets());
  const userIds = new Set();
  const examRooms = new Set();
  for (const s of sockets) {
    const uid = s.data?.userId || s.data?.user?.id || s.user?.id;
    if (uid) userIds.add(String(uid));
    if (s.rooms) {
      for (const room of s.rooms) {
        if (typeof room === 'string' && room.startsWith('exam-table:')) {
          examRooms.add(room);
        }
      }
    }
  }
  return {
    activeUsers: userIds.size,
    connections: sockets.length,
    examRooms: examRooms.size,
  };
};

export const closeSocket = async () => {
  for (const timer of presenceTimers.values()) clearTimeout(timer);
  presenceTimers.clear();
  examRoomPresence.clear();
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
