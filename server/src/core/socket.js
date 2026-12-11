import { Server } from 'socket.io';
import { verifyAccessToken } from './jwt.js';
import { logger } from './logger.js';

let io;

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

    socket.join(`user:${socket.user.id}`);
    socket.join(`role:${socket.user.role}`);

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
