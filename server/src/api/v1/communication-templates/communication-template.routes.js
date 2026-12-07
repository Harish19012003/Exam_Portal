import { Router } from 'express';
import * as controller from './communication-template.controller.js';
import { authenticate } from '../../../core/auth.middleware.js';
import { withAccess, requirePage } from '../../../core/access.js';

const router = Router();

// Settings → Communication Templates: people with the Settings page right.
router.use(authenticate, withAccess, requirePage('settings'));

router.get('/', controller.list);
router.post('/', controller.create);
router.get('/:id', controller.get);
router.put('/:id', controller.update);
router.patch('/:id/archived', controller.setArchived);
router.delete('/:id', controller.remove);

export default router;
