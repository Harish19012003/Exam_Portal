import { notificationService } from './notification.service.js';

export const notificationController = {
  async getSummary(req, res, next) {
    try {
      const summary = await notificationService.getSummary(req.user.id);
      res.json(summary);
    } catch (err) {
      next(err);
    }
  },

  async getMine(req, res, next) {
    try {
      const notifications = await notificationService.getUserNotifications(req.user.id, req.query);
      res.json(notifications);
    } catch (err) {
      next(err);
    }
  },

  async markRead(req, res, next) {
    try {
      const { id } = req.params;
      await notificationService.markAsRead(id, req.user.id);
      res.json({ message: 'Notification marked as read' });
    } catch (err) {
      next(err);
    }
  },

  async markAllRead(req, res, next) {
    try {
      const result = await notificationService.markAllAsRead(req.user.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
};
