import { successResponse } from '../../../core/response.js';
import * as systemHealthService from './system-health.service.js';

/** GET /settings/system-health — super admin: live load, errors, users and dependencies. */
export const getSystemHealth = async (_req, res, next) => {
  try {
    return successResponse(res, await systemHealthService.getSystemHealthSnapshot(), 200);
  } catch (error) {
    next(error);
  }
};
