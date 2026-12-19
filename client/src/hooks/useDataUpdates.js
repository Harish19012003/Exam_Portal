import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';

const normalizeInboxPage = (data) => {
  if (Array.isArray(data)) {
    return {
      items: data,
      nextCursor: null,
      hasMore: false,
    };
  }
  return {
    items: Array.isArray(data?.items) ? data.items : [],
    nextCursor: data?.nextCursor || null,
    hasMore: Boolean(data?.hasMore),
    unreadCount: data?.unreadCount,
    totalCount: data?.totalCount,
  };
};

const syncSummaryFromPage = (queryClient, page) => {
  if (page?.unreadCount == null && page?.totalCount == null) return;
  queryClient.setQueryData(queryKeys.notifications.summary(), (prev) => ({
    unreadCount: Number(page.unreadCount ?? prev?.unreadCount) || 0,
    totalCount: Number(page.totalCount ?? prev?.totalCount) || 0,
  }));
};

export const useNotificationSummary = (options = {}) =>
  useQuery({
    queryKey: queryKeys.notifications.summary(),
    queryFn: async () => {
      const { data } = await apiClient.get('/notifications/summary');
      return {
        unreadCount: Number(data?.unreadCount) || 0,
        totalCount: Number(data?.totalCount) || 0,
      };
    },
    ...options,
  });

export const useNotifications = ({
  enabled = true,
  filter = 'all',
  type = '',
  limit = 50,
} = {}) =>
  useQuery({
    queryKey: queryKeys.notifications.list(filter, type, limit),
    enabled,
    queryFn: async () => {
      const { data } = await apiClient.get('/notifications', {
        params: {
          filter,
          type: type || undefined,
          limit,
        },
      });
      return normalizeInboxPage(data).items;
    },
  });

export const useNotificationInbox = ({
  enabled = true,
  filter = 'all',
  limit = 20,
} = {}) => {
  const queryClient = useQueryClient();
  return useInfiniteQuery({
    queryKey: queryKeys.notifications.inbox(filter, limit),
    enabled,
    initialPageParam: null,
    queryFn: async ({ pageParam }) => {
      const { data } = await apiClient.get('/notifications', {
        params: {
          filter,
          limit,
          cursor: pageParam || undefined,
        },
      });
      const page = normalizeInboxPage(data);
      if (!pageParam) syncSummaryFromPage(queryClient, page);
      return page;
    },
    getNextPageParam: (lastPage) => (lastPage?.hasMore ? lastPage.nextCursor : undefined),
  });
};

const invalidateNotifications = (queryClient) =>
  queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all });

export const useMarkNotificationRead = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { data } = await apiClient.patch(`/notifications/${id}/read`);
      return data;
    },
    onSuccess: () => invalidateNotifications(queryClient),
  });
};

export const useMarkAllNotificationsRead = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.patch('/notifications/read-all');
      return data;
    },
    onSuccess: () => invalidateNotifications(queryClient),
  });
};

export const useAnnouncements = () => {
  return useQuery({
    queryKey: ['announcements'],
    queryFn: async () => {
      const { data } = await apiClient.get('/announcements');
      return data;
    },
  });
};
