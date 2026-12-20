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
import {
  centerCodesFromRows,
  loadSourceRows,
  rawCenterCode,
} from './center-csr-source.service.js';

export { centerCodesFromRows, loadSourceRows };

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

const SCAN_ROLL_KEYS = ['enroll_in_s1_not_s2', 'enroll_in_s2_not_s1'];

const appendRolls = (current, next) => {
  const left = String(current ?? '').trim();
  const right = String(next ?? '').trim();
  if (!right) return left;
  if (!left) return right;
  return `${left},${right}`;
};

/** Exam tabs keep the first center row. Scan compare may continue a center on the next row. */
const indexSharedSource = (view, sourceRows) => {
  const key = String(view || '');
  let rows = sourceRows || [];
  if (key === 'scan-but-not-enroll') {
    const merged = [];
    const byCenter = new Map();
    for (const row of rows) {
      const center = centerCodeToken(row);
      if (!center) continue;
      const hit = byCenter.get(center);
      if (!hit) {
        const copy = { ...row };
        byCenter.set(center, copy);
        merged.push(copy);
        continue;
      }
      SCAN_ROLL_KEYS.forEach((column) => {
        hit[column] = appendRolls(hit[column], row[column]);
      });
    }
    rows = merged;
  }
  const join =
    isDeviceMasterViewKey(key) && key !== 'scan-but-not-enroll' && sourceHasShift(rows)
      ? indexByJoinKey(rows, DEVICE_SHARED_MATCH)
      : null;
  return { center: indexByCenterCode(rows), join };
};

const isSharedJoinView = (view) => {
  const key = String(view || '').trim();
  if (!key || key === 'center-csr-matching') return false;
  return isExamViewKey(key) || isDeviceMasterViewKey(key);
};

const DEVICE_SHARED_MATCH = Object.freeze({
  center_code: 'center_code',
  exam_date: 'date',
  exam_shift: 'shift',
});

/** Imported CSR columns keep their own keys; the report stores count and verified. */
const CSR_SOURCE_KEYS = Object.freeze({
  count: 'count',
  count_uploaded: 'count',
  csr_uploaded: 'count',
  verified: 'verified',
  csr_verified: 'verified',
});

const sourceHasShift = (rows) =>
  (rows || []).some((row) => String(CELL(row, 'shift') ?? CELL(row, 'exam_shift') ?? '').trim());

const sharedSourceValue = (hit, field, view) => {
  const direct = CELL(hit, field?.sharedFromKey || field?.key);
  if (direct != null && String(direct).trim() !== '') return direct;
  if (String(view || '') !== 'csr') return direct;
  const alias = CSR_SOURCE_KEYS[String(field?.key || '')];
  return alias ? CELL(hit, alias) : direct;
};

const findSharedHit = (view, row, index) => {
  if (!index) return null;
  if (index.join) {
    const effective = effectiveLookupMatch(DEVICE_SHARED_MATCH, row);
    const joinKey = lookupJoinKey(row, effective, 'local');
    if (joinKey && index.join.has(joinKey)) return index.join.get(joinKey);
    // A shift report must not borrow another shift's row.
    if (effective.exam_date && effective.exam_shift) return null;
  }
  const code = centerCodeToken(row);
  return code && index.center ? index.center.get(code) || null : null;
};

const isCombinedField = (field) =>
  field?.dataType === 'combined' &&
  Array.isArray(field?.combine?.keys) &&
  field.combine.keys.length >= 2;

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
 * Attach live Lookup + shared column values onto Center-CSR rows.
 * Exam shared fields join by center_code. Device report fields join by
 * date + shift + center when the report has a shift. Combined columns paint after parts are filled.
 * Values are display-only (not persisted).
 *
 * @param {object[]} rows decoded Center-CSR rows
 * @param {object[]} fields Center-CSR field defs (incl. hardcoded)
 * @param {string} examId
 */
export const enrichRowsWithLookups = async (rows, fields, examId, options = {}) => {
  const list = Array.isArray(rows) ? rows : [];
  const fieldList = Array.isArray(fields) ? fields : [];
  const scopedCodes = options.scoped ? centerCodesFromRows(list) : [];
  // Scope only when every row has a center code; otherwise a join key could be missed.
  const centerCodes =
    options.scoped && list.length && scopedCodes.length && list.every((row) => rawCenterCode(row))
      ? scopedCodes
      : null;

  const lookupFields = fieldList
    .map((f) => ({ field: f, cfg: normalizeLookupFrom(f?.lookupFrom) }))
    .filter(({ field, cfg }) => cfg && isLookupField({ ...field, lookupFrom: cfg }));

  const sharedFields = fieldList.filter(
    (f) => isSharedImportedField(f) && isSharedJoinView(f.sharedFromView) && f?.key,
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
    if (!loaders.has(key)) {
      loaders.set(key, loadSourceRows(key, scopedExamId, centerCodes ? { centerCodes } : {}));
    }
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

  /** @type {Map<string, { center: Map<string, object>, join: Map<string, object>|null }>} */
  const sharedIndexes = new Map();
  const sharedViews = new Set(sharedFields.map((f) => String(f.sharedFromView || '').trim()));
  for (const view of sharedViews) {
    if (!view || sharedIndexes.has(view)) continue;
    sharedIndexes.set(view, indexSharedSource(view, await ensureSource(view)));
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

    // Exam shared columns join on center code. Device report columns use date + shift when the report has them.
    const code = centerCodeToken(out);
    for (const field of sharedFields) {
      const view = String(field.sharedFromView || '').trim();
      const hit = findSharedHit(view, out, sharedIndexes.get(view));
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
      const value = sharedSourceValue(hit, field, view);
      if (value == null || value === '') continue;
      out[field.key] = value;
    }

    // Combined columns from parts now present on the row (and/or BCL).
    // Read parts directly — do not spread the source row (exam rows carry hundreds of keys).
    for (const field of combinedFields) {
      const keys = field.combine?.keys || [];
      const view = String(field.sharedFromView || '').trim();
      const hit = view && code ? findSharedHit(view, out, sharedIndexes.get(view)) : null;
      const sep =
        field.combine?.separator == null || field.combine?.separator === undefined
          ? ' – '
          : String(field.combine.separator);
      out[field.key] = keys
        .map((key) => {
          const local = CELL(out, key);
          if (local != null && String(local).trim() !== '') return String(local).trim();
          if (Object.prototype.hasOwnProperty.call(out, key)) return '';
          const part = hit ? CELL(hit, key) : '';
          return part == null ? '' : String(part).trim();
        })
        .filter(Boolean)
        .join(sep);
    }

    return out;
  });
};

/** Drop Lookup keys from write payloads — values are live-resolved only. */
export const stripLookupValues = (fields, values) => {
  const out = { ...(values || {}) };
  (Array.isArray(fields) ? fields : []).forEach((f) => {
    if (f?.dataType === 'lookup' && f.key) delete out[f.key];
    if (isSharedImportedField(f) && isSharedJoinView(f.sharedFromView) && f.key) delete out[f.key];
    if (isCombinedField(f) && f.key) delete out[f.key];
  });
  return out;
};
