/**
 * Source rows for Center-CSR lookup / shared / summary joins.
 * Reads the stored center bag directly — Unique-import rollup would drop
 * every center except the group representative.
 */
import {
  isDeviceMasterViewKey,
  isExamViewKey,
  isOperatorGuardCallingView,
} from '@exam-view/shared';
import { listDeviceTabRows } from '../devices/device-tab-import.service.js';
import { deviceRepository } from '../devices/device.repository.js';
import * as examRepo from '../exam-tables/exam-table.repository.js';
import * as callingRepo from '../exam-tables/exam-calling.repository.js';
import { getCustomFields } from './center-csr-matching-fields.service.js';
import { logger } from '../../../core/logger.js';

const SOURCE_TTL_MS = 60 * 1000;

/** @type {Map<string, { at: number, rows: object[] }>} */
const sourceCache = new Map();
/** @type {Map<string, Promise<object[]>>} */
const sourceInflight = new Map();

const CELL = (row, key) => {
  if (!row || typeof row !== 'object' || !key) return undefined;
  if (Object.prototype.hasOwnProperty.call(row, key)) return row[key];
  if (row.values && typeof row.values === 'object' && Object.prototype.hasOwnProperty.call(row.values, key)) {
    return row.values[key];
  }
  const lower = String(key).toLowerCase();
  for (const [k, v] of Object.entries(row)) {
    if (String(k).toLowerCase() === lower) return v;
  }
  if (row.values && typeof row.values === 'object') {
    for (const [k, v] of Object.entries(row.values)) {
      if (String(k).toLowerCase() === lower) return v;
    }
  }
  return undefined;
};

export const rawCenterCode = (row) => {
  const raw = CELL(row, 'center_code') ?? CELL(row, 'centre_code') ?? CELL(row, 'center');
  return String(raw ?? '').trim();
};

const centerCodeToken = (row) => rawCenterCode(row).toLowerCase();

/** Distinct center codes on these rows, original casing. */
export const centerCodesFromRows = (rows) => {
  const codes = [];
  const seen = new Set();
  for (const row of rows || []) {
    const code = rawCenterCode(row);
    if (!code) continue;
    const key = code.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    codes.push(code);
  }
  return codes;
};

const centerCodeSet = (codes) =>
  new Set((codes || []).map((code) => String(code).trim().toLowerCase()).filter(Boolean));

const filterByCenterCodes = (rows, codes) => {
  if (!codes?.length) return rows || [];
  const wanted = centerCodeSet(codes);
  return (rows || []).filter((row) => wanted.has(centerCodeToken(row)));
};

/** Columns a Center-CSR join actually reads from a source row. */
const joinValueKeys = (fields) => {
  const keys = new Set([
    'center_code',
    'centre_code',
    'center',
    'exam_date',
    'exam_shift',
    'date',
    'shift',
    'client_code',
  ]);
  (Array.isArray(fields) ? fields : []).forEach((field) => {
    if (field?.key) keys.add(String(field.key));
    (field?.combine?.keys || []).forEach((key) => keys.add(String(key)));
    if (field?.lookupFrom?.column) keys.add(String(field.lookupFrom.column));
    Object.values(field?.lookupFrom?.match || {}).forEach((key) => keys.add(String(key)));
    (field?.summary?.matchKeys || []).forEach((key) => keys.add(String(key)));
    (field?.summary?.valueKeys || []).forEach((key) => keys.add(String(key)));
  });
  return keys;
};

export const invalidateCenterCsrSourceCache = (examId) => {
  const id = String(examId || '').trim();
  if (!id) {
    sourceCache.clear();
    sourceInflight.clear();
    return;
  }
  for (const key of [...sourceCache.keys()]) {
    if (key.includes(id)) sourceCache.delete(key);
  }
  for (const key of [...sourceInflight.keys()]) {
    if (key.includes(id)) sourceInflight.delete(key);
  }
};

const cachedSource = async (key, loader) => {
  const hit = sourceCache.get(key);
  if (hit && Date.now() - hit.at < SOURCE_TTL_MS) return hit.rows;
  if (sourceInflight.has(key)) return sourceInflight.get(key);
  const pending = loader()
    .then((rows) => {
      const list = Array.isArray(rows) ? rows : [];
      sourceCache.set(key, { at: Date.now(), rows: list });
      return list;
    })
    .finally(() => {
      sourceInflight.delete(key);
    });
  sourceInflight.set(key, pending);
  return pending;
};

const loadSharedExamRows = async (examId) =>
  cachedSource(`shared:${examId}`, async () => {
    const [table, csrFields] = await Promise.all([
      examRepo.findTableByExamId(examId),
      getCustomFields(),
    ]);
    if (!table) return [];
    return examRepo.listSharedJoinRows(
      examId,
      examRepo.allFieldsFromTableSnapshot(table),
      joinValueKeys(csrFields),
    );
  });

const loadCallingExamRows = async (examId, centerCodes) => {
  const scope = centerCodes?.length
    ? centerCodes.map((code) => String(code).trim().toLowerCase()).sort().join(',')
    : '';
  const cacheKey = scope ? `calling:${examId}:${scope}` : `calling:${examId}`;
  // Cache hit must skip the exam-table read; that snapshot alone is ~0.5s.
  return cachedSource(cacheKey, async () => {
    const [table, csrFields] = await Promise.all([
      examRepo.findTableByExamId(examId),
      getCustomFields(),
    ]);
    const fields = table ? examRepo.fieldsForViewFromTableSnapshot(table, 'operator-guard-calling') : [];
    return callingRepo.listJoinRows(examId, fields, {
      ...(centerCodes?.length ? { centerCodes } : {}),
      keepKeys: joinValueKeys(csrFields),
    });
  });
};

const loadDeviceRows = async (view, examId, centerCodes) => {
  if (view === 'devices') {
    const rows = await deviceRepository.findByExamId(examId);
    return filterByCenterCodes(rows, centerCodes);
  }
  if (centerCodes?.length) {
    const scope = [...centerCodeSet(centerCodes)].sort().join(',');
    return cachedSource(`device:${view}:${examId}:${scope}`, () =>
      listDeviceTabRows(view, examId, { centerCodes }),
    );
  }
  return cachedSource(`device:${view}:${examId}`, () => listDeviceTabRows(view, examId));
};

/**
 * Source rows for a lookup / shared / summary join.
 * Pass `centerCodes` to keep the page join on those centers.
 */
export const loadSourceRows = async (view, examId, { centerCodes } = {}) => {
  const key = String(view || '').trim();
  if (!key || key === 'center-csr-matching') return [];
  const codes = Array.isArray(centerCodes) ? centerCodes.map((c) => String(c).trim()).filter(Boolean) : [];
  try {
    let rows = [];
    if (isDeviceMasterViewKey(key)) {
      rows = await loadDeviceRows(key, examId, codes);
    } else if (isExamViewKey(key) && examId) {
      if (isOperatorGuardCallingView(key)) {
        rows = await loadCallingExamRows(examId, codes);
      } else {
        // Center list, Exam Day, Op/Guard List, and the other Bio tabs share one row bag.
        rows = filterByCenterCodes(await loadSharedExamRows(examId), codes);
      }
    }
    return rows;
  } catch (error) {
    logger.warn('[center-csr] source failed', { view: key, errMessage: error?.message });
    return [];
  }
};
