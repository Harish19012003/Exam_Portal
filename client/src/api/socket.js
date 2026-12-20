import { io } from 'socket.io-client';

/**
 * Prefer same-origin in the browser (Vite proxies `/socket.io` → :7002 in dev).
 * VITE_WS_URL overrides when the realtime server is on a different host.
 */
const resolveWsUrl = () => {
  if (import.meta.env.VITE_WS_URL) return import.meta.env.VITE_WS_URL;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost:7002';
};

let socket = null;
const readyListeners = new Set();

/**
 * Subscribe to the active socket instance (fires immediately if already created,
 * and again if initializeSocket() creates a new instance).
 */
export const onSocketReady = (listener) => {
  if (typeof listener !== 'function') return () => {};
  readyListeners.add(listener);
  if (socket) listener(socket);
  return () => {
    readyListeners.delete(listener);
  };
};

/**
 * Connect with credentials so the HTTP-only accessToken cookie is sent.
 * No JWT is read from localStorage.
 */
export const initializeSocket = () => {
  if (socket) {
    socket.disconnect();
  }

  socket = io(resolveWsUrl(), {
    withCredentials: true,
    transports: ['websocket', 'polling'],
  });

  socket.on('connect', () => {
    console.log('[socket] Connected to realtime server');
  });

  socket.on('disconnect', () => {
    console.log('[socket] Disconnected from realtime server');
  });

  socket.on('connect_error', (error) => {
    console.error('[socket] Connection Error:', error.message);
  });

  readyListeners.forEach((fn) => {
    try {
      fn(socket);
    } catch {
      // ignore listener errors
    }
  });

  return socket;
};

export const getSocket = () => socket;
