import { successResponse } from '../../../core/response.js';
import { auditService } from '../../../services/audit.service.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import {
  getAiCallingPortalSettings,
  pullAiCallingRows,
  pushAiCallingRows,
  saveAiCallingPortalSettings,
  startAiCallingPortalSync,
} from './ai-calling-portal.service.js';

// Start the on-save / scheduled listeners once the API loads.
startAiCallingPortalSync();

/** GET /settings/ai-calling-portal */
export const getSettings = async (_req, res, next) => {
  try {
    return successResponse(res, await getAiCallingPortalSettings(), 200);
  } catch (error) {
    next(error);
  }
};

/** PUT /settings/ai-calling-portal */
export const putSettings = async (req, res, next) => {
  try {
    const view = await saveAiCallingPortalSettings(req.body, req.user?.id);
    await auditService.logAction({
      userId: req.user?.id,
      action: 'ai_calling.portal.update',
      resourceType: 'integration',
      resourceId: 'ai_calling_portal',
      newData: { fields: Object.keys(req.body || {}).filter((k) => k !== 'api_key') },
      ipAddress: req.ip,
      userAgent: req.get('user-agent') || null,
    });
    return successResponse(res, view, 200);
  } catch (error) {
    next(error);
  }
};

/** POST /settings/ai-calling-portal/push  { exam_id } */
export const pushNow = async (req, res, next) => {
  try {
    const examId = String(req.body?.exam_id || '').trim();
    if (!examId) throw new AppError('exam_id is required', 400, ERROR_CODES.VALIDATION_ERROR);
    const result = await pushAiCallingRows(examId, { source: 'manual' });
    return successResponse(res, result, 200);
  } catch (error) {
    next(error);
  }
};

/** POST /settings/ai-calling-portal/pull  { exam_id } */
export const pullNow = async (req, res, next) => {
  try {
    const examId = String(req.body?.exam_id || '').trim();
    if (!examId) throw new AppError('exam_id is required', 400, ERROR_CODES.VALIDATION_ERROR);
    const result = await pullAiCallingRows(examId, { source: 'manual', userId: req.user?.id });
    return successResponse(res, result, 200);
  } catch (error) {
    next(error);
  }
};
