import { randomUUID } from 'crypto';
import * as examRepository from './exam.repository.js';
import * as examLinkService from './exam-link.service.js';
import * as settingsService from '../settings/settings.service.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import {
  bootstrapTableFromServicePresets,
  dropTableForExam,
} from '../exam-tables/exam-table.service.js';
import { invalidateExamTableCache } from '../exam-tables/exam-table.cache.js';
import { cachedListExams, invalidateExamsListCache } from './exam-list.cache.js';
import {
  cachedExamAccessRow,
  cachedGetExam,
  peekExamAccessFromDetailCache,
} from './exam-detail.cache.js';

const snapshotFields = (fields = []) =>
  (Array.isArray(fields) ? fields : []).map((f, index) => ({
    key: f.key,
    label: f.label,
    dataType: f.dataType,
    autoFill: f.autoFill || 'none',
    order: typeof f.order === 'number' ? f.order : index,
  }));

const loadConfiguredFields = async () => {
  try {
    const config = await settingsService.getExamTableConfig();
    return Array.isArray(config?.fields) ? config.fields : [];
  } catch {
    return [];
  }
};

const loadListExamsFromDb = async () => {
  const fields = await loadConfiguredFields();
  if (fields.length) {
    await examRepository.syncFieldColumns(fields);
    // Best-effort migrate any leftover JSON blobs into columns
    try {
      await examRepository.migrateLegacyJsonRows(fields);
    } catch {
      // ignore
    }
  }
  const exams = await examRepository.findAll(fields);
  return examLinkService.withLinkedIds(exams);
};

/** Switch exam + Exams page — Redis/L1 cached; ACL applied in the controller. */
export const listExams = async () => cachedListExams(loadListExamsFromDb);

/** Single exam — Redis for Today / Upcoming / Last 7; ACL in the controller. */
export const getExam = async (id) =>
  cachedGetExam(id, async () => {
    const fields = await loadConfiguredFields();
    const exam = await examRepository.findById(id, fields);
    if (!exam) {
      throw new AppError('Exam not found', 404, ERROR_CODES.NOT_FOUND);
    }
    return examLinkService.withLinkedIds(exam);
  });

/** Fast ACL-only exam load for table routes (no labels / links / settings). */
export const getExamForAccess = async (id) => {
  const fromCache = await peekExamAccessFromDetailCache(id);
  if (fromCache) return fromCache;
  const exam = await cachedExamAccessRow(id, () => examRepository.findAccessRow(id));
  if (!exam) {
    throw new AppError('Exam not found', 404, ERROR_CODES.NOT_FOUND);
  }
  return { id: exam.id, values: { ...(exam.values || {}) } };
};

export const createExam = async ({ values, fields, id }, userId) => {
  const examId =
    typeof id === 'string' && id.trim()
      ? id.trim()
      : `exam_${Date.now()}_${randomUUID().slice(0, 8)}`;

  const configured = await loadConfiguredFields();
  const fieldDefs = Array.isArray(fields) && fields.length ? fields : configured;
  const existing = await examRepository.findById(examId, fieldDefs);
  if (existing) {
    throw new AppError('Exam already exists', 409, ERROR_CODES.CONFLICT);
  }

  const exam = await examRepository.create({
    id: examId,
    values: values && typeof values === 'object' ? values : {},
    fields: snapshotFields(fieldDefs),
    createdBy: userId || null,
  });

  // Apply every matching service+tab preset so Center list / Calling / etc. open ready.
  try {
    await bootstrapTableFromServicePresets(exam.id, exam.values?.service, userId);
  } catch {
    // Best-effort — tabs can still load a preset manually if bootstrap fails.
  }
  await invalidateExamsListCache();
  return exam;
};

export const updateExam = async (id, { values, fields }, userId) => {
  const configured = await loadConfiguredFields();
  const fieldDefs = Array.isArray(fields) && fields.length ? fields : configured;
  const updated = await examRepository.update(id, {
    values,
    fields: snapshotFields(fieldDefs),
    updatedBy: userId || null,
  });
  if (!updated) {
    throw new AppError('Exam not found', 404, ERROR_CODES.NOT_FOUND);
  }
  // Schedule dates may change Today/Last-7 cache eligibility.
  await invalidateExamTableCache(id);
  await invalidateExamsListCache();
  return updated;
};

export const deleteExam = async (id) => {
  const ok = await examRepository.remove(id);
  if (!ok) {
    throw new AppError('Exam not found', 404, ERROR_CODES.NOT_FOUND);
  }
  await dropTableForExam(id);
  await invalidateExamsListCache();
  return { success: true, id };
};

/**
 * Bulk import exams into the database.
 * - Rows with `id` → upsert
 * - Rows without `id` → create (CSV import, batched flush)
 */
export const importExams = async (exams = [], userId) => {
  const configured = await loadConfiguredFields();
  const list = Array.isArray(exams) ? exams : [];
  const toCreate = [];
  const upsertedIds = [];
  let imported = 0;

  for (const row of list) {
    const fieldDefs =
      Array.isArray(row.fields) && row.fields.length ? row.fields : configured;
    const values = row.values && typeof row.values === 'object' ? row.values : {};
    const fields = snapshotFields(fieldDefs);
    if (row?.id) {
      await examRepository.upsert({
        id: String(row.id),
        values,
        fields,
        createdBy: userId || null,
      });
      upsertedIds.push(String(row.id));
      imported += 1;
    } else {
      toCreate.push({
        id: `exam_${Date.now()}_${randomUUID().slice(0, 8)}`,
        values,
        fields,
        createdBy: userId || null,
      });
    }
  }

  const CHUNK = 100;
  const createdIds = [];
  for (let i = 0; i < toCreate.length; i += CHUNK) {
    const slice = toCreate.slice(i, i + CHUNK);
    // Unique ids within the chunk (Date.now can collide in a tight loop).
    slice.forEach((item, idx) => {
      item.id = `exam_${Date.now()}_${randomUUID().slice(0, 8)}_${i + idx}`;
    });
    imported += await examRepository.createMany(slice, configured);
    createdIds.push(...slice);
  }

  for (const item of createdIds) {
    try {
      await bootstrapTableFromServicePresets(item.id, item.values?.service, userId);
    } catch {
      // Best-effort per row — import still succeeds.
    }
  }

  // Upserted exams may have changed values used by access checks and schedule gates.
  for (const id of upsertedIds) await invalidateExamTableCache(id);
  if (imported) await invalidateExamsListCache();
  return { imported, total: list.length };
};

/** Ensure SQL columns match published field keys */
export const syncExamColumnsFromConfig = async (fields = []) => {
  const result = await examRepository.syncFieldColumns(fields);
  try {
    await examRepository.migrateLegacyJsonRows(fields);
  } catch {
    // ignore
  }
  return result;
};
