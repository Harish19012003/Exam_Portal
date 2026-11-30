/**
 * Center-CSR-Matching cross-tab Lookup fields.
 * Live values resolve by business keys (date / shift / center), not Mongo _id.
 */

/** Default local → source key map (Center-CSR fixed keys → report-tab fixed keys). */
export const CENTER_CSR_LOOKUP_DEFAULT_MATCH = Object.freeze({
  center_code: 'center_code',
});

/** Optional extras — only used when the Center-CSR row actually has date + shift. */
export const CENTER_CSR_LOOKUP_DATE_SHIFT_MATCH = Object.freeze({
  exam_date: 'date',
  exam_shift: 'shift',
});

/** @param {unknown} field */
export const isLookupField = (field) =>
  field?.dataType === 'lookup' &&
  Boolean(String(field?.lookupFrom?.view || '').trim()) &&
  Boolean(String(field?.lookupFrom?.column || '').trim());

/**
 * Normalize match map.
 * If the saved match has keys, keep them. Otherwise default to center_code only.
 * @param {Record<string, string>|null|undefined} match
 */
export const normalizeLookupMatch = (match) => {
  if (match && typeof match === 'object' && !Array.isArray(match)) {
    const out = {};
    Object.entries(match).forEach(([localKey, sourceKey]) => {
      const local = String(localKey || '').trim();
      const source = String(sourceKey || '').trim();
      if (local && source) out[local] = source;
    });
    if (Object.keys(out).length) return out;
  }
  return { ...CENTER_CSR_LOOKUP_DEFAULT_MATCH };
};

/**
 * @param {unknown} raw
 * @returns {{ view: string, column: string, match: Record<string, string> } | null}
 */
export const normalizeLookupFrom = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const view = String(raw.view || '').trim();
  const column = String(raw.column || '').trim();
  if (!view || !column) return null;
  return {
    view,
    column,
    match: normalizeLookupMatch(raw.match),
  };
};

const CELL = (row, key) => {
  if (!row || typeof row !== 'object' || !key) return '';
  if (Object.prototype.hasOwnProperty.call(row, key)) return row[key];
  if (row.values && typeof row.values === 'object' && Object.prototype.hasOwnProperty.call(row.values, key)) {
    return row.values[key];
  }
  return '';
};

/** Normalize date / shift / center-ish values for join equality. */
export const normalizeLookupJoinValue = (key, value) => {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const k = String(key || '').trim().toLowerCase();
  if (k === 'date' || k === 'exam_date') {
    const iso = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (iso) return iso[1];
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }
  if (k === 'center_code' || k === 'centre_code' || k === 'center' || k === 'client_code') {
    return raw.toLowerCase();
  }
  if (k === 'shift' || k === 'exam_shift') {
    return raw.toLowerCase().replace(/\s+/g, ' ');
  }
  return raw.toLowerCase();
};

const isDateShiftLocalKey = (localKey) => {
  const k = String(localKey || '').trim();
  return k === 'exam_date' || k === 'exam_shift';
};

const aliasKeysFor = (localKey, sourceKey, side) => {
  const centerish = new Set(['center_code', 'centre_code', 'center']);
  if (side === 'source') {
    const extras = [];
    if (centerish.has(String(sourceKey || '')) || centerish.has(String(localKey || ''))) {
      extras.push('center_code', 'centre_code', 'center');
    }
    return [
      sourceKey,
      localKey,
      sourceKey === 'date' ? 'exam_date' : '',
      sourceKey === 'shift' ? 'exam_shift' : '',
      ...extras,
    ].filter(Boolean);
  }
  const extras = [];
  if (centerish.has(String(localKey || '')) || centerish.has(String(sourceKey || ''))) {
    extras.push('center_code', 'centre_code', 'center');
  }
  return [
    localKey,
    sourceKey,
    localKey === 'exam_date' ? 'date' : '',
    localKey === 'exam_shift' ? 'shift' : '',
    ...extras,
  ].filter(Boolean);
};

const readMatchedValue = (row, localKey, sourceKey, side) => {
  for (const k of aliasKeysFor(localKey, sourceKey, side)) {
    const value = CELL(row, k);
    if (String(value ?? '').trim() !== '') {
      return normalizeLookupJoinValue(side === 'source' ? sourceKey : localKey, value);
    }
  }
  return '';
};

/** Center match plus Date + Shift, which resolve uses whenever the row has both. */
export const expandLookupMatch = (match) => {
  const base = normalizeLookupMatch(match);
  return {
    ...base,
    exam_date: base.exam_date || CENTER_CSR_LOOKUP_DATE_SHIFT_MATCH.exam_date,
    exam_shift: base.exam_shift || CENTER_CSR_LOOKUP_DATE_SHIFT_MATCH.exam_shift,
  };
};

const withoutDateShift = (match) => {
  const out = {};
  Object.entries(normalizeLookupMatch(match)).forEach(([localKey, sourceKey]) => {
    if (isDateShiftLocalKey(localKey)) return;
    out[localKey] = sourceKey;
  });
  return out;
};

/**
 * Use Date + Shift when this Center-CSR row has both.
 * Otherwise keep the configured center/client match only.
 */
export const effectiveLookupMatch = (match, localRow) => {
  const base = normalizeLookupMatch(match);
  const hasDate = Boolean(readMatchedValue(localRow, 'exam_date', 'date', 'local'));
  const hasShift = Boolean(readMatchedValue(localRow, 'exam_shift', 'shift', 'local'));
  if (hasDate && hasShift) return expandLookupMatch(base);
  const slim = withoutDateShift(base);
  return Object.keys(slim).length ? slim : base;
};

/**
 * Build a composite join key from a row using local→source match map.
 * Parts are namespaced by local key so both sides stay aligned when optional keys are skipped.
 * @param {object} row
 * @param {Record<string, string>} match
 * @param {'local'|'source'} side
 */
export const lookupJoinKey = (row, match, side = 'local') => {
  const pairs = Object.entries(match || {}).filter(([a, b]) => a && b);
  if (!pairs.length) return '';
  const parts = [];
  for (const [localKey, sourceKey] of pairs) {
    const normalized = readMatchedValue(row, localKey, sourceKey, side);
    if (!normalized) return '';
    parts.push(`${localKey}:${normalized}`);
  }
  return parts.join('\0');
};

/** Match variants to index on source rows (date+shift+center, and center-only fallback). */
export const lookupMatchVariants = (match) => {
  const full = expandLookupMatch(match);
  const slim = withoutDateShift(match);
  const variants = [full];
  if (Object.keys(slim).length && JSON.stringify(slim) !== JSON.stringify(full)) {
    variants.push(slim);
  }
  return variants;
};
