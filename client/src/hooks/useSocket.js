import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { initializeSocket } from '../api/socket';
import { queryKeys } from '../api/queryKeys';
import { useToast } from '../components/ui/Toast';

/**
 * Custom hook to manage socket connection and global real-time events.
 * Placed high up in the component tree (e.g., DashboardLayout).
 * Auth uses the HTTP-only cookie (withCredentials) — no localStorage JWT.
 */
export const useSocketManager = () => {
  const queryClient = useQueryClient();
  const { addToast } = useToast();
  const socketRef = useRef(null);

  useEffect(() => {
    if (localStorage.getItem('sessionActive') !== 'true') return;

    const socket = initializeSocket();
    socketRef.current = socket;

    socket.on('notification', (payload) => {
      addToast(payload.message, payload.type || 'info');
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });
    });

    socket.on('invalidate_query', (payload) => {
      if (payload.queryKey) {
        queryClient.invalidateQueries({ queryKey: payload.queryKey });
      }
    });

    socket.on('error', (err) => {
      console.error('[Socket Server Error]', err);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [queryClient, addToast]);

  return { socket: socketRef.current };
};
