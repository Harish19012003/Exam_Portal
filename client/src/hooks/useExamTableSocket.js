import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { onSocketReady } from '../api/socket';
import { queryKeys } from '../api/queryKeys';

/**
 * Subscribes the active Exam Explore table to live Socket.IO updates for `examId`.
 *
 * Designed for 200+ concurrent users on the same table:
 * - Single row/cell edits (`row:updated`) patch React Query row caches in-place
 *   with zero HTTP refetches (instant UI update, zero thundering herd).
 * - Row deletes (`rows:deleted` with ids) remove rows in-place and schedule a
 *   jittered invalidation so pagination totals stay accurate.
 * - Bulk edits, imports, creates, and table config changes use debounced + jittered
 *   invalidation so 200 clients don't hit the API in the same millisecond.
 */
export const useExamTableSocket = (examId) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    const id = String(examId || '').trim();
    if (!id) return undefined;

    let rowsTimer = null;
    let tableTimer = null;
    let activeSocket = null;

    const scheduleRowsRefresh = () => {
      if (rowsTimer) clearTimeout(rowsTimer);
      const delay = 200 + Math.floor(Math.random() * 500);
      rowsTimer = setTimeout(() => {
        rowsTimer = null;
        queryClient.invalidateQueries({ queryKey: [...queryKeys.exams.all, 'rows', id] });
        queryClient.invalidateQueries({ queryKey: [...queryKeys.exams.all, 'row-facets', id] });
      }, delay);
    };

    const scheduleTableRefresh = () => {
      if (tableTimer) clearTimeout(tableTimer);
      const delay = 200 + Math.floor(Math.random() * 500);
      tableTimer = setTimeout(() => {
        tableTimer = null;
        queryClient.invalidateQueries({ queryKey: [...queryKeys.exams.all, 'table', id] });
      }, delay);
    };

    const handleUpdate = (payload) => {
      if (!payload || String(payload.examId || '') !== id) return;

      if (payload.kind === 'row:updated' && payload.rowId) {
        const targetId = String(payload.rowId);
        const patch = payload.values && typeof payload.values === 'object' ? payload.values : null;
        if (!patch) return;

        queryClient.setQueriesData(
          { queryKey: [...queryKeys.exams.all, 'rows', id] },
          (prev) => {
            if (!prev || !Array.isArray(prev.rows)) return prev;
            let changed = false;
            const nextRows = prev.rows.map((row) => {
              if (String(row?.id || '') !== targetId) return row;
              changed = true;
              return {
                ...row,
                values: { ...(row.values || {}), ...patch },
                ...(payload.updatedAt ? { updatedAt: payload.updatedAt } : {}),
              };
            });
            return changed ? { ...prev, rows: nextRows } : prev;
          },
        );
        return;
      }

      if (payload.kind === 'rows:deleted' && !payload.all && Array.isArray(payload.ids) && payload.ids.length) {
        const deletedSet = new Set(payload.ids.map(String));
        queryClient.setQueriesData(
          { queryKey: [...queryKeys.exams.all, 'rows', id] },
          (prev) => {
            if (!prev || !Array.isArray(prev.rows)) return prev;
            const nextRows = prev.rows.filter((row) => !deletedSet.has(String(row?.id || '')));
            if (nextRows.length === prev.rows.length) return prev;
            const removed = prev.rows.length - nextRows.length;
            return {
              ...prev,
              rows: nextRows,
              total: typeof prev.total === 'number' ? Math.max(0, prev.total - removed) : prev.total,
            };
          },
        );
        scheduleRowsRefresh();
        return;
      }

      if (payload.kind === 'table:config') {
        scheduleTableRefresh();
        scheduleRowsRefresh();
        return;
      }

      // row:created, rows:changed, rows:deleted (all)
      scheduleRowsRefresh();
    };

    const joinRoom = () => {
      if (activeSocket?.connected) {
        activeSocket.emit('exam-table:join', { examId: id });
      }
    };

    const detach = (sock) => {
      if (!sock) return;
      sock.off('connect', joinRoom);
      sock.off('exam-table:update', handleUpdate);
      if (sock.connected) {
        sock.emit('exam-table:leave', { examId: id });
      }
    };

    const unsubscribe = onSocketReady((sock) => {
      if (activeSocket && activeSocket !== sock) {
        detach(activeSocket);
      }
      activeSocket = sock;
      sock.on('connect', joinRoom);
      sock.on('exam-table:update', handleUpdate);
      joinRoom();
    });

    return () => {
      if (rowsTimer) clearTimeout(rowsTimer);
      if (tableTimer) clearTimeout(tableTimer);
      unsubscribe();
      detach(activeSocket);
      activeSocket = null;
    };
  }, [examId, queryClient]);
};
