import { Router } from 'express';
import { notificationController } from './notification.controller.js';
import { requireAuth } from '../auth/auth.middleware.js';

const router = Router();

router.use(requireAuth);

router.get('/summary', notificationController.getSummary);
router.get('/', notificationController.getMine);
router.patch('/read-all', notificationController.markAllRead);
router.patch('/:id/read', notificationController.markRead);

export default router;
