import { io } from 'socket.io-client';

const API_URL = import.meta.env.VITE_API_URL?.replace('/api/v1', '') || 'http://localhost:7002';

let socket = null;

/**
 * Connect with credentials so the HTTP-only accessToken cookie is sent.
 * No JWT is read from localStorage.
 */
export const initializeSocket = () => {
  if (socket) {
    socket.disconnect();
  }

  socket = io(API_URL, {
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

  return socket;
};

export const getSocket = () => socket;
