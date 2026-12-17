import { AppError } from '../../../core/errors.js';
import { DEFAULT_EXAM_VIEW, ERROR_CODES, isExamViewKey } from '@exam-view/shared';
import * as repo from './exam-table.repository.js';

export const validationError = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);
export const notFound = (message) => new AppError(message, 404, ERROR_CODES.NOT_FOUND);

export const withMeta = async (fn) => {
  await repo.ensureMetaTables();
  return fn();
};

export const normalizeView = (view) => {
  const key = String(view || DEFAULT_EXAM_VIEW).trim() || DEFAULT_EXAM_VIEW;
  if (!isExamViewKey(key)) throw validationError(`Unknown exam view: "${key}"`);
  return key;
};

export const requireTable = async (examId) => {
  const table = await repo.findTableByExamId(examId);
  if (!table) throw notFound('This exam has no table yet');
  return table;
};