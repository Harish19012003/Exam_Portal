import { getEm } from '../../../database/connection.js';
import {
  deviceTabEntityByTab,
  deviceTabEntityByCollection,
} from '../../../database/entities/deviceTabSchemas.js';
import { AppError } from '../../../core/errors.js';
import {
  ERROR_CODES,
  aggregateOprsummaryRows,
  aggregateDataDownloadRows,
  aggregateAadhaarFailedReasonRows,
  aggregateNonAadhaarEnrollmentRows,
  aggregateSyncPendingRows,
  aggregateCsrRows,
  isEnrollmentSourceTab,
  resolveEnrollmentStorageCollection,
  deviceMasterCollection,
} from '@exam-view/shared';
import { ObjectId } from '@mikro-orm/mongodb';

const validationError = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);

const AGGREGATED_REPORT_TABS = new Set([
  'oprsummary',
  'data-download',
  'aadhaar-failed-reason',
  'non-aadhaar-enrollments',
  'sync-pending',
  'csr',
]);

/**
 * Mongo collection used for a Device Master tab’s rows.
 * Enrollment raw tabs share device_transactions / device_biometric_enrollments.
 * Training stores summaries in device_training.
 */
export const resolveDeviceTabStorageCollection = async (viewKey) => {
  const key = String(viewKey || '').trim();
  if (isEnrollmentSourceTab(key)) {
    const collection = resolveEnrollmentStorageCollection(key);
    if (collection) return collection;
  }
  return deviceMasterCollection(key) || '';
};

const entityForCollection = (collection) => {
  const name = String(collection || '').trim();
  if (!name) return null;
  return deviceTabEntityByCollection[name]?.row || null;
};

const entityForView = async (viewKey) => {
  const key = String(viewKey || '').trim();
  const collection = await resolveDeviceTabStorageCollection(key);
  const byCollection = entityForCollection(collection);
  if (byCollection) return { entity: byCollection, collection };
  const legacy = deviceTabEntityByTab[key]?.row || null;
  return { entity: legacy, collection: collection || deviceMasterCollection(key) };
};

/**
 * Import flat rows into a Device Master tab collection (not Param / Center-CSR).
 * Enrollment tabs write into the shared source collection for that TrustView type.
 */
export const importDeviceTabRows = async (viewKey, rows, examId, { replace = false } = {}) => {
  const key = String(viewKey || '').trim();
  const { entity, collection } = await entityForView(key);
  if (!entity) {
    throw validationError(
      `No data collection is registered for “${key}”${collection ? ` (${collection})` : ''}.`,
    );
  }
  const scopedExamId = String(examId || '').trim();
  if (!scopedExamId) throw validationError('examId is required');
  if (!Array.isArray(rows) || !rows.length) return { count: 0, removed: 0 };

  const em = getEm();
  let removed = 0;
  if (replace) {
    removed = await em.nativeDelete(entity, { exam_id: scopedExamId });
  }

  const now = new Date();
  const size = 1000;
  for (let i = 0; i < rows.length; i += size) {
    const slice = rows.slice(i, i + size);
    await em.insertMany(
      entity,
      slice.map((row) => ({
        ...(row || {}),
        exam_id: scopedExamId,
        version: 1,
        created_at: now,
        updated_at: now,
      })),
    );
  }
  return { count: rows.length, removed: typeof removed === 'number' ? removed : 0, collection };
};

export const listDeviceTabRows = async (viewKey, examId) => {
  const key = String(viewKey || '').trim();
  const { entity } = await entityForView(key);
  if (!entity) return [];
  const scopedExamId = String(examId || '').trim();
  if (!scopedExamId) return [];
  const em = getEm();
  const docs = await em.aggregate(entity, [
    { $match: { exam_id: scopedExamId } },
    { $sort: { created_at: -1 } },
  ]);
  const mapped = docs.map((doc) => {
    const { _id, version, created_at, updated_at, values, ...flat } = doc;
    return {
      id: String(_id),
      version: version ?? 1,
      created_at,
      updated_at,
      ...(values && typeof values === 'object' ? values : {}),
      ...flat,
    };
  });
  // Summary tabs: Date + Shift + Center unique counts (raw rows stay in Mongo).
  if (key === 'oprsummary') {
    return aggregateOprsummaryRows(mapped).map((row) => ({
      ...row,
      version: 1,
      exam_id: scopedExamId,
    }));
  }
  if (key === 'data-download') {
    return aggregateDataDownloadRows(mapped).map((row) => ({
      ...row,
      version: 1,
      exam_id: scopedExamId,
    }));
  }
  if (key === 'aadhaar-failed-reason') {
    return aggregateAadhaarFailedReasonRows(mapped).map((row) => ({
      ...row,
      version: 1,
      exam_id: scopedExamId,
    }));
  }
  if (key === 'non-aadhaar-enrollments') {
    return aggregateNonAadhaarEnrollmentRows(mapped).map((row) => ({
      ...row,
      version: 1,
      exam_id: scopedExamId,
    }));
  }
  if (key === 'sync-pending') {
    return aggregateSyncPendingRows(mapped).map((row) => ({
      ...row,
      version: 1,
      exam_id: scopedExamId,
    }));
  }
  if (key === 'csr') {
    return aggregateCsrRows(mapped).map((row) => ({
      ...row,
      version: 1,
      exam_id: scopedExamId,
    }));
  }
  return mapped;
};

export const deleteDeviceTabRows = async (viewKey, ids) => {
  const key = String(viewKey || '').trim();
  if (AGGREGATED_REPORT_TABS.has(key)) {
    const label =
      key === 'data-download'
        ? 'Data Download'
        : key === 'aadhaar-failed-reason'
          ? 'Aadhaar Failed Reason'
          : key === 'non-aadhaar-enrollments'
            ? 'Non Aadhaar Enrollments'
            : key === 'sync-pending'
              ? 'Sync Pending'
              : key === 'csr'
                ? 'CSR'
                : 'Oprsummary';
    throw validationError(
      `${label} shows an aggregated report. Use Replace fetch to refresh raw rows.`,
    );
  }
  const { entity } = await entityForView(key);
  if (!entity) return 0;
  const list = (ids || []).map((v) => new ObjectId(String(v)));
  if (!list.length) return 0;
  const em = getEm();
  return em.nativeDelete(entity, { _id: { $in: list } });
};
