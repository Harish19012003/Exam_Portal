import { Router } from 'express';
import * as locationController from './location.controller.js';
import { authenticate } from '../../../core/auth.middleware.js';
import { withAccess } from '../../../core/access.js';

const router = Router();

router.use(authenticate, withAccess);

router.get('/config', locationController.getConfig);
router.put('/config', locationController.saveConfig);

router.post('/import', locationController.importLocations);
router.post('/delete', locationController.deleteLocations);

router.get('/', locationController.listLocations);
router.post('/', locationController.createLocation);
router.get('/:id', locationController.getLocation);
router.patch('/:id', locationController.updateLocation);
router.put('/:id', locationController.updateLocation);
router.delete('/:id', locationController.deleteLocations);

export default router;
