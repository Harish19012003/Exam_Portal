import {
  effectiveLookupMatch,
  isDeviceMasterViewKey,
  isLookupField,
  lookupJoinKey,
  lookupMatchVariants,
  normalizeLookupFrom,
  normalizeLookupMatch,
} from '@exam-view/shared';
import { listDeviceTabRows } from '../devices/device-tab-import.service.js';
import { deviceRepository } from '../devices/device.repository.js';

const CELL = (row, key) => {
  if (!row || typeof row !== 'object' || !key) return undefined;
  if (Object.prototype.hasOwnProperty.call(row, key)) return row[key];
  if (row.values && typeof row.values === 'object' && Object.prototype.hasOwnProperty.call(row.values, key)) {
    return row.values[key];
  }
  // Common header aliases for value columns.
  const lower = String(key).toLowerCase();
  for (const [k, v] of Object.entries(row)) {
    if (String(k).toLowerCase() === lower) return v;
  }
  return undefined;
};

const loadSourceRows = async (view, examId) => {
  const key = String(view || '').trim();
  if (!key || key === 'center-csr-matching') return [];
  if (!isDeviceMasterViewKey(key)) return [];
  if (key === 'devices') {
    return deviceRepository.findByExamId(examId);
  }
  return listDeviceTabRows(key, examId);
};

/**
 * Index source rows by join key (first match wins).
 * Indexes both full (date+shift+center) and slim (center-only) variants.
 */
const indexByJoinKey = (sourceRows, match) => {
  const map = new Map();
  for (const variant of lookupMatchVariants(match)) {
    for (const row of sourceRows || []) {
      const key = lookupJoinKey(row, variant, 'source');
      if (!key || map.has(key)) continue;
      map.set(key, row);
    }
  }
  return map;
};

/**
 * Attach live Lookup column values onto Center-CSR rows (not persisted).
 * @param {object[]} rows decoded Center-CSR rows
 * @param {object[]} fields Center-CSR field defs (incl. hardcoded)
 * @param {string} examId
 */
export const enrichRowsWithLookups = async (rows, fields, examId) => {
  const list = Array.isArray(rows) ? rows : [];
  const lookupFields = (Array.isArray(fields) ? fields : [])
    .map((f) => ({ field: f, cfg: normalizeLookupFrom(f?.lookupFrom) }))
    .filter(({ field, cfg }) => cfg && isLookupField({ ...field, lookupFrom: cfg }));

  if (!list.length || !lookupFields.length) return list;

  const scopedExamId = String(examId || '').trim();
  if (!scopedExamId) {
    return list.map((row) => {
      const out = { ...row };
      lookupFields.forEach(({ field }) => {
        out[field.key] = '';
      });
      return out;
    });
  }

  /** @type {Map<string, Promise<object[]>>} */
  const loaders = new Map();
  const ensureSource = (view) => {
    if (!loaders.has(view)) loaders.set(view, loadSourceRows(view, scopedExamId));
    return loaders.get(view);
  };

  await Promise.all(lookupFields.map(({ cfg }) => ensureSource(cfg.view)));

  /** @type {Map<string, Map<string, object>>} view\0matchSig → join index */
  const indexes = new Map();
  for (const { cfg } of lookupFields) {
    const matchSig = JSON.stringify(cfg.match);
    const indexKey = `${cfg.view}\0${matchSig}`;
    if (indexes.has(indexKey)) continue;
    const sourceRows = await ensureSource(cfg.view);
    indexes.set(indexKey, indexByJoinKey(sourceRows, cfg.match));
  }

  return list.map((row) => {
    const out = { ...row };
    for (const { field, cfg } of lookupFields) {
      const matchSig = JSON.stringify(cfg.match);
      const index = indexes.get(`${cfg.view}\0${matchSig}`);
      const effective = effectiveLookupMatch(cfg.match, row);
      const joinKey = lookupJoinKey(row, effective, 'local');
      let hit = joinKey && index ? index.get(joinKey) : null;
      if (!hit && index) {
        const slim = {};
        Object.entries(normalizeLookupMatch(cfg.match)).forEach(([localKey, sourceKey]) => {
          if (localKey === 'exam_date' || localKey === 'exam_shift') return;
          slim[localKey] = sourceKey;
        });
        const slimKey = lookupJoinKey(row, slim, 'local');
        if (slimKey && slimKey !== joinKey) hit = index.get(slimKey) || null;
      }
      const value = hit ? CELL(hit, cfg.column) : undefined;
      out[field.key] = value == null || value === '' ? '' : value;
    }
    return out;
  });
};

/** Drop Lookup keys from write payloads — values are live-resolved only. */
export const stripLookupValues = (fields, values) => {
  const out = { ...(values || {}) };
  (Array.isArray(fields) ? fields : []).forEach((f) => {
    if (f?.dataType === 'lookup' && f.key) delete out[f.key];
  });
  return out;
};
