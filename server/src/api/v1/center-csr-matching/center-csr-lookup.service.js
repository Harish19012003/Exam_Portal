import {
  effectiveLookupMatch,
  isDeviceMasterViewKey,
  isExamViewKey,
  isLookupField,
  isSharedImportedField,
  lookupJoinKey,
  lookupMatchVariants,
  normalizeLookupFrom,
  normalizeLookupMatch,
} from '@exam-view/shared';
import { listDeviceTabRows } from '../devices/device-tab-import.service.js';
import { deviceRepository } from '../devices/device.repository.js';
import * as examTableService from '../exam-tables/exam-table.service.js';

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
  if (row.values && typeof row.values === 'object') {
    for (const [k, v] of Object.entries(row.values)) {
      if (String(k).toLowerCase() === lower) return v;
    }
  }
  return undefined;
};

const centerCodeToken = (row) => {
  const raw = CELL(row, 'center_code') ?? CELL(row, 'centre_code') ?? CELL(row, 'center');
  return String(raw ?? '')
    .trim()
    .toLowerCase();
};

const indexByCenterCode = (sourceRows) => {
  const map = new Map();
  for (const row of sourceRows || []) {
    const key = centerCodeToken(row);
    if (!key || map.has(key)) continue;
    map.set(key, row);
  }
  return map;
};

const isCombinedField = (field) =>
  field?.dataType === 'combined' &&
  Array.isArray(field?.combine?.keys) &&
  field.combine.keys.length >= 2;

const joinCombined = (row, keys, separator) => {
  const sep =
    separator == null || separator === undefined ? ' – ' : String(separator);
  return (Array.isArray(keys) ? keys : [])
    .map((k) => {
      const v = CELL(row, k);
      return v == null ? '' : String(v).trim();
    })
    .filter(Boolean)
    .join(sep);
};

const loadSourceRows = async (view, examId) => {
  const key = String(view || '').trim();
  if (!key || key === 'center-csr-matching') return [];
  if (isDeviceMasterViewKey(key)) {
    if (key === 'devices') {
      return deviceRepository.findByExamId(examId);
    }
    return listDeviceTabRows(key, examId);
  }
  // Bio exam tabs (Center list, Op List, Calling, …).
  // Must use `all: true` — page limit is capped at 500 and misses most centers.
  if (isExamViewKey(key) && examId) {
    try {
      const result = await examTableService.listRows(examId, {
        view: key,
        slimForView: key,
        all: true,
      });
      if (Array.isArray(result?.rows)) return result.rows;
      if (Array.isArray(result)) return result;
    } catch {
      return [];
    }
  }
  return [];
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
 * Attach live Lookup + shared Bio-exam (BCL/BOL) column values onto Center-CSR rows.
 * Shared fields join by center_code. Combined columns paint after parts are filled.
 * Values are display-only (not persisted).
 *
 * @param {object[]} rows decoded Center-CSR rows
 * @param {object[]} fields Center-CSR field defs (incl. hardcoded)
 * @param {string} examId
 */
export const enrichRowsWithLookups = async (rows, fields, examId) => {
  const list = Array.isArray(rows) ? rows : [];
  const fieldList = Array.isArray(fields) ? fields : [];

  const lookupFields = fieldList
    .map((f) => ({ field: f, cfg: normalizeLookupFrom(f?.lookupFrom) }))
    .filter(({ field, cfg }) => cfg && isLookupField({ ...field, lookupFrom: cfg }));

  const sharedFields = fieldList.filter(
    (f) => isSharedImportedField(f) && isExamViewKey(f.sharedFromView) && f?.key,
  );

  const combinedFields = fieldList.filter(isCombinedField);

  if (!list.length || (!lookupFields.length && !sharedFields.length && !combinedFields.length)) {
    return list;
  }

  const scopedExamId = String(examId || '').trim();
  if (!scopedExamId) {
    return list.map((row) => {
      const out = { ...row };
      lookupFields.forEach(({ field }) => {
        out[field.key] = '';
      });
      sharedFields.forEach((field) => {
        out[field.key] = out[field.key] ?? '';
      });
      return out;
    });
  }

  /** @type {Map<string, Promise<object[]>>} */
  const loaders = new Map();
  const ensureSource = (view) => {
    const key = String(view || '').trim();
    if (!key) return Promise.resolve([]);
    if (!loaders.has(key)) loaders.set(key, loadSourceRows(key, scopedExamId));
    return loaders.get(key);
  };

  const viewsNeeded = new Set([
    ...lookupFields.map(({ cfg }) => cfg.view),
    ...sharedFields.map((f) => String(f.sharedFromView || '').trim()),
  ]);
  await Promise.all([...viewsNeeded].map((view) => ensureSource(view)));

  /** @type {Map<string, Map<string, object>>} view\0matchSig → join index */
  const lookupIndexes = new Map();
  for (const { cfg } of lookupFields) {
    const matchSig = JSON.stringify(cfg.match);
    const indexKey = `${cfg.view}\0${matchSig}`;
    if (lookupIndexes.has(indexKey)) continue;
    const sourceRows = await ensureSource(cfg.view);
    lookupIndexes.set(indexKey, indexByJoinKey(sourceRows, cfg.match));
  }

  /** @type {Map<string, Map<string, object>>} view → center_code index */
  const sharedIndexes = new Map();
  for (const view of new Set(sharedFields.map((f) => String(f.sharedFromView || '').trim()))) {
    if (!view || sharedIndexes.has(view)) continue;
    sharedIndexes.set(view, indexByCenterCode(await ensureSource(view)));
  }

  return list.map((row) => {
    const out = { ...row };

    for (const { field, cfg } of lookupFields) {
      const matchSig = JSON.stringify(cfg.match);
      const index = lookupIndexes.get(`${cfg.view}\0${matchSig}`);
      const effective = effectiveLookupMatch(cfg.match, out);
      const joinKey = lookupJoinKey(out, effective, 'local');
      let hit = joinKey && index ? index.get(joinKey) : null;
      if (!hit && index) {
        const slim = {};
        Object.entries(normalizeLookupMatch(cfg.match)).forEach(([localKey, sourceKey]) => {
          if (localKey === 'exam_date' || localKey === 'exam_shift') return;
          slim[localKey] = sourceKey;
        });
        const slimKey = lookupJoinKey(out, slim, 'local');
        if (slimKey && slimKey !== joinKey) hit = index.get(slimKey) || null;
      }
      const value = hit ? CELL(hit, cfg.column) : undefined;
      out[field.key] = value == null || value === '' ? '' : value;
    }

    // BCL / BOL shared columns — always join on center code (ignore date/shift mismatch).
    const code = centerCodeToken(out);
    for (const field of sharedFields) {
      const view = String(field.sharedFromView || '').trim();
      const index = sharedIndexes.get(view);
      const hit = code && index ? index.get(code) : null;
      if (!hit) continue;
      // Combined: pull part keys (center_name, center_address) — the combined key is not on BCL.
      if (isCombinedField(field)) {
        (field.combine?.keys || []).forEach((partKey) => {
          const part = CELL(hit, partKey);
          if (part == null || part === '') return;
          out[partKey] = part;
        });
        continue;
      }
      const value = CELL(hit, field.key);
      if (value == null || value === '') continue;
      out[field.key] = value;
    }

    // Combined columns from parts now present on the row (and/or BCL).
    for (const field of combinedFields) {
      const keys = field.combine?.keys || [];
      const view = String(field.sharedFromView || '').trim();
      const hit = view && code ? sharedIndexes.get(view)?.get(code) : null;
      const hitVals =
        hit && hit.values && typeof hit.values === 'object' ? hit.values : {};
      const bag = hit ? { ...hit, ...hitVals, ...out } : out;
      out[field.key] = joinCombined(bag, keys, field.combine?.separator);
    }

    return out;
  });
};

/** Drop Lookup keys from write payloads — values are live-resolved only. */
export const stripLookupValues = (fields, values) => {
  const out = { ...(values || {}) };
  (Array.isArray(fields) ? fields : []).forEach((f) => {
    if (f?.dataType === 'lookup' && f.key) delete out[f.key];
    if (isSharedImportedField(f) && isExamViewKey(f.sharedFromView) && f.key) delete out[f.key];
    if (isCombinedField(f) && f.key) delete out[f.key];
  });
  return out;
};
