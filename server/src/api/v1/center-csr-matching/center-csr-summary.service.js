/**
 * Paint Center-CSR summary columns from live source rows.
 * Match tokens follow the exam Summary field rules (ISO / d-m-y / month names).
 */
import { centerCodesFromRows, loadSourceRows } from './center-csr-lookup.service.js';

const DEFAULT_FIELD_SEPARATOR = ' – ';
const DEFAULT_ROW_SEPARATOR = '\n';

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

const cleanKeys = (keys) => [...new Set((keys || []).map((k) => String(k || '').trim()).filter(Boolean))];

const normalizeSummaryConfig = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const sourceView = String(raw.sourceView || '').trim();
  const matchKeys = cleanKeys(raw.matchKeys);
  const valueKeys = cleanKeys(raw.valueKeys);
  if (!sourceView || matchKeys.length < 1 || valueKeys.length < 1) return null;
  return {
    sourceView,
    matchKeys,
    valueKeys,
    fieldSeparator: raw.fieldSeparator == null ? DEFAULT_FIELD_SEPARATOR : String(raw.fieldSeparator),
    rowSeparator: raw.rowSeparator == null ? DEFAULT_ROW_SEPARATOR : String(raw.rowSeparator),
  };
};

const isSummaryField = (field) =>
  field?.dataType === 'summary' && Boolean(normalizeSummaryConfig(field.summary));

const toIsoYear = (yRaw) => {
  const y = Number(yRaw);
  if (!Number.isFinite(y)) return null;
  if (y >= 100) return y;
  return y >= 70 ? 1900 + y : 2000 + y;
};

const isoDate = (year, month, day) => {
  if (!year || !month || !day) return '';
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const summaryMatchToken = (raw) => {
  if (raw == null || raw === '') return '';
  if (Array.isArray(raw)) return raw.map((v) => summaryMatchToken(v)).filter(Boolean).join(', ');
  if (typeof raw === 'boolean') return raw ? 'yes' : 'no';
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);

  const monDay = s.match(/^(\d{1,2})[/\s.-]+([A-Za-z]{3,9})[/\s.-]+(\d{2}|\d{4})$/);
  if (monDay) {
    const iso = isoDate(toIsoYear(monDay[3]), MONTH_INDEX[monDay[2].toLowerCase()], Number(monDay[1]));
    if (iso) return iso;
  }
  const monFirst = s.match(/^([A-Za-z]{3,9})[/\s.-]+(\d{1,2})[,/\s.-]+(\d{2}|\d{4})$/);
  if (monFirst) {
    const iso = isoDate(toIsoYear(monFirst[3]), MONTH_INDEX[monFirst[1].toLowerCase()], Number(monFirst[2]));
    if (iso) return iso;
  }
  const dmy = s.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{2}|\d{4})$/);
  if (dmy) {
    const iso = isoDate(toIsoYear(dmy[3]), Number(dmy[2]), Number(dmy[1]));
    if (iso) return iso;
  }
  return s.toLowerCase();
};

const sourceValues = (row) => ({
  ...(row?.rawValues && typeof row.rawValues === 'object' ? row.rawValues : {}),
  ...(row?.values && typeof row.values === 'object' ? row.values : {}),
  ...(row && typeof row === 'object' ? row : {}),
});

const matchToken = (values, keys) => {
  const parts = (keys || []).map((k) => summaryMatchToken(values?.[k]));
  if (parts.every((p) => !p)) return '';
  return parts.map((p) => p || '\x01').join('\0');
};

const partText = (raw) => {
  if (raw == null || raw === '') return '';
  if (Array.isArray(raw)) return raw.map(String).map((s) => s.trim()).filter(Boolean).join(', ');
  if (typeof raw === 'boolean') return raw ? 'Yes' : 'No';
  return String(raw).trim();
};

const joinParts = (values, keys, separator) =>
  (keys || [])
    .map((key) => partText(values?.[key]))
    .filter(Boolean)
    .join(separator == null ? DEFAULT_FIELD_SEPARATOR : String(separator));

/**
 * @param {object[]} rows decoded Center-CSR rows (lookups already filled)
 * @param {object[]} fields
 * @param {string} examId
 * @param {{ scoped?: boolean }} [options]
 */
export const enrichRowsWithSummaries = async (rows, fields, examId, options = {}) => {
  const list = Array.isArray(rows) ? rows : [];
  const summaryFields = (Array.isArray(fields) ? fields : []).filter(isSummaryField);
  if (!list.length || !summaryFields.length) return list;

  const scopedCodes = options.scoped ? centerCodesFromRows(list) : [];
  const centerCodes =
    options.scoped && scopedCodes.length && list.every((row) => centerCodesFromRows([row]).length)
      ? scopedCodes
      : null;

  const views = [...new Set(summaryFields.map((f) => normalizeSummaryConfig(f.summary).sourceView))];
  const sourceRowsByView = {};
  await Promise.all(
    views.map(async (view) => {
      sourceRowsByView[view] = await loadSourceRows(view, examId, centerCodes ? { centerCodes } : {});
    }),
  );

  const indexes = summaryFields.map((field) => {
    const cfg = normalizeSummaryConfig(field.summary);
    const map = new Map();
    (sourceRowsByView[cfg.sourceView] || []).forEach((src) => {
      const vals = sourceValues(src);
      const token = matchToken(vals, cfg.matchKeys);
      if (!token) return;
      const line = joinParts(vals, cfg.valueKeys, cfg.fieldSeparator);
      if (!line) return;
      if (!map.has(token)) map.set(token, []);
      map.get(token).push(line);
    });
    return { field, cfg, map };
  });

  return list.map((row) => {
    const out = { ...row };
    indexes.forEach(({ field, cfg, map }) => {
      const token = matchToken(out, cfg.matchKeys);
      const lines = token ? map.get(token) : null;
      out[field.key] = lines?.length ? lines.join(cfg.rowSeparator) : '';
    });
    return out;
  });
};
