import { slugifyKey, normalizeFieldKey, isValidFieldKey } from './examFieldTypes';
import {
  DEFAULT_COMBINE_SEPARATOR,
  joinCombinedParts,
  separatorForLabel,
} from './examCombinedFields';

export const DEFAULT_SUMMARY_FIELD_SEPARATOR = ' – ';
export const DEFAULT_SUMMARY_ROW_SEPARATOR = '\n';

const cleanKeys = (keys) => [...new Set((keys || []).map((k) => String(k || '').trim()).filter(Boolean))];

export const normalizeSummaryConfig = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const sourceView = String(raw.sourceView || '').trim();
  const matchKeys = cleanKeys(raw.matchKeys);
  const valueKeys = cleanKeys(raw.valueKeys);
  if (!sourceView || matchKeys.length < 1 || valueKeys.length < 1) return null;
  return {
    sourceView,
    sourceLabel: String(raw.sourceLabel || '').trim(),
    matchKeys,
    valueKeys,
    fieldSeparator:
      raw.fieldSeparator == null ? DEFAULT_SUMMARY_FIELD_SEPARATOR : String(raw.fieldSeparator),
    rowSeparator:
      raw.rowSeparator == null ? DEFAULT_SUMMARY_ROW_SEPARATOR : String(raw.rowSeparator),
  };
};

export const isSummaryField = (field) =>
  field?.dataType === 'summary' && Boolean(normalizeSummaryConfig(field.summary));

const MONTH_INDEX = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const toIsoYear = (yRaw) => {
  const y = Number(yRaw);
  if (!Number.isFinite(y)) return null;
  if (y >= 100) return y;
  // 00–69 → 2000s, 70–99 → 1900s (sheet-style short years).
  return y >= 70 ? 1900 + y : 2000 + y;
};

const isoDate = (year, month, day) => {
  if (!year || !month || !day) return '';
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

/** Compare match cells even when one side is ISO and the other is d/m/y or 12-Dec-26. */
export const summaryMatchToken = (raw) => {
  if (raw == null || raw === '') return '';
  if (Array.isArray(raw)) {
    return raw.map((v) => summaryMatchToken(v)).filter(Boolean).join(', ');
  }
  if (typeof raw === 'boolean') return raw ? 'yes' : 'no';
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);

  // 12-Dec-26 / 12 Dec 2026 / 12-December-2026
  const monDay = s.match(/^(\d{1,2})[/\s.-]+([A-Za-z]{3,9})[/\s.-]+(\d{2}|\d{4})$/);
  if (monDay) {
    const day = Number(monDay[1]);
    const month = MONTH_INDEX[monDay[2].toLowerCase()];
    const year = toIsoYear(monDay[3]);
    const iso = isoDate(year, month, day);
    if (iso) return iso;
  }

  // Dec-12-26 / December 12, 2026
  const monFirst = s.match(/^([A-Za-z]{3,9})[/\s.-]+(\d{1,2})[,/\s.-]+(\d{2}|\d{4})$/);
  if (monFirst) {
    const month = MONTH_INDEX[monFirst[1].toLowerCase()];
    const day = Number(monFirst[2]);
    const year = toIsoYear(monFirst[3]);
    const iso = isoDate(year, month, day);
    if (iso) return iso;
  }

  const dmy = s.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{2}|\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = toIsoYear(dmy[3]);
    const iso = isoDate(year, month, day);
    if (iso) return iso;
  }
  return s.toLowerCase();
};

const matchToken = (values, keys) => {
  const parts = (keys || []).map((k) => summaryMatchToken(values?.[k]));
  // All blank → no join. Individual blanks still join when both sides are blank
  // (e.g. Client Code empty on Exam Day and Calling).
  if (parts.every((p) => !p)) return '';
  return parts.map((p) => p || '\x01').join('\0');
};

const sourceValues = (row) => ({
  ...(row?.rawValues && typeof row.rawValues === 'object' ? row.rawValues : {}),
  ...(row?.values && typeof row.values === 'object' ? row.values : {}),
});

/**
 * One cell: every source row whose match columns equal this row, each row's
 * value columns joined, then those lines joined.
 */
export const summarizeMatches = (rowValues, sourceRows, summary) => {
  const cfg = normalizeSummaryConfig(summary);
  if (!cfg) return '';
  const wanted = matchToken(rowValues, cfg.matchKeys);
  if (!wanted) return '';
  const lines = [];
  (sourceRows || []).forEach((src) => {
    const vals = sourceValues(src);
    if (matchToken(vals, cfg.matchKeys) !== wanted) return;
    const line = joinCombinedParts(vals, cfg.valueKeys, cfg.fieldSeparator);
    if (line) lines.push(line);
  });
  return lines.join(cfg.rowSeparator);
};

export const summaryChipText = (summary) => {
  const cfg = normalizeSummaryConfig(summary);
  if (!cfg) return 'Pick columns';
  const match = cfg.matchKeys.join(' + ');
  const values = cfg.valueKeys.join(separatorForLabel(cfg.fieldSeparator));
  return `${match} → ${values}`;
};

const suggestSummaryKey = (label, takenKeys = []) => {
  const taken = new Set([...(takenKeys || [])].map(String));
  let base = normalizeFieldKey(slugifyKey(label || 'summary')) || 'summary';
  if (!isValidFieldKey(base)) base = 'summary';
  const withSuffix = `${base.replace(/_summary$/, '')}_summary`.slice(0, 40);
  let key = isValidFieldKey(withSuffix) ? withSuffix : base.slice(0, 40);
  for (let n = 2; taken.has(key) || !isValidFieldKey(key); n += 1) {
    const suffix = `_${n}`;
    key = `${(withSuffix || base).slice(0, 40 - suffix.length)}${suffix}`;
  }
  return key;
};

export const buildSummaryField = ({
  label,
  summary,
  takenKeys = [],
  sourceFields = [],
} = {}) => {
  const cfg = normalizeSummaryConfig(summary);
  if (!cfg) throw new Error('Pick a source page, at least one match column, and at least one value column.');
  const name = String(label || '').trim()
    || cfg.valueKeys
      .map((k) => sourceFields.find((f) => f.key === k)?.label || k)
      .join(separatorForLabel(cfg.fieldSeparator));
  return {
    id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    label: name.slice(0, 120),
    key: suggestSummaryKey(name, takenKeys),
    dataType: 'summary',
    required: false,
    autoFill: 'none',
    layout: 'full',
    summary: cfg,
  };
};

/** Paint summary columns from source rows. Not stored. */
export const applySummaryDisplayValues = (rows, fields, sourceRowsByView = {}) => {
  const summaryFields = (fields || []).filter(isSummaryField);
  if (!summaryFields.length) return rows;
  const indexes = summaryFields.map((field) => {
    const cfg = normalizeSummaryConfig(field.summary);
    const map = new Map();
    const sourceRows = sourceRowsByView[cfg.sourceView] || [];
    sourceRows.forEach((src) => {
      const vals = sourceValues(src);
      const token = matchToken(vals, cfg.matchKeys);
      if (!token) return;
      const line = joinCombinedParts(vals, cfg.valueKeys, cfg.fieldSeparator);
      if (!line) return;
      if (!map.has(token)) map.set(token, []);
      map.get(token).push(line);
    });
    return { field, cfg, map };
  });
  return (rows || []).map((row) => {
    const rawBase = row.rawValues || row.values || {};
    const values = { ...(row.values || {}) };
    indexes.forEach(({ field, cfg, map }) => {
      const token = matchToken(rawBase, cfg.matchKeys) || matchToken(values, cfg.matchKeys);
      const lines = token ? map.get(token) : null;
      values[field.key] = lines?.length ? lines.join(cfg.rowSeparator) : '';
    });
    return { ...row, values, rawValues: rawBase };
  });
};

export const restoreSummaryValues = (updatedValues, originalValues, fields) => {
  const next = { ...updatedValues };
  (fields || []).filter(isSummaryField).forEach((f) => {
    if (originalValues && f.key in originalValues) next[f.key] = originalValues[f.key];
    else delete next[f.key];
  });
  return next;
};
