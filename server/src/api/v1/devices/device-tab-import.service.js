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
  presentScanCompareRows,
  scanCompareDateLabel,
} from '@exam-view/shared';
import { deviceRepository } from './device.repository.js';
import { ObjectId } from '@mikro-orm/mongodb';
import { invalidateDeviceListCache } from './device-list-cache.js';

const validationError = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);

const paramCell = (row, ...names) => {
  for (const name of names) {
    if (row && row[name] != null && String(row[name]).trim()) return String(row[name]).trim();
  }
  return '';
};

/** Param Date for the S1 / S2 shift ids used by Scan but not Enroll. */
export const scanCompareDateForShifts = async (examId, shift1, shift2) => {
  const rows = await deviceRepository.findParamShiftSlice(String(examId || '').trim());
  const dateOf = (shiftId) => {
    const want = String(shiftId || '').trim();
    if (!want) return '';
    for (const row of rows) {
      const code = paramCell(row, 'shift_code', 'Shift_code', 'SHIFT_CODE');
      if (code === want) return paramCell(row, 'date', 'Date', 'DATE');
    }
    return '';
  };
  return scanCompareDateLabel(dateOf(shift1), dateOf(shift2));
};

const AGGREGATED_REPORT_TABS = new Set([
  'oprsummary',
  'data-download',
  'aadhaar-failed-reason',
  'non-aadhaar-enrollments',
  'sync-pending',
  'csr',
  'scan-but-not-enroll',
]);

export const isAggregatedDeviceTab = (viewKey) =>
  AGGREGATED_REPORT_TABS.has(String(viewKey || '').trim());

const mapDeviceTabDoc = (doc) => {
  const { _id, version, created_at, updated_at, values, ...flat } = doc;
  return {
    id: String(_id),
    version: version ?? 1,
    created_at,
    updated_at,
    ...(values && typeof values === 'object' ? values : {}),
    ...flat,
  };
};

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
  await invalidateDeviceListCache(scopedExamId);
  const { invalidateCenterCsrListCache } = await import('../center-csr-matching/center-csr-list.service.js');
  invalidateCenterCsrListCache(scopedExamId);
  return { count: rows.length, removed: typeof removed === 'number' ? removed : 0, collection };
};

const centerCodeVariants = (centerCodes) => {
  const out = new Set();
  (Array.isArray(centerCodes) ? centerCodes : []).forEach((raw) => {
    const code = String(raw ?? '').trim();
    if (!code) return;
    out.add(code);
    out.add(code.toLowerCase());
    out.add(code.toUpperCase());
  });
  return [...out];
};

/** Match Device Master rows whose center identity is one of these codes. */
const deviceCenterMatch = (centerCodes) => {
  const variants = centerCodeVariants(centerCodes);
  if (!variants.length) return null;
  return {
    $or: [
      { center: { $in: variants } },
      { center_code: { $in: variants } },
      { centre_code: { $in: variants } },
      { 'values.center': { $in: variants } },
      { 'values.center_code': { $in: variants } },
      { 'values.centre_code': { $in: variants } },
    ],
  };
};

export const listDeviceTabRows = async (viewKey, examId, { centerCodes } = {}) => {
  const key = String(viewKey || '').trim();
  const { entity } = await entityForView(key);
  if (!entity) return [];
  const scopedExamId = String(examId || '').trim();
  if (!scopedExamId) return [];
  const em = getEm();
  const centerMatch = Array.isArray(centerCodes) ? deviceCenterMatch(centerCodes) : null;
  if (Array.isArray(centerCodes) && !centerMatch) return [];
  const docs = await em.aggregate(entity, [
    { $match: centerMatch ? { exam_id: scopedExamId, ...centerMatch } : { exam_id: scopedExamId } },
    { $sort: { created_at: -1 } },
  ]);
  const mapped = docs.map(mapDeviceTabDoc);
  if (key === 'scan-but-not-enroll') {
    const sorted = mapped.sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
    const presented = presentScanCompareRows(sorted);
    const date =
      presented.date ||
      (await scanCompareDateForShifts(scopedExamId, presented.shift1, presented.shift2));
    return presented.rows.map((row) => ({ ...row, date: row.date || date }));
  }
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

const tabMatch = (examId, extra) => {
  const base = { exam_id: examId };
  if (!extra || typeof extra !== 'object' || !Object.keys(extra).length) return base;
  return { $and: [base, extra] };
};

/** Field keys present on one stored row, used to search a raw tab in Mongo. */
export const sampleDeviceTabKeys = async (viewKey, examId) => {
  const key = String(viewKey || '').trim();
  if (isAggregatedDeviceTab(key)) return [];
  const { entity } = await entityForView(key);
  const scopedExamId = String(examId || '').trim();
  if (!entity || !scopedExamId) return [];
  const em = getEm();
  const [doc] = await em.aggregate(entity, [
    { $match: { exam_id: scopedExamId } },
    { $limit: 1 },
  ]);
  if (!doc) return [];
  const mapped = mapDeviceTabDoc(doc);
  return Object.keys(mapped).filter((field) => !['id', 'version', 'created_at', 'updated_at', 'exam_id'].includes(field));
};

/** Stored row count for a raw (non-aggregated) Device Master tab. */
export const countDeviceTabRows = async (viewKey, examId, extraMatch) => {
  const key = String(viewKey || '').trim();
  if (isAggregatedDeviceTab(key)) return null;
  const { entity } = await entityForView(key);
  const scopedExamId = String(examId || '').trim();
  if (!entity || !scopedExamId) return 0;
  const em = getEm();
  const [row] = await em.aggregate(entity, [
    { $match: tabMatch(scopedExamId, extraMatch) },
    { $count: 'total' },
  ]);
  return Number(row?.total) || 0;
};

/** One newest-first page of a raw Device Master tab. Aggregated tabs return null. */
export const findDeviceTabPage = async (viewKey, examId, page, limit, extraMatch) => {
  const key = String(viewKey || '').trim();
  if (isAggregatedDeviceTab(key)) return null;
  const { entity } = await entityForView(key);
  const scopedExamId = String(examId || '').trim();
  if (!entity || !scopedExamId) return [];
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.max(1, Number(limit) || 50);
  const em = getEm();
  const sort = key === 'scan-but-not-enroll' ? { sort_order: 1 } : { created_at: -1 };
  const docs = await em.aggregate(entity, [
    { $match: tabMatch(scopedExamId, extraMatch) },
    { $sort: sort },
    { $skip: (safePage - 1) * safeLimit },
    { $limit: safeLimit },
  ]);
  return docs.map(mapDeviceTabDoc);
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
                : key === 'scan-but-not-enroll'
                  ? 'Scan but not Enroll'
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
  const removed = await em.nativeDelete(entity, { _id: { $in: list } });
  await invalidateDeviceListCache();
  const { invalidateCenterCsrListCache } = await import('../center-csr-matching/center-csr-list.service.js');
  invalidateCenterCsrListCache();
  return removed;
};
