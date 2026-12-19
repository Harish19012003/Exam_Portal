import { notificationRepository } from './notification.repository.js';
import { notifyUser } from '../../../core/socket.js';
import {
  cachedNotificationSummary,
  invalidateNotificationSummary,
} from './notification-summary.cache.js';

const parseInboxQuery = (query = {}) => {
  const unreadOnly = String(query.filter || query.unread || '').toLowerCase() === 'unread'
    || query.unread === '1'
    || query.unread === 'true';
  const type = String(query.type || '').trim();
  const limit = Number(query.limit) || 20;
  const cursor = String(query.cursor || '').trim();
  return { unreadOnly, type, limit, cursor };
};

const countsForUser = async (userId) => {
  const id = String(userId);
  const [unreadCount, totalCount] = await Promise.all([
    notificationRepository.countUnread(id),
    notificationRepository.countByUserId(id),
  ]);
  return {
    unreadCount: Number(unreadCount) || 0,
    totalCount: Number(totalCount) || 0,
  };
};

export const notificationService = {
  parseInboxQuery,

  async getSummary(userId) {
    return cachedNotificationSummary(String(userId), () => countsForUser(userId));
  },

  async getUserNotifications(userId, query = {}) {
    const id = String(userId);
    const page = await notificationRepository.findByUserId(id, parseInboxQuery(query));
    const counts = await countsForUser(id);
    return { ...page, ...counts };
  },

  async markAsRead(notificationId, userId) {
    const updated = await notificationRepository.markAsRead(notificationId, String(userId));
    if (updated) await invalidateNotificationSummary(String(userId));
    return updated;
  },

  async markAllAsRead(userId) {
    const updated = await notificationRepository.markAllAsRead(String(userId));
    await invalidateNotificationSummary(String(userId));
    return { updated: Number(updated) || 0 };
  },

  async createNotification(userId, type, message) {
    // Notification PK is a Mongo ObjectId; a UUID cannot be stored as `_id`.
    const row = await notificationRepository.create({
      user_id: String(userId),
      type,
      message,
      is_read: false,
    });
    const id = String(row.id ?? row._id);
    await invalidateNotificationSummary(String(userId));

    notifyUser(String(userId), 'notification', {
      id,
      type,
      message,
    });

    return id;
  },
};
