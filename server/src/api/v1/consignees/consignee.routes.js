import { Router } from 'express';
import * as consigneeController from './consignee.controller.js';
import { authenticate } from '../../../core/auth.middleware.js';
import { withAccess } from '../../../core/access.js';

const router = Router();

// Group permissions (table actions, columns, row rules) are checked in the controller.
router.use(authenticate, withAccess);

// Consignee table config: custom fields + Feature Builder settings.
// Static paths are declared before '/:id'.
router.get('/config', consigneeController.getConfig);
router.put('/config', consigneeController.saveConfig);

router.post('/import', consigneeController.importConsignees);
router.post('/delete', consigneeController.deleteConsignees);

router.get('/', consigneeController.listConsignees);
router.post('/', consigneeController.createConsignee);
router.get('/:id', consigneeController.getConsignee);
router.patch('/:id', consigneeController.updateConsignee);
router.put('/:id', consigneeController.updateConsignee);
router.delete('/:id', consigneeController.deleteConsignees);

export default router;
